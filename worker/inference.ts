import type { FailureCode } from "../shared/contracts";
import { buildMessages, modelId, outputTokens, providerSchema, type ModelInput } from "./prompt";

export const timeoutMs = 40_000;

export class InferenceError extends Error {
  constructor(readonly code: FailureCode) {
    super(code);
  }
}

export async function runLive(ai: Ai, input: ModelInput): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const output = await Promise.race([
      ai.run(modelId, {
        messages: buildMessages(input),
        max_tokens: outputTokens,
        temperature: 0.15,
        stream: false,
        response_format: { type: "json_schema", json_schema: providerSchema },
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new InferenceError("timeout")), timeoutMs);
      }),
    ]);
    const candidate = typeof output === "string" ? output
      : output && "response" in output ? output.response : undefined;
    if (candidate === undefined) throw new InferenceError("invalid_report");
    if (typeof candidate !== "string") return candidate;
    if (candidate.length > 12_000) throw new InferenceError("invalid_report");
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      throw new InferenceError("invalid_report");
    }
  } catch (error) {
    if (error instanceof InferenceError) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    if (/quota|rate limit|\b429\b|neurons/i.test(detail)) throw new InferenceError("provider_quota");
    if (/json mode|json schema/i.test(detail)) throw new InferenceError("invalid_report");
    if (/timed?\s*out|timeout|\b504\b/i.test(detail)) throw new InferenceError("timeout");
    throw new InferenceError("provider_error");
  } finally {
    clearTimeout(timer);
  }
}
