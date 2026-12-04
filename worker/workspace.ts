import { DurableObject } from "cloudflare:workers";
import { z } from "zod";
import {
  epochInput, evidenceInput, generationInput, initInput, limits, prompts, resetInput, saveInput,
  type Evidence, type EvidenceInput, type Exchange, type FailureCode, type GenerationInput,
  type Handoff, type Mode, type Report, type WorkspaceState,
} from "../shared/contracts";
import { sampleEvidence, sampleTitle } from "../shared/sample";
import { liveEnabled, type RuntimeEnv } from "./budget";
import { handoffMarkdown } from "./export";
import { canUseGuided, guidedReport } from "./guided";
import { ApiError, json, markdown, parse, problem } from "./http";
import { InferenceError, runLive, timeoutMs } from "./inference";
import { summarize, validateReport, type ModelInput } from "./prompt";

type IncidentRow = {
  epoch: string;
  title: string;
  mode: Mode;
  revision: number;
  current_version: number | null;
};
type RequestRow = {
  key: string;
  kind: Exchange["kind"];
  prompt: string;
  status: Exchange["status"];
  token: string;
  deadline: number;
  input: string;
  result: string | null;
  failure: FailureCode | null;
  attempts: number;
};

const leaseMs = timeoutMs + 25_000;
const addEvidenceInput = z.strictObject({ ...epochInput.shape, ...evidenceInput.shape });

export class Workspace extends DurableObject<RuntimeEnv> {
  private get sql() {
    return this.ctx.storage.sql;
  }

  private hasCapability() {
    return this.sql.exec(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'incident'",
    ).toArray().length > 0;
  }

