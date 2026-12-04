import { z } from "zod";

export const limits = { evidence: 16, note: 550, source: 60, question: 650, title: 90, exchanges: 60 };
export const modes = ["guided", "sample", "blank"] as const;
export type Mode = (typeof modes)[number];
export type Provenance = "guided" | "live";
export const provenanceLabel = { guided: "Guided fixture", live: "Workers AI · Llama 3.3" } as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const uuid = z.uuid({ version: "v4" });
const utc = z.iso.datetime({ precision: 3 });
export const initInput = z.strictObject({ title: text(limits.title).optional() });
export const evidenceInput = z.strictObject({
  occurredAt: utc,
  source: text(limits.source),
  text: text(limits.note),
});
export const generationInput = z.strictObject({
  epoch: uuid,
  key: uuid,
  kind: z.enum(["chat", "draft"]),
  prompt: text(limits.question),
  retry: z.boolean().optional(),
});
export const saveInput = z.strictObject({ epoch: uuid, key: uuid });
export const epochInput = z.strictObject({ epoch: uuid });
export const resetInput = z.strictObject({ epoch: uuid, confirmation: z.literal("RESET") });

const evidenceId = z.string().regex(/^E[1-9][0-9]{0,2}$/);
const claim = z.strictObject({ text: text(320), evidenceIds: z.array(evidenceId).min(1).max(4) });
export const reportSchema = z.strictObject({
  status: z.enum(["grounded", "insufficient"]),
  observations: z.array(claim).max(4),
  hypotheses: z.array(claim).max(2),
  openQuestions: z.array(text(230)).min(1).max(3),
  humanChecks: z.array(text(230)).max(3),
  change: claim.nullable(),
});

export type Report = z.infer<typeof reportSchema>;
export type Claim = z.infer<typeof claim>;
export type EvidenceInput = z.infer<typeof evidenceInput>;
export type GenerationInput = z.infer<typeof generationInput>;
export type Evidence = EvidenceInput & { id: string; revision: number };
export type GenerationKind = GenerationInput["kind"];

export type FailureCode =
  | "timeout" | "provider_error" | "provider_quota" | "invalid_report" | "daily_cap"
  | "workspace_cap" | "inference_disabled" | "interrupted";

export const failureMessages: Record<FailureCode, string> = {
  timeout: "The model took too long. You can retry this request.",
  provider_error: "Workers AI could not complete this request. You can retry or open the guided sample.",
  provider_quota: "Workers AI reported a quota or rate limit. Try again later or open the guided sample.",
  invalid_report: "The answer did not pass evidence validation. You can retry this request.",
  daily_cap: "The demo's shared daily model limit has been reached. It resets at 00:00 UTC.",
  workspace_cap: "This workspace has reached its daily model limit. It resets at 00:00 UTC.",
  inference_disabled: "Live inference is unavailable on this build. The guided sample still works.",
  interrupted: "The request was interrupted before an answer was saved. You can retry this request.",
};

export type Exchange = {
  key: string;
  kind: GenerationKind;
  prompt: string;
  revision: number;
  provenance: Provenance;
  status: "running" | "succeeded" | "failed";
  report: Report | null;
  failure: FailureCode | null;
  attempts: number;
  priorVersion: number | null;
  newEvidenceIds: string[];
};
export type Handoff = {
  version: number;
  draftKey: string;
  title: string;
  savedAt: string;
  revision: number;
  provenance: Provenance;
  report: Report;
  priorVersion: number | null;
  newEvidenceIds: string[];
  evidence: Evidence[];
};
export type WorkspaceState = {
  incident: { epoch: string; title: string; mode: Mode };
  revision: number;
  evidence: Evidence[];
  exchanges: Exchange[];
  handoffs: Handoff[];
  currentHandoffVersion: number | null;
  lateEvidenceAvailable: boolean;
};

export const prompts = {
  release: "What can we say about the release?",
  draft: "Draft handoff",
  followUp: "How did the new evidence change what we should tell the next shift?",
} as const;
