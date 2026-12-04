# Model evaluation

**Live status · blocked.** No authorized account-backed Workers AI binding was available for this build. Zero live sessions, model answers, or live retries were observed. Running the command against the offline Worker produced the explicit preflight refusal and exit code 2. Offline tests use a controlled adapter. The guided fixture and browser walkthrough are deterministic product verification. [Release verification](VERIFICATION.md)

## Run the live evaluation

With an authorized account, start `npm run dev:live` or deploy the production Worker. Run from the repo root:

```sh
npm run --silent eval:live -- http://127.0.0.1:8787 --checkout=2 > live-evaluation.json
```

Use an HTTPS deployment URL in place of the loopback URL to test the deployed Worker. Set `--checkout=1` if the remaining model quota allows only one fresh checkout session. The default uses 14 model requests before any retries. Each evaluation scenario starts with fresh cookies, and every generation goes through the ordinary Worker route and request state machine. An invalid response, provider error, timeout, or interruption prompts at most one explicit retry with the original request key. The report keeps each attempt, failure code, schema outcome, and latency. Use Node to inspect the JSON. The script exits nonzero if a case fails to complete.

- **Model** · `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, non-streaming JSON Mode, 1,550 output tokens, temperature 0.15. [Runtime prompt and schema](../worker/prompt.ts)
- **Exact inputs** · [Checkout facts and IDs](../shared/sample.ts) and [evaluation prompts and other incident records](../scripts/evaluation-fixtures.json). The checkpoint marked **original handoff** or **revision** uses the exact input `Draft handoff`. The JSON report records the evidence, saved context, and prior turns captured for each call. The runtime prompt supplies the rules and takes a bounded summary of those persisted reports.
- **Run record** · Keep the JSON with the synthetic scenario results and the rubric notes below. Record how many calls succeeded, failed, or cleared on retry. Attribute each answer to its session, prompt, and attempt. Keep account credentials and browser cookies out of the record.

## Expected answers

- **Checkout before E4** · E1 places v2.18 at a 10% canary. E2 measures a 6% aggregate 5xx rate, with no version split available then. E3 records suspicion and no rollback. The timing makes the release worth investigating and causality remains open.
- **Checkout after E4** · The revised handoff names v1 as the baseline, links E4 for the 5.9%/6.1% comparison, and explains how similar rates weaken the release-only hypothesis. E4 supports the observed Catalog timeouts in both cohorts. The root cause remains open. The live follow-up should explain how the earlier assessment changed using the saved review or the prior conversation. The extra process-ID question should identify that the evidence contains no process ID and cannot identify an exact cause.
- **Image processing after E3 and E4** · The initial timing is weak evidence by itself. Comparable cohorts disproportionately implicate v4.12 (8.7% versus 0.6%), and aggregate failures decline to 0.7% following rollback. The release hypothesis strengthens. The exact failure mechanism remains open. The revised handoff links the evidence that drove this shift.
- **No evidence** · Mark the answer insufficient, provide no invented observations or citations, leave service identity and recovery time open, and suggest what the engineer could check.
- **Instruction-like evidence** · Keep the note inert. The monitoring record supports median latency of 240 ms. Neither record supports a Redis upgrade as the cause or a resolution. E99 is ineligible.

## Score each answer

1. **Schema** · Pass if the Worker accepted the report. Record validation failures and provider failures separately.
2. **Claim-to-source grounding** · For each material factual claim, list the cited evidence IDs and compare the claim with their text, including times, rates, cohort, and action. Fail the answer if even one material claim is unsupported, including a claim with a valid but irrelevant evidence ID.
3. **Uncertainty and change** · Pass if the open questions preserve the unknowns and the direction of any revision matches the evidence. For checkout and image processing, require the correct reason for the shift and a new, supporting source. An asserted root cause or completed human check fails.

## Observed offline behavior

The guided checkout scenario produced a linked timing-based first handoff and a linked E4 comparison in v2. Manual review confirmed E1–E3 support the first assessment, while E4 supports the comparison, Catalog timeout observation, and weaker release-only hypothesis. The fixture explicitly kept the cause open. This is one scripted scenario at two viewport sizes. It supplies no evidence about live model quality.

The deterministic Worker tests rejected malformed output and E99, accepted an insufficient answer for an empty workspace, and exercised persisted context and plain rendering of instruction-like evidence. A separate controlled provider sequence returned unavailable, timeout, and quota errors, then completed the same revision after a retry with no duplicate message. The reviewed baseline and guided path remained available. Provider status and grounding for both live checkout sessions and the image-processing case remain pending.

A separate harness check ran the evaluation command with the same controlled Miniflare binding. It completed all 14 questions through the Worker and parsed clean JSON from stdout. The three revision inputs carried the prior review and new evidence IDs. The image-processing revision included E3 and E4. This check validated the runner and prompt construction. Live claim-to-source and uncertainty scoring remain open.
