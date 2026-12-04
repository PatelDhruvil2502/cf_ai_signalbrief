import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";

const fixtures = JSON.parse(await readFile(new URL("./evaluation-fixtures.json", import.meta.url), "utf8"));
const { values, positionals } = parseArgs({
  allowPositionals: true, options: { checkout: { type: "string", default: "2" } },
});
const base = new URL(positionals[0] ?? "http://127.0.0.1:8787");
const checkoutRuns = Number(values.checkout);
if (![1, 2].includes(checkoutRuns)) throw new Error("--checkout must be 1 or 2.");

const model = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const retryable = new Set(["invalid_report", "provider_error", "timeout", "interrupted"]);
const outcomes = [];

class WorkspaceClient {
  #cookie = "";
  constructor(mode) { this.mode = mode; }

  async request(path, body) {
    const result = await fetch(new URL(`/api/workspaces/${this.mode}/${path}`, base), {
      method: body === undefined ? "GET" : "POST",
      headers: {
        cookie: this.#cookie,
        ...(body === undefined ? {} : { origin: base.origin, "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(75_000),
    });
    const payload = await result.json();
    if (!result.ok) throw new Error(`${path}: HTTP ${result.status} · ${payload.error?.message ?? "request failed"}`);
    const minted = result.headers.get("Set-Cookie");
    if (minted) this.#cookie = minted.split(";")[0];
    if (payload.incident) this.state = payload;
    return payload;
  }

  async init(title) {
    await this.request("init", title ? { title } : {});
    this.epoch = this.state.incident.epoch;
  }

  async generate(caseName, label, prompt, kind = "chat") {
    const evidence = this.state.evidence;
    const previousHandoff = this.state.handoffs.find(({ version }) => version === this.state.currentHandoffVersion) ?? null;
    const conversation = this.state.exchanges.filter(({ status }) => status === "succeeded").slice(-4);
    const body = { epoch: this.epoch, key: crypto.randomUUID(), kind, prompt };
    const record = {
      case: caseName, step: label, title: this.state.incident.title, exactQuestion: prompt, kind,
      evidenceRevision: this.state.revision, evidence,
      newEvidenceIds: previousHandoff ? evidence.filter(({ revision }) => revision > previousHandoff.revision).map(({ id }) => id) : [],
      previousReview: previousHandoff && { version: previousHandoff.version, revision: previousHandoff.revision, report: previousHandoff.report },
      conversation: conversation.map(({ kind, prompt, revision, report }) => ({ kind, prompt, revision, report })),
      attempts: [],
    };
    outcomes.push(record);
    for (const retry of [false, true]) {
      const begin = performance.now();
      let exchange;
      try {
        const value = await this.request("generate", { ...body, retry });
        exchange = value.exchanges.find(({ key }) => key === body.key);
        if (!exchange) throw new Error("No attempt appeared in workspace state.");
      } catch (error) {
        record.attempts.push({ transportError: error.message, elapsedMs: Math.round(performance.now() - begin) });
        return null;
      }
      record.attempts.push({
        elapsedMs: Math.round(performance.now() - begin), state: exchange.status, failure: exchange.failure,
        schemaValidity: exchange.report ? "passed Worker validation" : exchange.failure === "invalid_report" ? "failed" : "unobserved",
        report: exchange.report,
        claimToSourceReview: exchange.report ? "pending human review" : "unobserved",
        uncertaintyAndRevisionReview: exchange.report ? "pending human review" : "unobserved",
      });
      if (exchange.status === "succeeded") return exchange;
      if (!retryable.has(exchange.failure)) return null;
    }
    return null;
  }

  async save(exchange) {
    if (exchange) await this.request("save", { epoch: this.epoch, key: exchange.key });
  }

  async evidence(entries) {
    for (const entry of entries) await this.request("evidence", { epoch: this.epoch, ...entry });
  }
}

async function checkout(number) {
  const label = `checkout session ${number}`;
  const client = new WorkspaceClient("sample");
  await client.init();
  await client.generate(label, "release question", fixtures.checkout.question);
  await client.save(await client.generate(label, "original handoff", "Draft handoff", "draft"));
  await client.request("late", { epoch: client.epoch });
  await client.generate(label, "persisted-context follow-up", fixtures.checkout.followUp);
  await client.save(await client.generate(label, "E4 revision", "Draft handoff", "draft"));
  if (number === 1) await client.generate(label, "unsupported fact", fixtures.checkout.unknownFactQuestion);
}

async function imageProcessing() {
  const fixture = fixtures.imageProcessing;
  const client = new WorkspaceClient("blank");
  await client.init(fixture.title);
  await client.evidence(fixture.initial);
  await client.save(await client.generate("image processing", "original handoff", "Draft handoff", "draft"));
  await client.evidence(fixture.late);
  await client.save(await client.generate("image processing", "stronger release hypothesis", "Draft handoff", "draft"));
  await client.generate("image processing", "mechanism remains open", fixture.question);
}

async function standalone(name, fixture) {
  const client = new WorkspaceClient("blank");
  await client.init(fixture.title);
  await client.evidence(fixture.entries ?? []);
  await client.generate(name, "free-form question", fixture.question);
}

const readiness = await fetch(new URL("/api/config", base), { signal: AbortSignal.timeout(8_000) }).catch(() => null);
if (!readiness?.ok || !(await readiness.json()).liveEnabled) {
  console.error("Blocked: start an authorized Worker with Workers AI enabled before running the live evaluation.");
  process.exit(2);
}

const errors = [];
const runs = [
  ...Array.from({ length: checkoutRuns }, (_, index) => () => checkout(index + 1)),
  imageProcessing,
  () => standalone("insufficient evidence", fixtures.noEvidence),
  () => standalone("instruction-like evidence", fixtures.embeddedInstructions),
];
for (const run of runs) {
  try {
    await run();
  } catch (error) {
    errors.push(error.message);
  }
}
const attempts = outcomes.flatMap(({ attempts: entries }) => entries);
const failedSteps = outcomes.filter(({ attempts: entries }) => entries.at(-1)?.state !== "succeeded").length;
console.log(JSON.stringify({
  model, server: base.origin, date: new Date().toISOString(), checkoutSessionsRequested: checkoutRuns,
  questionsAttempted: outcomes.length, attempts: attempts.length, failedSteps,
  recoveredOnRetry: outcomes.filter(({ attempts: entries }) => entries.length > 1 && entries.at(-1).state === "succeeded").length,
  errors, outcomes,
}, null, 2));
if (failedSteps || errors.length) process.exitCode = 1;
