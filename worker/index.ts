import { modes, type Mode } from "../shared/contracts";
import { liveEnabled, type RuntimeEnv } from "./budget";
import { ApiError, boundedJson, json, problem } from "./http";

export { Workspace } from "./workspace";
export { DailyBudget } from "./budget";

const writeActions = new Set(["init", "evidence", "late", "generate", "save", "reset"]);
const cookieMaxAge = 30 * 24 * 60 * 60;
const cookieName = (mode: Mode, secure: boolean) => `${secure ? "__Host-" : ""}signalbrief_${mode}`;

function capability(request: Request, name: string) {
  const cookies = request.headers.get("Cookie")?.split(";").map((part) => part.trim()) ?? [];
  const matching = cookies.filter((cookie) => cookie.startsWith(`${name}=`));
  const value = matching.length === 1 ? matching[0].slice(name.length + 1) : "";
  return /^[a-f0-9]{64}$/.test(value) ? value : null;
}

function mintCapability() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function api(request: Request, env: RuntimeEnv, url: URL) {
  const secure = url.protocol === "https:";
  if (!secure && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new ApiError(400, "https_required", "Open SignalBrief over HTTPS.");
  }
  const origin = request.headers.get("Origin");
  const mutation = request.method === "POST";
  if ((origin !== null && origin !== url.origin) || (mutation && origin !== url.origin) ||
    request.headers.get("Sec-Fetch-Site") === "cross-site") {
    throw new ApiError(403, "origin", "Open SignalBrief directly to use this API.");
  }

  if (url.pathname === "/api/config" && request.method === "GET") {
    const availability = await Promise.all(modes.map(async (mode) => {
      const existing = capability(request, cookieName(mode, secure));
      if (!existing) return null;
      const response = await env.WORKSPACES.getByName(`${mode}:${existing}`)
        .fetch(`https://workspace.internal/${mode}/availability`);
      await response.body?.cancel();
      return response.ok ? mode : null;
    }));
    return json({ liveEnabled: liveEnabled(env), knownWorkspaces: availability.filter((mode) => mode !== null) });
  }

  const path = /^\/api\/workspaces\/(guided|sample|blank)\/(state|init|evidence|late|generate|save|reset|handoffs\/[1-9][0-9]{0,2}\.md)$/
    .exec(url.pathname);
  if (!path) throw new ApiError(404, "not_found", "This API route does not exist.");
  const mode = path[1] as Mode;
  let action = path[2];
  if (action.startsWith("handoffs/")) action = `handoff-${action.slice(9, -3)}`;
  const write = writeActions.has(action);
  if (request.method !== (write ? "POST" : "GET")) {
    throw new ApiError(405, "method", "This route does not accept that method.");
  }
  const body = write ? JSON.stringify(await boundedJson(request)) : undefined;
  const name = cookieName(mode, secure);
  const existing = capability(request, name);
  const send = (key: string, fresh = false) =>
    env.WORKSPACES.getByName(`${mode}:${key}`).fetch(`https://workspace.internal/${mode}/${action}`, {
      method: request.method,
      headers: { "Content-Type": "application/json", "X-New-Capability": String(fresh) },
      body,
    });

  if (existing) {
    const response = await send(existing);
    if (action !== "init" || response.status !== 401) return response;
    await response.body?.cancel();
  }
  if (action !== "init") throw new ApiError(401, "no_capability", "Open a workspace in this browser first.");

  // Incoming cookie values can resume a minted capability, but cannot initialize a caller-chosen object.
  const key = mintCapability();
  const response = await send(key, true);
  if (!response.ok) return response;
  const result = new Response(response.body, response);
  result.headers.set("Set-Cookie", `${name}=${key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${cookieMaxAge}${secure ? "; Secure" : ""}`);
  return result;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api" && !url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch (error) {
      return problem(error);
    }
  },
} satisfies ExportedHandler<RuntimeEnv>;
