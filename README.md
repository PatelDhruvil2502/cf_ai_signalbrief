# SignalBrief

SignalBrief turns timestamped incident observations into a reviewed on-call handoff with clickable evidence and a version history.

**Reviewer walkthrough** · [Run locally](#run-locally) · [Revised handoff screenshot](docs/revised-handoff.png)

**Submission material** · [Actual prompt history](PROMPTS.md) · [Release verification](docs/VERIFICATION.md) · [Live model evaluation](docs/EVALUATION.md)

### Two-minute guided walkthrough

1. Open **Try guided sample**, ask **What can we say about the release?**, and open an evidence chip. Press **Escape** to return to the citation.
2. Choose **Draft handoff** and **Save reviewed handoff**. This saves v1 with evidence E1–E3 at r3.
3. Choose **Add late evidence**. v1 becomes **Out of date**. Try the follow-up about what changed, or draft v2 directly.
4. In the new draft, **What changed** cites E4. Its 5.9% canary and 6.1% control rates weaken the release-only explanation. The cause of the failures remains open, and the Catalog timeouts are an observation.
5. Save v2 and compare the evidence-linked hypotheses from both reviews in one view. Reload and download v2 as Markdown. The version picker still opens v1.

The guided walkthrough runs without a Cloudflare account. **Guided fixture** labels its responses and exports. The hosted demo and live Workers AI verification are pending deployment. See the [release record](docs/VERIFICATION.md).

![Reviewed handoff v2 with its E4 citation and the matching trace comparison](docs/revised-handoff.png)

## Run locally

Use Node.js 22.12 or later and npm. From a clean copy of `cf_ai_signalbrief`:

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). The development command builds the React/TypeScript UI with Vite, then starts Wrangler with `wrangler.offline.jsonc`. It runs the real Worker and local SQLite objects with no AI binding. Restart the command after changing the UI to rebuild its assets. Use the same browser and origin when you reload. **Start blank** lets you enter synthetic evidence offline. Free-form inference requires a live binding.

### Release checks

```sh
npm run check
npm test
npm run build
npm run deploy:dry
npx playwright install chromium firefox webkit
npm run test:browser
```

