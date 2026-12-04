# Release verification

December 3, 2026 (America/New_York) · arm64 macOS 27.2.1 · Node 25.1.0 · npm 11.6.2 · Wrangler 4.171.0.

## Fresh setup and production bundle

An unauthenticated clone from GitHub completed `npm ci`, Wrangler generated-type validation, TypeScript compilation, 10 Worker tests, and the Wrangler deployment dry run. The dry run bundled the React assets, Worker, Workers AI binding, and two SQLite-backed Durable Objects. The release checks require no Cloudflare credentials. [Reproduce locally](../README.md#release-checks) · [GitHub Actions results](https://github.com/PatelDhruvil2502/cf_ai_signalbrief/actions/workflows/verify.yml)

## Reviewer walkthrough and durable state

Nine local browser tests passed across Chromium 159, Firefox 159, and WebKit 27.2. The guided walkthrough ran at 1440 × 1070 and 390 × 844 in each browser. A third test in each browser verified that a blank workspace preserves pasted text as plain text, stays separate from the sample, and can be reset independently. The Firefox launcher initially hit a macOS profile error, then passed with a fresh temporary profile directory. [Playwright Firefox issue](https://github.com/microsoft/playwright/issues/42768)

```sh
signalbrief_firefox_profile=$(mktemp -d -t signalbrief-firefox)
CFFIXED_USER_HOME="$signalbrief_firefox_profile" npm run test:browser -- --project=firefox
```

The walkthrough covers two kinds of stale draft. A newer saved handoff invalidates drafts against an older review baseline, even at the same evidence revision. Adding E4 also invalidates a draft against the previous evidence revision. The Worker tests verify both server responses and check that a retry against an older baseline does not make another model call.

The revised handoff shows the saved v1 and v2 hypotheses together, links the baseline to E1 and the revision to E4, and leaves the underlying cause open. The browser test opens those citations consecutively, checks keyboard focus restoration, and verifies both the version history and byte-identical Markdown downloads across reload. The separate Worker test reopens both versions after restarting workerd against the same SQLite data. [Reviewed handoff screenshot](revised-handoff.png)

An automated axe-core scan in Chromium reported zero violations in the launch screen, reviewed v2 at desktop and mobile widths, and the open evidence dialog. The keyboard walkthrough separately verifies citation activation and focus restoration.

## Workers AI

The controlled provider verifies the model request shape, structured response handling, failed inference and retry, citation validation, and daily call limits. Hosted browser access, real Llama answers, and live model quality evaluation are pending the Cloudflare deployment. The [live evaluation](EVALUATION.md) records the scenarios, expected grounding, and commands for that step.
