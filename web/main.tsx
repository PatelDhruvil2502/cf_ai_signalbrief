import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Activity, AlertCircle, BookOpenCheck, Check, ChevronLeft, CircleHelp, ClipboardList, FilePlus2,
  FileText, Layers3, LoaderCircle, MessageSquare, Plus, RotateCcw, Send, ShieldCheck,
} from "lucide-react";
import {
  failureMessages, limits, modes, prompts, type Evidence, type EvidenceInput, type Exchange,
  type GenerationInput, type Mode, type WorkspaceState,
} from "../shared/contracts";
import { api, errorMessage, getWorkspace, RequestError, workspaceUrl, type Config } from "./api";
import { EvidenceDialog, EvidencePanel } from "./Evidence";
import { Freshness, ProvenanceTag, ReportView, Reviewed } from "./Reports";
import "./style.css";

const modeNames = { guided: "Guided sample", sample: "Live sample", blank: "Live workspace" } as const;
const modeKey = "signalbrief-active-workspace";

function modePreference() {
  const mode = localStorage.getItem(modeKey);
  return modes.find((candidate) => candidate === mode);
}

function Alert({ message }: { message: string }) {
  return <p className="alert" role="alert"><AlertCircle size={17} aria-hidden="true" />{message}</p>;
}

function App() {
  const [config, setConfig] = useState<Config>();
  const [initial, setInitial] = useState<WorkspaceState>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [enterTitle, setEnterTitle] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    async function initialize() {
      const preferred = modePreference();
      try {
        const settings = await api<Config>("/api/config");
        setConfig(settings);
        if (preferred && settings.knownWorkspaces.includes(preferred)) {
          try {
            setInitial(await getWorkspace(preferred));
          } catch (problem) {
            if (!(problem instanceof RequestError && [401, 404].includes(problem.status))) throw problem;
          }
        }
      } catch (problem) {
        setError(errorMessage(problem));
      } finally {
        setLoading(false);
      }
    }
    void initialize();
  }, []);

  function home(cleared?: Mode) {
    setInitial(undefined);
    setEnterTitle(false);
    setError("");
    localStorage.removeItem(modeKey);
    if (cleared) setConfig((settings) => settings && {
      ...settings, knownWorkspaces: settings.knownWorkspaces.filter((mode) => mode !== cleared),
    });
  }

  async function open(mode: Mode, title?: string) {
    setBusy(true);
    setError("");
    try {
      const workspace = await api<WorkspaceState>(workspaceUrl(mode, "init"), title ? { title } : {});
      localStorage.setItem(modeKey, mode);
      setInitial(workspace);
      setConfig((settings) => settings && {
        ...settings, knownWorkspaces: [...new Set([...settings.knownWorkspaces, mode])],
      });
    } catch (problem) {
      if (mode === "blank" && problem instanceof RequestError && problem.code === "invalid_input" && !title) {
        setEnterTitle(true);
      } else {
        setError(errorMessage(problem));
      }
    } finally {
      setBusy(false);
    }
  }

  function startBlank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void open("blank", String(new FormData(event.currentTarget).get("title")).trim());
  }

  return <>
    <a className="skip" href="#main">Skip to workspace</a>
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand"><span className="brand-mark"><Activity size={22} strokeWidth={2.5} aria-hidden="true" /></span>
          <span>SignalBrief</span></div>
        <span className="topbar-label">Incident handoff desk</span>
        {initial && <button className="button quiet top-switch" onClick={() => home()}>
          <Layers3 size={17} aria-hidden="true" />Workspaces
        </button>}
      </div>
    </header>
    {loading ? <main id="main" className="page"><p className="loading"><LoaderCircle size={18} />Loading SignalBrief…</p></main>
      : initial ? <Workspace key={initial.incident.epoch} initial={initial} liveEnabled={config?.liveEnabled ?? false} home={home} />
      : <main id="main" className="launch page">
        <div className="intro">
          <div className="intro-main">
            <p className="eyebrow"><Activity size={16} aria-hidden="true" /> INCIDENT HANDOFF</p>
            <h1>What can the next shift actually rely on?</h1>
            <p className="lede">Turn timestamped observations into a handoff the next engineer can verify.</p>
          </div>
          <div className="intro-steps" aria-label="How SignalBrief works">
            <p><FilePlus2 size={21} aria-hidden="true" /><span><strong>Collect evidence</strong><small>Keep the source and time with every observation.</small></span></p>
            <p><MessageSquare size={21} aria-hidden="true" /><span><strong>Draft and inspect</strong><small>Follow citations back to the timeline.</small></span></p>
            <p><BookOpenCheck size={21} aria-hidden="true" /><span><strong>Review and revise</strong><small>Save the handoff and see what changes.</small></span></p>
          </div>
        </div>
        {error && <Alert message={error} />}
        <div className="launch-grid">
          <section className="launch-card sample-launch">
            <div className="launch-icon"><ClipboardList size={22} aria-hidden="true" /></div>
            <div><h2>Checkout error spike</h2><p>Start with three sources. Add a late trace comparison and see how it changes the handoff.</p></div>
            <div className="launch-actions">
              {config?.liveEnabled && <button className="button primary" disabled={busy} onClick={() => void open("sample")}>Try live sample</button>}
              <button className={`button ${config?.liveEnabled ? "secondary" : "primary"}`} disabled={busy}
                onClick={() => void open("guided")}>Try guided sample</button>
            </div>
            <p className="launch-note">Guided mode uses a synthetic fixture. No model call or account setup.</p>
          </section>
          <section className="launch-card">
            <div className="launch-icon neutral"><Plus size={22} aria-hidden="true" /></div>
            <div><h2>Bring your own scenario</h2><p>Add synthetic evidence and ask a free-form question in a separate workspace.</p></div>
            {enterTitle ?
              <form className="blank-form" onSubmit={startBlank}>
                <label>Incident title<input autoFocus name="title" required maxLength={limits.title} placeholder="Image processing errors" /></label>
                <button className="button primary" disabled={busy}>Create workspace</button>
              </form> :
              <div className="launch-actions"><button className="button secondary" disabled={busy}
                onClick={() => config?.knownWorkspaces.includes("blank") ? void open("blank") : setEnterTitle(true)}>
                {config?.knownWorkspaces.includes("blank") ? "Resume blank workspace" : "Start blank"}
              </button></div>}
            {!config?.liveEnabled && <p className="launch-note">Live inference is disabled on this build.</p>}
          </section>
        </div>
        <p className="privacy"><ShieldCheck size={16} aria-hidden="true" /> Synthetic incidents only. Workspace access stays with this browser.</p>
      </main>}
  </>;
}

