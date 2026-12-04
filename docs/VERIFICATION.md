# Release verification

December 3, 2026 (America/New_York) · arm64 macOS 27.2.1 · Node 25.1.0 · npm 11.6.2 · Wrangler 4.171.0 · Chrome 158.0.8127.107 in headless mode.

## Fresh access · passed locally

Started from a separate source-only copy with `npm ci`. That copy had no existing dependencies, build, browser session, or local SQLite state. Cloudflare token and account environment variables were absent. The README's `npm run dev` command used the offline config with no remote binding. The first visit offered **Try guided sample** and opened the three-source checkout incident in a fresh context. An offline workspace showed disabled live inference. The browser suite opened E1 and E4 with Enter, closed with Escape, and confirmed focus returned to the invoking citation. A fresh visit to a deployed URL remains pending deployment.

## Durable revision · passed

Both browser viewports (1440 × 1070 and 390 × 844) ran the guided flow. They saved v1 at evidence r3, left a separate draft at r3, added E4, and verified the stale draft's save button became disabled. They checked the persisted-context follow-up, saved v2 at r4, reopened v1 as out of date, and reloaded into current v2. Each re-download matched the prior export for that exact snapshot byte-for-byte. The different hashes across the two tests are expected because each workspace saved its own timestamped v2.

- Desktop export SHA-256 `dbccc645a48b55c978eb19dc9fe34189214937bf8ecdcf3c5a175c78b8408194`.
- 390 px export SHA-256 `a69d3b6df2d488845bab06ed67e4e77fbe02888e290be6d0dbae3a802d37b001`.
- A third browser test confirmed pasted HTML stays plain text, entering guided mode preserves a blank workspace, and resetting the blank workspace leaves guided available.

The cold automated desktop walkthrough took **1.64 seconds** and the 390 px run **1.63 seconds** from first navigation through reload, re-export, and citation verification. These timings measure browser execution without human reading time. All three browser tests took 6.3 seconds including local server startup. The desktop [screenshot](revised-handoff.png) was captured during a passing run and visually reviewed for v2, E4, open uncertainty, and the v1 history control.

## Real model · blocked

An authorized Workers AI account/binding was unavailable. No live Llama responses, hosted browser access, or live model quick-retry observations are recorded. The production dry run recognized the AI binding and both SQLite classes. See the [evaluation inputs, command and rubric](EVALUATION.md).

The controlled Miniflare provider returned unavailable, timeout, and quota errors during a revision. It preserved v1 and completed the same request on an explicit retry. The independent guided workspace kept generating fixture output. Separate tests exercised unknown citations, insufficient evidence, an evidence change during inference, reset with a late response, abandoned attempts, and both daily caps.

## Reproducibility · passed locally

- `npm ci` installed from the checked-in lockfile and reported zero known vulnerabilities on this run.
- `npm run check` passed Wrangler's generated-type check and TypeScript compilation. `npm test` passed all nine workerd/SQLite tests.
- `npm run build` created the Vite client in `dist/`. `npm run deploy:dry` bundled Worker and assets as `signalbrief` with no upload.
- `PLAYWRIGHT_CHANNEL=chrome npm run test:browser` passed all three tests from the clean copy. The offline Worker served real assets, and both bare `/api` and an unknown API route returned JSON errors. The CSS layout fit 390 px without horizontal scrolling.
- An early browser assertion matched more than one stale draft. Another selected a stale save button before the new draft appeared. The final test targets the revised handoff by its report content. The clean run passed after both corrections.

Remaining release steps are authorized deployment to the confirmed Cloudflare account with `npm run deploy`, verifying the printed HTTPS URL in a fresh browser, running the live evaluation, and publishing the repository to an authorized GitHub destination. The README records the current status and links the prompt history.
