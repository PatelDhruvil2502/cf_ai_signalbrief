import { DurableObject } from "cloudflare:workers";
import type { FailureCode } from "../shared/contracts";

export type RuntimeEnv = Omit<Cloudflare.Env, "AI" | "LIVE_ENABLED" | "DAILY_CALL_CAP" | "WORKSPACE_CALL_CAP"> & {
  AI?: Ai;
  LIVE_ENABLED: string;
  DAILY_CALL_CAP: string;
  WORKSPACE_CALL_CAP: string;
};

export function liveEnabled(env: RuntimeEnv) {
  return env.LIVE_ENABLED === "true" && Boolean(env.AI);
}

function limit(value: string) {
  return /^[0-9]{1,4}$/.test(value) ? Number(value) : 0;
}

export class DailyBudget extends DurableObject<RuntimeEnv> {
  reserve(workspace: string): Extract<FailureCode, "daily_cap" | "workspace_cap"> | null {
    const day = new Date().toISOString().slice(0, 10);
    const { sql } = this.ctx.storage;
    return this.ctx.storage.transactionSync(() => {
      sql.exec(`CREATE TABLE IF NOT EXISTS counters (
        day TEXT NOT NULL, scope TEXT NOT NULL, calls INTEGER NOT NULL, PRIMARY KEY (day, scope)
      )`);
      sql.exec("DELETE FROM counters WHERE day < ?", day);
      const count = (scope: string) =>
        sql.exec<{ calls: number }>("SELECT calls FROM counters WHERE day = ? AND scope = ?", day, scope).toArray()[0]?.calls ?? 0;
      if (count("global") >= limit(this.env.DAILY_CALL_CAP)) return "daily_cap";
      if (count(workspace) >= limit(this.env.WORKSPACE_CALL_CAP)) return "workspace_cap";
      for (const scope of ["global", workspace]) {
        sql.exec(`INSERT INTO counters VALUES (?, ?, 1)
          ON CONFLICT(day, scope) DO UPDATE SET calls = calls + 1`, day, scope);
      }
      return null;
    });
  }
}