function Workspace({ initial, liveEnabled, home }: {
  initial: WorkspaceState;
  liveEnabled: boolean;
  home: (cleared?: Mode) => void;
}) {
  const [state, setState] = useState(initial);
  const [tab, setTab] = useState<"chat" | "reviewed">(initial.currentHandoffVersion === null ? "chat" : "reviewed");
  const [version, setVersion] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState(false);
  const [writing, setWriting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [item, showItem] = useState<Evidence | null>(null);
  const [recovery, setRecovery] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const latestExchange = useRef<HTMLDivElement>(null);
  const citationControl = useRef<HTMLButtonElement>(null);
  const resetDialog = useRef<HTMLDialogElement>(null);
  const resetControl = useRef<HTMLButtonElement>(null);
  const refreshCount = useRef(0);
  const unconfirmed = useRef<GenerationInput | null>(null);
  const inSession = useRef(true);
  const { mode, epoch } = initial.incident;
  const guided = mode === "guided";
  const canGenerate = liveEnabled || guided;
  const pending = asking || state.exchanges.some(({ status }) => status === "running");
  const selected = state.handoffs.find((handoff) => handoff.version === (version ?? state.currentHandoffVersion))
    ?? state.handoffs[0];
  const current = state.handoffs.find((handoff) => handoff.version === state.currentHandoffVersion);
  const hasBaseline = Boolean((current && current.revision < 4) ||
    state.exchanges.some((exchange) => exchange.revision < 4 && exchange.status === "succeeded"));
  const canFollowUp = mode !== "blank" && !state.lateEvidenceAvailable && hasBaseline;

  async function refresh() {
    const sequence = ++refreshCount.current;
    const data = await getWorkspace(mode);
    if (inSession.current && sequence === refreshCount.current) {
      if (data.incident.epoch !== epoch) {
        setRecovery(true);
        setError("The workspace was reset in another session. Reopen it to continue.");
      } else {
        setState(data);
      }
    }
  }

  useEffect(() => () => { inSession.current = false; }, []);
  useEffect(() => {
    if (!pending) return;
    const poll = setInterval(() => void refresh().catch(() => undefined), 1400);
    return () => clearInterval(poll);
  }, [pending]);

  const last = state.exchanges.at(-1);
  useEffect(() => {
    if (tab !== "chat" || !scroller.current) return;
    scroller.current.scrollTop = asking && last?.status !== "running"
      ? scroller.current.scrollHeight : latestExchange.current?.offsetTop ?? 0;
  }, [last?.key, last?.status, last?.attempts, pending, tab]);

  async function change(action: string, input: object, announce?: string) {
    setWriting(true);
    setError("");
    setNotice("");
    try {
      const canonical = await api<WorkspaceState>(workspaceUrl(mode, action), { ...input, epoch });
      await refresh();
      if (announce) setNotice(announce);
      return canonical;
    } catch (problem) {
      setError(errorMessage(problem));
      void refresh().catch(() => undefined);
      return null;
    } finally {
      setWriting(false);
    }
  }

  async function generate(kind: GenerationInput["kind"], prompt: string, exchange?: Exchange) {
    const question = prompt.trim();
    if (!question || pending || recovery || !canGenerate) return;
    const carried = unconfirmed.current;
    const input: GenerationInput = exchange
      ? { epoch, key: exchange.key, kind, prompt: question, retry: true }
      : carried?.kind === kind && carried.prompt === question
        ? carried
        : { epoch, key: crypto.randomUUID(), kind, prompt: question };
    unconfirmed.current = input;
    setAsking(true);
    setTab("chat");
    setError("");
    setNotice("");
    try {
      const result = await api<WorkspaceState>(workspaceUrl(mode, "generate"), input);
      unconfirmed.current = null;
      const completed = result.exchanges.find((record) => record.key === input.key);
      if (completed?.status === "succeeded") setDraft((currentText) => currentText.trim() === question ? "" : currentText);
      await refresh();
    } catch (problem) {
      if (problem instanceof RequestError && problem.status < 500) unconfirmed.current = null;
      setError(errorMessage(problem));
      void refresh().catch(() => undefined);
    } finally {
      setAsking(false);
    }
  }

  async function save(exchange: Exchange) {
    const next = await change("save", { key: exchange.key });
    if (!next) return;
    const handoff = next.handoffs.find((record) => record.draftKey === exchange.key);
    setVersion(handoff?.version ?? null);
    setTab("reviewed");
    setNotice(handoff ? `Reviewed handoff v${handoff.version} saved.` : "Reviewed handoff saved.");
  }

  async function reset() {
    setResetting(true);
    try {
      await api(workspaceUrl(mode, "reset"), { epoch, confirmation: "RESET" });
      resetDialog.current?.close();
      home(mode);
    } catch (problem) {
      resetDialog.current?.close();
      setError(errorMessage(problem));
    } finally {
      setResetting(false);
    }
  }

  function inspect(id: string, control: HTMLButtonElement) {
    const evidence = state.evidence.find((entry) => entry.id === id);
    if (!evidence) return;
    citationControl.current = control;
    showItem(evidence);
  }

  const draftDisabled = pending || !canGenerate || recovery;
  return <main id="main" className="page workspace">
    <button className="back" onClick={() => home()}><ChevronLeft size={17} aria-hidden="true" />All workspaces</button>
    <div className="incident">
      <div className="incident-heading">
        <div className="incident-meta"><span className={`mode ${guided ? "guided" : "live"}`}>{modeNames[mode]}</span>
          <span className="incident-count">{state.evidence.length} evidence {state.evidence.length === 1 ? "entry" : "entries"}</span>
        </div>
        <h1>{state.incident.title}</h1>
        <p>Build a handoff from the evidence the next shift can inspect.</p>
      </div>
      <div className="incident-actions">
        {current && <div className="current-summary">
          <span>Reviewed v{current.version} · r{current.revision}</span>
          <Freshness stale={current.revision !== state.revision} saved />
        </div>}
      </div>
    </div>
    {!canGenerate && <Alert message={failureMessages.inference_disabled} />}
    {error && <Alert message={error} />}
    <p className="sr-only" role="status">{notice || (pending ? "Preparing an answer." : "")}</p>
    <div className="work-grid">
      <section className="panel desk" aria-labelledby="desk-title">
        <header className="panel-header">
          <span className="panel-icon"><MessageSquare size={19} aria-hidden="true" /></span>
          <div><h2 id="desk-title">Handoff desk</h2><p>Chat, review and save</p></div>
          <button className="button primary compact draft-button" disabled={draftDisabled} onClick={() => void generate("draft", prompts.draft)}>
            <FileText size={16} aria-hidden="true" />Draft handoff
          </button>
        </header>
        <nav className="desk-tabs" aria-label="Handoff views">
          <button aria-pressed={tab === "chat"} onClick={() => setTab("chat")}><MessageSquare size={15} aria-hidden="true" />Conversation</button>
          <button aria-pressed={tab === "reviewed"} onClick={() => setTab("reviewed")}>
            <Check size={16} aria-hidden="true" />Reviewed handoffs <span className="tab-count">{state.handoffs.length}</span>
          </button>
        </nav>
        {tab === "chat" ? <>
          <div className="conversation" ref={scroller} aria-label="Incident conversation" tabIndex={0}>
            {state.exchanges.length === 0 && !pending && <div className="empty">
              <span className="empty-icon"><MessageSquare size={25} aria-hidden="true" /></span>
              <h3>{guided ? "Start with a question" : "Ask about the incident"}</h3>
              <p>Inspect sources as you go, then draft and save a reviewed handoff.</p>
            </div>}
            {state.exchanges.map((exchange) => {
              const saved = state.handoffs.find((handoff) => handoff.draftKey === exchange.key);
              const evidenceChanged = state.revision !== exchange.revision;
              const baselineChanged = exchange.kind === "draft" && !saved &&
                exchange.priorVersion !== state.currentHandoffVersion;
              const stale = evidenceChanged || baselineChanged;
              const refreshDraft = evidenceChanged ? "Evidence changed. Draft again to review the latest sources."
                : "A newer handoff was reviewed. Draft again to use it as the baseline.";
              return <div className="exchange" key={exchange.key} ref={exchange.key === last?.key ? latestExchange : null}>
                <p className="user-message">{exchange.prompt}</p>
                {exchange.status === "running" && <p className="loading"><LoaderCircle size={17} />Preparing {exchange.kind === "draft" ? "a handoff" : "an answer"}…</p>}
                {exchange.failure && <div className="failed-answer">
                  <ProvenanceTag provenance={exchange.provenance} />
                  <p>{failureMessages[exchange.failure]}</p>
                  <div className="failed-actions">
                    {!stale && canGenerate && exchange.failure !== "inference_disabled" &&
                      <button className="button secondary compact" disabled={pending || recovery} onClick={() => void generate(exchange.kind, exchange.prompt, exchange)}>
                        <RotateCcw size={14} aria-hidden="true" />Retry request
                      </button>}
                    {!guided && <button className="button quiet compact" onClick={() => home()}>Open workspaces</button>}
                    {evidenceChanged && <span className="subtle">Start a new request to include the latest evidence.</span>}
                    {!evidenceChanged && baselineChanged && <span className="subtle">{refreshDraft}</span>}
                  </div>
                </div>}
                {exchange.report && <article className="answer">
                  <header className="answer-header">
                    <div><h3>{exchange.kind === "draft" ? "Handoff draft" : "SignalBrief answer"}</h3>
                      <div className="meta"><ProvenanceTag provenance={exchange.provenance} /><span>Evidence r{exchange.revision}</span></div></div>
                    <Freshness stale={stale} />
                  </header>
                  <ReportView report={exchange.report} inspect={inspect} priorVersion={exchange.priorVersion} newEvidenceIds={exchange.newEvidenceIds} />
                  {exchange.kind === "draft" && <footer className="draft-footer">
                    <p>{stale ? refreshDraft : "Open the citations and check what the sources support before saving."}</p>
                    {saved ? <button className="button secondary compact" onClick={() => { setVersion(saved.version); setTab("reviewed"); }}>
                      View reviewed v{saved.version}
                    </button> : <button className="button primary compact" disabled={stale || writing || recovery} onClick={() => void save(exchange)}>
                      <Check size={16} aria-hidden="true" />Save reviewed handoff
                    </button>}
                  </footer>}
                </article>}
              </div>;
            })}
            {asking && !state.exchanges.some(({ status }) => status === "running") &&
              <p className="loading"><LoaderCircle size={17} />Preparing an answer…</p>}
          </div>
          <div className="composer">
            {mode !== "blank" && <div className="suggestions" aria-label="Suggested questions">
              <button disabled={draftDisabled} onClick={() => void generate("chat", prompts.release)}>
                <CircleHelp size={16} aria-hidden="true" />{prompts.release}
              </button>
              {canFollowUp && <button disabled={draftDisabled} onClick={() => void generate("chat", prompts.followUp)}>
                <CircleHelp size={16} aria-hidden="true" />{prompts.followUp}
              </button>}
            </div>}
            {guided ? <p className="composer-note">Guided mode uses the suggested questions and Draft handoff.</p> :
              <form onSubmit={(event) => { event.preventDefault(); void generate("chat", draft); }}>
                <label className="sr-only" htmlFor="question">Ask about the incident</label>
                <textarea id="question" rows={2} maxLength={limits.question} value={draft} disabled={draftDisabled}
                  placeholder="Ask what the next shift should know…" onChange={(event) => setDraft(event.target.value)} />
                <button className="button primary compact" disabled={draftDisabled || !draft.trim()}><Send size={16} aria-hidden="true" />Send</button>
              </form>}
          </div>
        </> : <Reviewed handoff={selected} versions={state.handoffs} current={state.currentHandoffVersion}
          select={setVersion} revision={state.revision} mode={mode} inspect={inspect} />}
      </section>
      <EvidencePanel state={state} busy={writing || recovery}
        add={async (entry: EvidenceInput) => Boolean(await change("evidence", entry, "Evidence added."))}
        addLate={() => void change("late", {}, "Late evidence E4 added. Earlier handoffs are out of date.")} />
    </div>
    <footer className="workspace-footer"><p><ShieldCheck size={16} aria-hidden="true" />Citations point to sources. Review what they support before acting.</p>
      <button className="button quiet compact" ref={resetControl} onClick={() => resetDialog.current?.showModal()}><RotateCcw size={15} aria-hidden="true" />Reset workspace</button>
    </footer>
    {item && <EvidenceDialog item={item} dismiss={() => { showItem(null); citationControl.current?.focus(); }} />}
    <dialog className="reset-dialog" ref={resetDialog} aria-labelledby="reset-title" onClose={() => resetControl.current?.focus()}>
      <div className="dialog-inner">
        <header><h2 id="reset-title">Reset this workspace?</h2></header>
        <p>This clears its evidence, conversation and reviewed handoffs from the app. Your other workspaces stay available.</p>
        <div className="reset-actions">
          <button className="button secondary compact" autoFocus onClick={() => resetDialog.current?.close()}>Cancel</button>
          <button className="button danger compact" disabled={resetting} onClick={() => void reset()}>Clear workspace</button>
        </div>
      </div>
    </dialog>
  </main>;
}

createRoot(document.getElementById("root")!).render(<App />);