  private createTables() {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS incident (
        single INTEGER PRIMARY KEY CHECK (single = 1), epoch TEXT NOT NULL, title TEXT NOT NULL,
        mode TEXT NOT NULL, revision INTEGER NOT NULL, current_version INTEGER
      );
      CREATE TABLE IF NOT EXISTS evidence (
        number INTEGER PRIMARY KEY, revision INTEGER NOT NULL UNIQUE, occurredAt TEXT NOT NULL,
        source TEXT NOT NULL, text TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS exchanges (
        seq INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, prompt TEXT NOT NULL,
        status TEXT NOT NULL, token TEXT NOT NULL, deadline INTEGER NOT NULL, input TEXT NOT NULL,
        result TEXT, failure TEXT, attempts INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS one_running ON exchanges(status) WHERE status = 'running';
      CREATE TABLE IF NOT EXISTS handoffs (
        version INTEGER PRIMARY KEY, draft_key TEXT UNIQUE NOT NULL, snapshot TEXT NOT NULL
      );
    `);
  }

  private incident() {
    const row = this.sql.exec<IncidentRow>(
      "SELECT epoch, title, mode, revision, current_version FROM incident WHERE single = 1",
    ).toArray()[0];
    if (!row) throw new ApiError(404, "uninitialized", "Open or start this workspace first.");
    return row;
  }

  private assertEpoch(epoch: string) {
    const incident = this.incident();
    if (epoch !== incident.epoch) throw new ApiError(409, "workspace_changed", "This workspace changed. Reopen it to continue.");
    return incident;
  }

  private evidence() {
    return this.sql.exec<Evidence>(`
      SELECT 'E' || number AS id, revision, occurredAt, source, text
      FROM evidence ORDER BY occurredAt, number
    `).toArray();
  }

  private saved(version: number) {
    const row = this.sql.exec<{ snapshot: string }>("SELECT snapshot FROM handoffs WHERE version = ?", version).toArray()[0];
    return row ? JSON.parse(row.snapshot) as Handoff : null;
  }

  private expire() {
    this.sql.exec(`
      UPDATE exchanges SET status = 'failed', failure = 'interrupted'
      WHERE status = 'running' AND deadline <= ?
    `, Date.now());
  }

  private state(): WorkspaceState {
    const incident = this.incident();
    this.expire();
    const evidence = this.evidence();
    const provenance = incident.mode === "guided" ? "guided" : "live";
    const exchanges = this.sql.exec<RequestRow>("SELECT * FROM exchanges ORDER BY seq").toArray().map((row): Exchange => {
      const input = JSON.parse(row.input) as ModelInput;
      return {
        key: row.key, kind: row.kind, prompt: row.prompt, status: row.status, provenance,
        failure: row.failure, attempts: row.attempts, revision: input.revision,
        priorVersion: input.previousHandoff?.version ?? null, newEvidenceIds: input.newEvidenceIds,
        report: row.result ? JSON.parse(row.result) as Report : null,
      };
    });

    return {
      incident: { epoch: incident.epoch, title: incident.title, mode: incident.mode },
      revision: incident.revision,
      evidence,
      exchanges,
      handoffs: this.sql.exec<{ snapshot: string }>("SELECT snapshot FROM handoffs ORDER BY version DESC")
        .toArray().map(({ snapshot }) => JSON.parse(snapshot) as Handoff),
      currentHandoffVersion: incident.current_version,
      lateEvidenceAvailable: incident.mode !== "blank" && !evidence.some(({ id }) => id === "E4"),
    };
  }

  private init(mode: Mode, title: string | undefined, fresh: boolean) {
    this.ctx.storage.transactionSync(() => {
      if (fresh) this.createTables();
      if (this.sql.exec("SELECT 1 FROM incident").toArray().length) return;
      if (mode === "sample" && !liveEnabled(this.env)) {
        throw new ApiError(503, "inference_disabled", "Live inference is unavailable. Open the guided sample.");
      }
      if (mode === "blank" && !title) throw new ApiError(400, "invalid_input", "Enter an incident title.");
      const revision = mode === "blank" ? 0 : 3;
      this.sql.exec("INSERT INTO incident VALUES (1, ?, ?, ?, ?, NULL)", crypto.randomUUID(),
        mode === "blank" ? title! : sampleTitle, mode, revision);
      for (let number = 1; number <= revision; number++) {
        this.insertEvidence(number, number, sampleEvidence[number - 1]);
      }
    });
    return this.state();
  }

  private insertEvidence(number: number, revision: number, entry: EvidenceInput) {
    this.sql.exec("INSERT INTO evidence VALUES (?, ?, ?, ?, ?)", number, revision, entry.occurredAt, entry.source, entry.text);
  }

  private addEvidence(epoch: string, entry?: EvidenceInput) {
    this.ctx.storage.transactionSync(() => {
      const incident = this.assertEpoch(epoch);
      const { count, last, fixture } = this.sql.exec<{ count: number; last: number; fixture: number }>(`
        SELECT COUNT(*) AS count, COALESCE(MAX(number), 0) AS last,
        COALESCE(MAX(number = 4), 0) AS fixture FROM evidence
      `).one();
      if (entry && incident.mode === "guided") {
        throw new ApiError(409, "guided_only", "Guided mode uses the sample records. Open a live workspace to add your own.");
      }
      if (!entry && incident.mode === "blank") {
        throw new ApiError(409, "no_fixture", "This workspace has no late sample evidence.");
      }
      if (!entry && fixture) return;
      const pendingFixture = incident.mode !== "blank" && !fixture;
      if (entry && count >= limits.evidence - Number(pendingFixture)) {
        throw new ApiError(409, "evidence_limit", "This demo has reached its evidence limit.");
      }
      const candidate = last + 1;
      const number = entry ? (pendingFixture && candidate === 4 ? 5 : candidate) : 4;
      this.insertEvidence(number, incident.revision + 1, entry ?? sampleEvidence[3]);
      this.sql.exec("UPDATE incident SET revision = revision + 1");
    });
    return this.state();
  }

  private reset(epoch: string) {
    this.ctx.storage.transactionSync(() => {
      this.assertEpoch(epoch);
      for (const table of ["incident", "evidence", "exchanges", "handoffs"]) this.sql.exec(`DELETE FROM ${table}`);
    });
    return { cleared: true };
  }

  private row(key: string) {
    return this.sql.exec<RequestRow>("SELECT * FROM exchanges WHERE key = ?", key).toArray()[0];
  }

  private start(request: GenerationInput, token: string): ModelInput | null {
    // Expiration is committed even when the new request is rejected.
    const incident = this.assertEpoch(request.epoch);
    this.expire();
    return this.ctx.storage.transactionSync(() => {
      const existing = this.row(request.key);
      if (existing && (existing.kind !== request.kind || existing.prompt !== request.prompt)) {
        throw new ApiError(409, "key_reused", "This request key is already used for a different message.");
      }
      if (existing && !(request.retry && existing.status === "failed")) return null;
      if (!existing && request.retry) throw new ApiError(404, "missing_request", "The request to retry was not found.");
      if (this.sql.exec("SELECT 1 FROM exchanges WHERE status = 'running'").toArray().length) {
        throw new ApiError(409, "generation_running", "An answer is already in progress in this workspace.");
      }

      const deadline = Date.now() + leaseMs;
      if (existing) {
        const snapshot = JSON.parse(existing.input) as ModelInput;
        if (snapshot.revision !== incident.revision) {
          throw new ApiError(409, "stale_request", "Evidence changed. Start a new request to include it.");
        }
        if (existing.kind === "draft" && (snapshot.previousHandoff?.version ?? null) !== incident.current_version) {
          throw new ApiError(409, "stale_baseline", "A newer handoff was reviewed. Draft again to use it as the baseline.");
        }
        this.sql.exec(`
          UPDATE exchanges SET status = 'running', token = ?, deadline = ?, failure = NULL, attempts = attempts + 1
          WHERE key = ?
        `, token, deadline, request.key);
        return snapshot;
      }

      if (this.sql.exec<{ count: number }>("SELECT COUNT(*) AS count FROM exchanges").one().count >= limits.exchanges) {
        throw new ApiError(409, "chat_limit", "This workspace reached its conversation limit.");
      }
      const evidence = this.evidence();
      const prior = incident.current_version === null ? null : this.saved(incident.current_version);
      type ContextRow = Pick<RequestRow, "prompt" | "input" | "result"> & { seq: number };
      const recent = this.sql.exec<ContextRow>(
        "SELECT seq, prompt, input, result FROM exchanges WHERE status = 'succeeded' ORDER BY seq DESC LIMIT 4",
      ).toArray();
      // A guided follow-up can still compare against the baseline after several newer answers.
      const baseline = incident.mode === "guided" && request.prompt === prompts.followUp
        ? this.sql.exec<ContextRow>(`
            SELECT seq, prompt, input, result FROM exchanges
            WHERE status = 'succeeded' AND json_extract(input, '$.revision') < 4 ORDER BY seq DESC LIMIT 1
          `).toArray()[0]
        : undefined;
      if (baseline && !recent.some(({ seq }) => seq === baseline.seq)) {
        if (recent.length === 4) recent.pop();
        recent.push(baseline);
      }
      const conversation = recent.reverse().map((row) => ({
        question: row.prompt,
        revision: (JSON.parse(row.input) as ModelInput).revision,
        summary: summarize(JSON.parse(row.result!) as Report),
      }));
      if (incident.mode === "guided" && !canUseGuided(
        request.kind, request.prompt, evidence.some(({ id }) => id === "E4"),
        Boolean((prior && prior.revision < 4) || baseline),
      )) {
        throw new ApiError(400, "guided_prompt", "Select one of the available guided prompts.");
      }
      const newEvidenceIds = prior ? evidence.filter(({ revision }) => revision > prior.revision).map(({ id }) => id) : [];
      const input: ModelInput = {
        title: incident.title, kind: request.kind, question: request.prompt, revision: incident.revision, evidence,
        previousHandoff: prior ? { version: prior.version, revision: prior.revision, summary: summarize(prior.report) } : null,
        newEvidenceIds, conversation,
      };
      this.sql.exec(`
        INSERT INTO exchanges (key, kind, prompt, status, token, deadline, input, attempts)
        VALUES (?, ?, ?, 'running', ?, ?, ?, 1)
      `, request.key, request.kind, request.prompt, token, deadline, JSON.stringify(input));
      return input;
    });
  }

  private isCurrent(key: string, token: string) {
    const row = this.row(key);
    return row?.status === "running" && row.token === token && row.deadline > Date.now();
  }

  private async generate(mode: Mode, request: GenerationInput) {
    if (request.kind === "draft" && request.prompt !== prompts.draft) {
      throw new ApiError(400, "invalid_input", "Use the draft handoff action.");
    }
    const token = crypto.randomUUID();
    const input = this.start(request, token);
    if (!input) return this.state();

    let report: Report | null = null;
    let failure: FailureCode | null = null;
    try {
      let raw: unknown;
      if (mode === "guided") {
        raw = guidedReport(input);
      } else {
        const ai = this.env.AI;
        if (!ai || !liveEnabled(this.env)) throw new InferenceError("inference_disabled");
        const budget = this.env.BUDGET.getByName("signalbrief-utc-daily-budget");
        const limited = await budget.reserve(this.ctx.id.toString());
        if (limited) throw new InferenceError(limited);
        if (!this.isCurrent(request.key, token)) {
          throw new ApiError(409, "attempt_superseded", "This request was cleared or superseded.");
        }
        raw = await runLive(ai, input);
      }
      report = validateReport(raw, input);
      if (!report) failure = "invalid_report";
    } catch (error) {
      if (error instanceof ApiError) throw error;
      failure = error instanceof InferenceError ? error.code : "provider_error";
    }

    this.ctx.storage.transactionSync(() => {
      if (!this.isCurrent(request.key, token)) {
        throw new ApiError(409, "attempt_superseded", "This request was cleared or superseded.");
      }
      this.sql.exec("UPDATE exchanges SET status = ?, result = ?, failure = ? WHERE key = ?",
        report ? "succeeded" : "failed", report ? JSON.stringify(report) : null, failure, request.key);
    });
    return this.state();
  }

  private save(epoch: string, key: string) {
    this.ctx.storage.transactionSync(() => {
      const incident = this.assertEpoch(epoch);
      if (this.sql.exec("SELECT 1 FROM handoffs WHERE draft_key = ?", key).toArray().length) return;
      const draft = this.row(key);
      if (!draft || draft.kind !== "draft" || draft.status !== "succeeded" || !draft.result) {
        throw new ApiError(409, "no_draft", "Select a completed draft before saving.");
      }
      const input = JSON.parse(draft.input) as ModelInput;
      if (input.revision !== incident.revision) {
        throw new ApiError(409, "stale_draft", "Evidence changed. Draft a current handoff before saving.");
      }
      const priorVersion = input.previousHandoff?.version ?? null;
      if (priorVersion !== incident.current_version) {
        throw new ApiError(409, "stale_baseline", "A newer handoff was reviewed. Draft again to use it as the baseline.");
      }
      const version = (incident.current_version ?? 0) + 1;
      const snapshot: Handoff = {
        version, draftKey: key, title: incident.title, savedAt: new Date().toISOString(), revision: input.revision,
        provenance: incident.mode === "guided" ? "guided" : "live", report: JSON.parse(draft.result) as Report,
        priorVersion, newEvidenceIds: input.newEvidenceIds, evidence: input.evidence,
      };
      this.sql.exec("INSERT INTO handoffs VALUES (?, ?, ?)", version, key, JSON.stringify(snapshot));
      this.sql.exec("UPDATE incident SET current_version = ?", version);
    });
    return this.state();
  }

  override async fetch(request: Request) {
    try {
      const [, rawMode, action] = new URL(request.url).pathname.split("/");
      const mode = rawMode as Mode;
      const fresh = action === "init" && request.headers.get("X-New-Capability") === "true";
      if (!fresh && !this.hasCapability()) {
        throw new ApiError(401, "no_capability", "Open a workspace in this browser first.");
      }

      if (request.method === "GET") {
        if (action === "state") return json(this.state());
        if (action === "availability") {
          this.incident();
          return new Response(null, { status: 204 });
        }
        const version = /^handoff-([1-9][0-9]*)$/.exec(action)?.[1];
        const saved = version ? this.saved(Number(version)) : null;
        if (!saved) throw new ApiError(404, "missing_handoff", "This reviewed version was not found.");
        return markdown(handoffMarkdown(saved), saved.version);
      }

      const body: unknown = await request.json();
      switch (action) {
        case "init":
          return json(this.init(mode, parse(initInput, body).title, fresh));
        case "evidence": {
          const { epoch, ...entry } = parse(addEvidenceInput, body);
          return json(this.addEvidence(epoch, entry));
        }
        case "late":
          return json(this.addEvidence(parse(epochInput, body).epoch));
        case "generate":
          return json(await this.generate(mode, parse(generationInput, body)));
        case "save": {
          const { epoch, key } = parse(saveInput, body);
          return json(this.save(epoch, key));
        }
        case "reset":
          return json(this.reset(parse(resetInput, body).epoch));
        default:
          throw new ApiError(404, "not_found", "This workspace route does not exist.");
      }
    } catch (error) {
      return problem(error);
    }
  }
}
