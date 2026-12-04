import { prompts, type GenerationKind, type Report } from "../shared/contracts";
import type { ModelInput } from "./prompt";

export function canUseGuided(kind: GenerationKind, question: string, hasLate: boolean, hasBaseline: boolean) {
  if (kind === "draft") return question === prompts.draft;
  return question === prompts.release || (question === prompts.followUp && hasLate && hasBaseline);
}

export function guidedReport(input: ModelInput): Report {
  const hasLate = input.evidence.some(({ id }) => id === "E4");
  const change = input.previousHandoff && input.newEvidenceIds.includes("E4")
    ? {
        text: "The version comparison weakens the release-only explanation: canary and control had similar error rates.",
        evidenceIds: ["E4"],
      }
    : null;
  if (hasLate) {
    const historical = (input.previousHandoff && input.previousHandoff.revision < 4
      ? input.previousHandoff.summary.hypotheses[0] : undefined) ??
      input.conversation.find(({ revision }) => revision < 4)?.summary.hypotheses[0];
    return {
      status: "grounded",
      observations: [
        ...(input.question === prompts.followUp && historical ? [{
          text: "The initial timing made the release worth investigating.",
          evidenceIds: historical.evidenceIds,
        }] : []),
        { text: "The v2.18 canary had 5.9% errors and the v2.17 control had 6.1%.", evidenceIds: ["E4"] },
        { text: "Checkout requests in both groups timed out waiting for Catalog.", evidenceIds: ["E4"] },
      ],
      hypotheses: [
        { text: "Similar error rates across versions weaken a release-only explanation.", evidenceIds: ["E4"] },
      ],
      openQuestions: ["The underlying cause is unknown. What caused the Catalog timeouts across both groups?"],
      humanChecks: ["Compare Catalog latency and checkout timeout traces over the same window."],
      change,
    };
  }

  return {
    status: "grounded",
    observations: [
      { text: "Checkout v2.18 reached a 10% canary at 14:00 UTC.", evidenceIds: ["E1"] },
      { text: "Aggregate checkout 5xx rose to 6% four minutes later, with no version breakdown.", evidenceIds: ["E1", "E2"] },
      { text: "The on-call engineer suspected the release based on timing and recorded no rollback.", evidenceIds: ["E3"] },
    ],
    hypotheses: [
      { text: "The timing makes the release worth investigating. Release causality is still open.", evidenceIds: ["E1", "E2", "E3"] },
    ],
    openQuestions: ["Did errors differ between versions, and what was the underlying cause?"],
    humanChecks: ["Compare canary and control error rates over the same time window."],
    change: null,
  };
}
