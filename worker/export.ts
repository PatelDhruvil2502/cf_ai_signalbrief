import { provenanceLabel, type Claim, type Handoff } from "../shared/contracts";

function escape(value: string) {
  return value.replace(/\s+/g, " ").replace(/[\\`*_{}\[\]()<>#+.!|~>-]/g, "\\$&");
}

export function handoffMarkdown(saved: Handoff) {
  const report = saved.report;
  const claim = ({ text, evidenceIds }: Claim) =>
    `${escape(text)} ${evidenceIds.map((id) => `[${id}](#${id.toLowerCase()})`).join(" ")}`;
  const refs = new Set([
    ...report.observations.flatMap(({ evidenceIds }) => evidenceIds),
    ...report.hypotheses.flatMap(({ evidenceIds }) => evidenceIds),
    ...(report.change?.evidenceIds ?? []),
    ...saved.newEvidenceIds,
  ]);
  const list = (items: string[]) => items.length ? items.map((item) => `- ${item}`).join("\n") : "None recorded.";

  return [
    `# ${escape(saved.title)} · Handoff v${saved.version}`,
    `- Reviewed at ${saved.savedAt}\n- Evidence revision ${saved.revision}\n- Source: ${provenanceLabel[saved.provenance]}` +
      (saved.priorVersion === null ? "" : `\n- Previous reviewed handoff: v${saved.priorVersion}`) +
      (saved.newEvidenceIds.length ? `\n- New evidence: ${saved.newEvidenceIds.map((id) => `[${id}](#${id.toLowerCase()})`).join(", ")}` : "") +
      (report.status === "insufficient" ? "\n- Assessment: Insufficient evidence for a supported conclusion" : ""),
    ...(report.change ? [`## What changed\n\n${claim(report.change)}`] : []),
    `## What remains open\n\n${list(report.openQuestions.map(escape))}`,
    `## Observations\n\n${list(report.observations.map(claim))}`,
    `## Hypotheses\n\n${list(report.hypotheses.map(claim))}`,
    `## Suggested human checks\n\n${list(report.humanChecks.map(escape))}`,
    `## Evidence references\n\n${saved.evidence.filter(({ id }) => refs.has(id)).map(
      (item) => `### ${item.id}\n\n${item.occurredAt} · ${escape(item.source)}\n\n${escape(item.text)}`,
    ).join("\n\n") || "None recorded."}`,
    "Citations point to captured evidence. Review what each source supports before acting.",
  ].join("\n\n") + "\n";
}
