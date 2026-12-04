import type { Mode, WorkspaceState } from "../shared/contracts";

export type Config = { liveEnabled: boolean; knownWorkspaces: Mode[] };

export class RequestError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export function workspaceUrl(mode: Mode, action: string) {
  return `/api/workspaces/${mode}/${action}`;
}

export async function api<T>(url: string, body?: object): Promise<T> {
  const response = await fetch(url, body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) {
    const failure = payload as { error?: { code: string; message: string } };
    throw new RequestError(response.status, failure.error?.code ?? "request_failed",
      failure.error?.message ?? "The workspace request failed.");
  }
  return payload as T;
}

export function getWorkspace(mode: Mode) {
  return api<WorkspaceState>(workspaceUrl(mode, "state"));
}

export function errorMessage(error: unknown) {
  return error instanceof RequestError ? error.message : "The workspace could not be reached. Check your connection and retry.";
}
