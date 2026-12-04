import app, { Workspace as RealWorkspace, DailyBudget } from "../worker/index";
import type { RuntimeEnv } from "../worker/budget";
import type { modelId } from "../worker/prompt";

type TestEnv = RuntimeEnv & { INFERENCE?: Fetcher };

function withAdapter(env: TestEnv): RuntimeEnv {
  if (!env.INFERENCE) return env;
  const binding = env.INFERENCE;
  const ai = {
    async run(model: typeof modelId, options: unknown) {
      const reply = await binding.fetch("https://fixture.test/run", {
        method: "POST", body: JSON.stringify({ model, options }),
      });
      if (!reply.ok) throw new Error(await reply.text());
      return reply.json();
    },
  };
  return { ...env, AI: ai as unknown as Ai };
}

export class Workspace extends RealWorkspace {
  constructor(ctx: DurableObjectState, env: TestEnv) {
    super(ctx, withAdapter(env));
  }

  expireForTest() {
    this.ctx.storage.sql.exec("UPDATE exchanges SET deadline = 1 WHERE status = 'running'");
  }
}

export { DailyBudget };
export default {
  fetch(request, env) {
    return app.fetch(request, withAdapter(env));
  },
} satisfies ExportedHandler<TestEnv>;