The browser suite runs in Chromium, Firefox, and WebKit and starts its own offline Worker on port 8787. Stop an existing server on that port before running it, or point it at a running offline Worker with `SIGNALBRIEF_TEST_URL=http://127.0.0.1:8787`. To run one engine, use `npm run test:browser -- --project=chromium`. With desktop Chrome installed, `PLAYWRIGHT_CHANNEL=chrome npm run test:browser` runs the suite in Chrome. [GitHub Actions](https://github.com/PatelDhruvil2502/cf_ai_signalbrief/actions/workflows/verify.yml) runs the release checks without Cloudflare credentials. Run `npm run types` after modifying the production Wrangler bindings.

If Firefox reports **Could not find profile folder** on macOS 27, use an isolated browser profile or the Linux CI run. [Test environment and workaround](docs/VERIFICATION.md#reviewer-walkthrough-and-durable-state)

## Cloudflare architecture

```mermaid
flowchart LR
    B["Browser · React chat and evidence review"]
    W["Cloudflare Worker · assets and same-origin API"]
    S["Workspace Durable Object · SQLite"]
    F["Guided fixture adapter"]
    D["DailyBudget Durable Object · SQLite"]
    A["Workers AI · Llama 3.3 JSON Mode"]
    B <-->|"HTTP + HttpOnly capability"| W
    W <-->|"Bound workspace"| S
    S --> F
    S -->|"Reserve one call"| D
    S -->|"Read-only messages after reservation"| A
```

The [Agents platform overview](https://agents.cloudflare.com/) and [Agents developer docs](https://developers.cloudflare.com/agents/) informed the durable coordination design. The Worker hosts the chat with [Static Assets](https://developers.cloudflare.com/workers/static-assets/binding/), Cloudflare's [recommended starting point for new full-stack apps](https://developers.cloudflare.com/pages/). A compact Vite build and Wrangler serve the same `dist/` in development and deployment. The incident workflow separates evidence, assessments and handoff decisions. [Google SRE incident management](https://sre.google/sre-book/managing-incidents/)

- **LLM** · [worker/inference.ts](worker/inference.ts) and [worker/prompt.ts](worker/prompt.ts) call Workers AI. A completed live answer carries the **Workers AI · Llama 3.3** label. [Model reference](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) · [JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/)
- **Workflow and coordination** · [worker/workspace.ts](worker/workspace.ts) records a frozen attempt, validates its result, and checks both its evidence revision and reviewed baseline on save. Adding E4 or saving another review after drafting makes the earlier draft unsavable.
- **Chat input** · [web/main.tsx](web/main.tsx) accepts live free-form questions and fixes guided mode to the displayed suggestions. Ask about the release, then inspect E1 with the keyboard.
- **Memory and state** · [worker/workspace.ts](worker/workspace.ts) persists ordered exchanges, evidence, request state, the selected current review, and prior snapshots in SQLite. Reload to recover v2, and use the version picker to open and export v1. [Cloudflare SQLite storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)

One SQLite-backed Durable Object serves each browser capability and mode. This gives every workspace one place to atomically update an evidence revision, reserve a request, and save a review. The Worker mints 256-bit capabilities, validates an exact mutation origin, checks content types and request size, and emits no-store API responses. A server-minted cookie for each mode keeps the sample, guided sample, and blank workspace separate. There is no client-supplied object identifier. The [production config](wrangler.jsonc) registers both Durable Object classes using Wrangler's SQLite migration format.

The model receives up to 16 bounded evidence records, four short conversation summaries, one previous review summary, and the IDs of evidence added since that review. It receives zero tools and cannot write to the workspace. The guided fixture uses the same report validation, canonical SQLite state, review action, and Markdown export. Every cited ID must appear in the frozen input. A valid ID only links to a source. The reviewer still decides whether its text supports the claim. A saved handoff embeds its evidence snapshot and remains intact when newer evidence arrives.

## Enable live inference and deploy

Only run these against an authorized Cloudflare account. Keep its Free plan and quota in mind, and verify that the target Worker name `signalbrief` is yours to create or update. `npx wrangler login` uses OAuth. For automation, set `CLOUDFLARE_ACCOUNT_ID` and an appropriately scoped API token outside the repo.

```sh
npx wrangler login
npx wrangler whoami
npm run dev:live
```

Open the same loopback URL. `dev:live` keeps the Worker and SQLite local and connects only the `AI` binding remotely. It should expose **Try live sample** and run live chat, draft and revision through the ordinary API. This setup has been checked against the pinned CLI and Cloudflare documentation. Account-backed inference remains pending. [Bindings](https://developers.cloudflare.com/workers-ai/configuration/bindings/) · [Local binding support](https://developers.cloudflare.com/workers/local-development/bindings-per-env/)

To publish the Worker after confirming the destination account and name:

```sh
npm run deploy
```

Wrangler publishes `worker/index.ts`, the built `dist/` assets, the two SQLite namespaces, and the Workers AI binding. Use the HTTPS URL printed by Wrangler in a fresh browser. Complete the guided flow and the [live evaluation](docs/EVALUATION.md) before adding the verified demo URL to this README. The optional assignment field takes the GitHub repository URL.

Defaults for live inference are 20 accepted provider attempts per UTC day for the deployment and 8 per UTC day for an individual workspace capability. Failed and timed-out provider attempts count. The guided sample consumes no inference budget. The 1,550-output-token limit and call caps limit requests and payload size. Account-level neurons, quotas, and plan costs still apply. Cloudflare may continue processing a request after the app's timeout. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

## Interview walkthrough

1. **Trace the model call.** Start a live sample and send the release question. The `generate` route in [worker/index.ts](worker/index.ts) forwards through the capability. `start` in [worker/workspace.ts](worker/workspace.ts) persists the attempt and frozen input. `DailyBudget.reserve` in [worker/budget.ts](worker/budget.ts) runs before `runLive`. [worker/prompt.ts](worker/prompt.ts) delimits the input and validates the finished report. SQLite settlement checks the attempt token again before it accepts the result.
2. **Try to save a stale draft.** In guided mode, draft and leave it unsaved, then add E4. The button becomes disabled and `save` returns `409 stale_draft` if a client attempts to bypass it. The offline test calls the real route directly. [tests/worker.test.mjs](tests/worker.test.mjs)
3. **Restore and export.** Save the E4 revision and reload. [web/api.ts](web/api.ts) fetches canonical state using the cookie. [web/Reports.tsx](web/Reports.tsx) selects the stored current review; [worker/export.ts](worker/export.ts) builds Markdown directly from that frozen version. The browser smoke test re-downloads it and compares bytes. [tests/guided.spec.ts](tests/guided.spec.ts)

## Demo limits and retention

This is a single-browser workspace for synthetic incidents. Cookies expire after 30 days. Clearing them, opening another browser profile, or changing origin loses access to the existing workspace. Cookie loss leaves the associated Worker records behind. There is no scheduled purge. **Reset workspace** clears the incident, evidence, conversation, and reviews from the application and prevents late inference from restoring them. The empty capability remains eligible for a fresh workspace and keeps its daily limit. Cloudflare's platform recovery retention still applies. Export any reviewed version you want to keep before resetting, and keep production data and secrets out of this demo. [Cloudflare point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#point-in-time-recovery-pitr)
