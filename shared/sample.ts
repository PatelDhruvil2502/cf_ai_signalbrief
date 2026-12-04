import type { EvidenceInput } from "./contracts";

export const sampleTitle = "Checkout error spike";

export const sampleEvidence = [
  {
    occurredAt: "2026-12-03T14:00:00.000Z",
    source: "Release log",
    text: "Checkout v2.18 was deployed to a 10% canary.",
  },
  {
    occurredAt: "2026-12-03T14:04:00.000Z",
    source: "Monitoring alert",
    text: "Aggregate checkout 5xx rate rose to 6%. The alert has no version breakdown.",
  },
  {
    occurredAt: "2026-12-03T14:06:00.000Z",
    source: "On-call note",
    text: "The release is a suspected cause based on timing. No rollback was performed.",
  },
  {
    occurredAt: "2026-12-03T14:09:00.000Z",
    source: "Trace comparison",
    text: "The v2.18 canary showed 5.9% errors and the v2.17 control showed 6.1%. Both groups included checkout requests that timed out waiting for Catalog.",
  },
] as const satisfies readonly EvidenceInput[];
