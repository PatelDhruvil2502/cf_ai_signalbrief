import { useEffect, useRef, useState, type FormEvent } from "react";
import { FileText, ListChecks, Plus, X } from "lucide-react";
import { limits, type Evidence, type EvidenceInput, type WorkspaceState } from "../shared/contracts";

function clock(value: string) {
  return `${value.slice(11, 16)} UTC`;
}

function EvidenceCard({ item }: { item: Evidence }) {
  return <>
    <div className="evidence-heading">
      <span className="evidence-id">{item.id}</span>
      <h3>{item.source}</h3>
      <time dateTime={item.occurredAt} title={item.occurredAt}>{clock(item.occurredAt)}</time>
    </div>
    <p>{item.text}</p>
  </>;
}

export function EvidenceDialog({ item, dismiss }: { item: Evidence; dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    close.current?.focus();
  }, []);
  function closeEvidence() {
    dialog.current?.close();
    dismiss();
  }
  return <dialog className="evidence-dialog" ref={dialog} aria-labelledby="citation-title"
    onCancel={(event) => { event.preventDefault(); closeEvidence(); }}
    onClick={(event) => { if (event.target === event.currentTarget) closeEvidence(); }}>
    <div className="dialog-inner">
      <header><h2 id="citation-title">Evidence {item.id}</h2>
        <button className="icon-button" aria-label="Close evidence" ref={close} onClick={closeEvidence}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="evidence-card"><EvidenceCard item={item} /></div>
      <p className="subtle dialog-note">Check what this source supports before saving a review.</p>
    </div>
  </dialog>;
}

export function EvidencePanel({ state, add, addLate, busy }: {
  state: WorkspaceState; add: (entry: EvidenceInput) => Promise<boolean>; addLate: () => void; busy: boolean;
}) {
  const [form, showForm] = useState(false);
  const [validation, setValidation] = useState("");
  const formToggle = useRef<HTMLButtonElement>(null);
  const guided = state.incident.mode === "guided";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const timestamp = new Date(`${String(fields.get("time"))}Z`);
    if (!Number.isFinite(timestamp.getTime())) {
      setValidation("Enter a valid UTC date and time.");
      return;
    }
    setValidation("");
    if (await add({ occurredAt: timestamp.toISOString(), source: String(fields.get("source")), text: String(fields.get("text")) })) {
      showForm(false);
      formToggle.current?.focus();
    }
  }

  return <aside className="panel evidence-panel" aria-labelledby="timeline-title">
    <header className="panel-header">
      <span className="panel-icon"><ListChecks size={19} aria-hidden="true" /></span>
      <div><h2 id="timeline-title">Evidence timeline</h2>
        <p>{state.evidence.length} {state.evidence.length === 1 ? "source" : "sources"} · Evidence r{state.revision}</p></div>
      {!guided && <button className="icon-button" ref={formToggle} aria-expanded={form} aria-controls={form ? "evidence-form" : undefined}
        title="Add evidence" aria-label="Add evidence" onClick={() => showForm(!form)}>
        {form ? <X size={19} /> : <Plus size={19} />}
      </button>}
    </header>
    {form && <form id="evidence-form" className="evidence-form" onSubmit={submit}>
      <label>Source label<input name="source" maxLength={limits.source} required placeholder="Monitoring alert" /></label>
      <label>Occurred at (UTC)<input name="time" type="datetime-local" required defaultValue={new Date().toISOString().slice(0, 16)} /></label>
      <label>Observation<textarea name="text" rows={3} maxLength={limits.note} required placeholder="Paste a short synthetic observation." /></label>
      {validation && <p className="inline-error" role="alert">{validation}</p>}
      <button className="button primary compact" disabled={busy}>Save evidence</button>
    </form>}
    <div className="timeline">
      {state.evidence.length
        ? <ol>{state.evidence.map((item) => <li key={item.id} className="evidence-card"><EvidenceCard item={item} /></li>)}</ol>
        : <div className="empty evidence-empty"><FileText size={24} aria-hidden="true" /><h3>No evidence yet</h3>
          <p>Add a timestamped observation to begin.</p></div>}
      {state.lateEvidenceAvailable && <div className="late">
        <button className="button secondary" disabled={busy} onClick={addLate}><Plus size={17} aria-hidden="true" />Add late evidence</button>
        <p>Reveal the trace comparison after reviewing your first handoff.</p>
      </div>}
      {!state.lateEvidenceAvailable && state.incident.mode !== "blank" &&
        <p className="late-added">Late evidence E4 is on the timeline.</p>}
    </div>
  </aside>;
}
