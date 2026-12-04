import { z } from "zod";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: privateHeaders });
}

export function problem(error: unknown) {
  if (error instanceof ApiError) {
    return json({ error: { code: error.code, message: error.message } }, error.status);
  }
  return json({ error: { code: "internal", message: "The workspace request failed. Refresh and try again." } }, 500);
}

export function markdown(body: string, version: number) {
  return new Response(body, { headers: {
    ...privateHeaders,
    "Content-Type": "text/markdown; charset=utf-8",
    "Content-Disposition": `attachment; filename="signalbrief-v${version}.md"`,
  } });
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const field = result.error.issues[0]?.path.join(".");
    throw new ApiError(400, "invalid_input", field ? `Check the ${field} field and try again.` : "Check the request and try again.");
  }
  return result.data;
}

const maxBytes = 8192;

export async function boundedJson(request: Request) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "content_type", "Use application/json for workspace changes.");
  }
  if (Number(request.headers.get("Content-Length")) > maxBytes) {
    throw new ApiError(413, "too_large", "The request is too large.");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "invalid_json", "Send a JSON request.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new ApiError(413, "too_large", "The request is too large.");
    }
    chunks.push(value);
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    const body = chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join("") + decoder.decode();
    return JSON.parse(body) as unknown;
  } catch {
    throw new ApiError(400, "invalid_json", "Send a valid UTF-8 JSON request.");
  }
}
