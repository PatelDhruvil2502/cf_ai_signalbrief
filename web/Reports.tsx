import { AlertCircle, Check, Download, GitCompare, History, Radio } from "lucide-react";
import { provenanceLabel, type Claim, type Handoff, type Provenance, type Report } from "../shared/contracts";
import { workspaceUrl } from "./api";
import type { Mode } from "../shared/contracts";

export type Inspect = (id: string, control: HTMLButtonElement) => void;

export function ProvenanceTag({ provenance }: { provenance: Provenance }) {
  const Icon = provenance === "guided" ? Radio : Check;
  return <span className="provenance"><Icon size={13} aria-hidden="true" />{provenanceLabel[provenance]}</span>;
}

export function Freshness({ stale, saved = false }: { stale: boolean; saved?: boolean }) {
  if (!stale && !saved) return null;
  return stale
    ? <span className="chip stale"><AlertCircle size={13} aria-hidden="true" />Out of date</span>
    : <span className="chip current"><Check size={14} aria-hidden="true" />Current</span>;
}

function Citation({ id, inspect }: { id: string; inspect: Inspect }) {
  return (
    <button className="citation" aria-label={`Inspect evidence ${id}`} onClick={(event) => inspect(id, event.currentTarget)}>
      {id}
    </button>
  );
}

function Cited({ claim, inspect }: { claim: Claim; inspect: Inspect }) {
  return <>{claim.text} <span className="citations">{claim.evidenceIds.map((id) => <Citation key={id} id={id} inspect={inspect} />)}</span></>;
}

export function ReportView({ report, inspect, priorVersion, newEvidenceIds }: {
  report: Report; inspect: Inspect; priorVersion: number | null; newEvidenceIds: string[];
}) {
  return (
    <div className="report">
      {report.status === "insufficient" && <p className="insufficient">Insufficient evidence for a supported conclusion</p>}
      {report.change && (
        <section className="change">
          <div className="change-heading">
            <h3><GitCompare size={17} aria-hidden="true" />What changed</h3>
            <span>Since handoff v{priorVersion}</span>
          </div>
          <p><Cited claim={report.change} inspect={inspect} /></p>
          <p className="change-sources">New evidence {newEvidenceIds.map((id) => <Citation key={id} id={id} inspect={inspect} />)}</p>
          <h3>What remains open</h3>
          <ul>{report.openQuestions.map((question, index) => <li key={index}>{question}</li>)}</ul>
        </section>
      )}
      <section>
        <h3>Observations</h3>
        {report.observations.length
          ? <ul>{report.observations.map((claim, index) => <li key={index}><Cited claim={claim} inspect={inspect} /></li>)}</ul>
          : <p>No supported observations in this answer.</p>}
      </section>
      {report.hypotheses.length > 0 && <section>
        <h3>Hypotheses</h3>
        <ul>{report.hypotheses.map((claim, index) => <li key={index}><Cited claim={claim} inspect={inspect} /></li>)}</ul>
      </section>}
      {!report.change && <section>
        <h3>What remains open</h3>
        <ul>{report.openQuestions.map((question, index) => <li key={index}>{question}</li>)}</ul>
      </section>}
      {report.humanChecks.length > 0 && <section>
        <h3>Suggested human checks</h3>
        <ul>{report.humanChecks.map((check, index) => <li key={index}>{check}</li>)}</ul>
      </section>}
    </div>
  );
}

export function Reviewed({ handoff, versions, select, current, revision, mode, inspect }: {
  handoff?: Handoff; versions: Handoff[]; select: (version: number) => void;
  current: number | null; revision: number; mode: Mode; inspect: Inspect;
}) {
  if (!handoff) return <div className="empty"><span className="empty-icon"><History size={23} /></span>
    <h3>No reviewed handoffs yet</h3><p>Draft a handoff, inspect the evidence, then save the reviewed version.</p>
  </div>;
  return <div className="reviewed">
    <div className="versions" aria-label="Saved versions">
      {versions.map((item) => <button className="version" key={item.version} aria-pressed={item.version === handoff.version}
        onClick={() => select(item.version)}>
        <span>v{item.version}</span>
        {item.revision < revision ? <span>Out of date</span> : item.version === current ? <span>Current</span> : null}
      </button>)}
    </div>
    <article className="answer saved-answer">
      <header className="answer-header">
        <div>
          <h3>Reviewed handoff v{handoff.version}</h3>
          <div className="meta">
            <ProvenanceTag provenance={handoff.provenance} />
            <span>Evidence r{handoff.revision}</span>
          </div>
        </div>
        <Freshness stale={handoff.revision !== revision} saved={handoff.version === current} />
      </header>
      <div className="download-row">
        <span>Saved <time dateTime={handoff.savedAt}>{handoff.savedAt.slice(0, 10)} · {handoff.savedAt.slice(11, 16)} UTC</time></span>
        <a className="button secondary compact" href={workspaceUrl(mode, `handoffs/${handoff.version}.md`)} download>
          <Download size={16} aria-hidden="true" />Download Markdown
        </a>
      </div>
      <ReportView report={handoff.report} inspect={inspect} priorVersion={handoff.priorVersion} newEvidenceIds={handoff.newEvidenceIds} />
    </article>
  </div>;
}
