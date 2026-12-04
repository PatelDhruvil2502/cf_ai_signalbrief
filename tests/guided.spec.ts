import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { prompts } from "../shared/contracts";

async function download(page: Page) {
  const promise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download Markdown" }).click();
  const file = await promise;
  const path = await file.path();
  expect(path).not.toBeNull();
  expect(file.suggestedFilename()).toBe("signalbrief-v2.md");
  return readFile(path!);
}

for (const viewport of [{ width: 1440, height: 1070 }, { width: 390, height: 844 }]) {
  test(`guided reviewer walkthrough at ${viewport.width}px`, async ({ page, request, browser }) => {
    const started = performance.now();
    const uncaught: string[] = [];
    page.on("pageerror", (error) => uncaught.push(error.message));
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "What can the next shift actually rely on?" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try live sample" })).toHaveCount(0);
    await page.getByRole("button", { name: "Try guided sample" }).click();
    await expect(page.getByRole("heading", { name: "Checkout error spike", exact: true })).toBeVisible();
    await expect(page.getByText("3 sources · Evidence r3")).toBeVisible();
    await page.getByRole("button", { name: prompts.release }).click();
    await expect(page.getByText(/Release causality is still open/)).toBeVisible();

    const citation = page.getByRole("button", { name: "Inspect evidence E1", exact: true }).first();
    await citation.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Evidence E1" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Close evidence" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Evidence E1" })).not.toBeVisible();
    await expect(citation).toBeFocused();

    await page.getByRole("button", { name: "Draft handoff", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save reviewed handoff" })).toBeEnabled();
    await page.getByRole("button", { name: "Draft handoff", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save reviewed handoff" })).toHaveCount(2);
    await page.getByRole("button", { name: "Save reviewed handoff" }).first().click();
    await expect(page.getByRole("heading", { name: "Reviewed handoff v1" })).toBeVisible();
    await page.getByRole("button", { name: "Conversation" }).click();
    await expect(page.getByText("A newer handoff was reviewed. Draft again to use it as the baseline.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save reviewed handoff" })).toBeDisabled();
    await page.getByRole("button", { name: "Draft handoff", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save reviewed handoff" }).last()).toBeEnabled();

    await page.getByRole("button", { name: "Add late evidence" }).click();
    await expect(page.getByText("4 sources · Evidence r4")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save reviewed handoff" }).last()).toBeDisabled();
    await expect(page.getByText("Evidence changed. Draft again to review the latest sources.").last()).toBeVisible();
    await page.getByRole("button", { name: prompts.followUp }).click();
    await expect(page.getByText("The initial timing made the release worth investigating.")).toBeVisible();
    await page.getByRole("button", { name: "Draft handoff", exact: true }).click();
    const revisedDraft = page.getByRole("article")
      .filter({ has: page.getByRole("heading", { name: "Handoff draft" }) })
      .filter({ has: page.getByRole("heading", { name: "What changed" }) });
    await expect(revisedDraft.getByRole("heading", { name: "What changed" })).toBeVisible();
    await revisedDraft.getByRole("button", { name: "Save reviewed handoff" }).click();
    await expect(page.getByRole("heading", { name: "Reviewed handoff v2" })).toBeVisible();

    await page.getByRole("button", { name: "v1 Out of date", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Reviewed handoff v1" })).toBeVisible();
    await page.getByRole("button", { name: "v2 Current", exact: true }).click();
    const first = await download(page);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Reviewed handoff v2" })).toBeVisible();
    const second = await download(page);
    expect(first.equals(second)).toBe(true);
    const report = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Reviewed handoff v2" }) });
    await expect(report.getByText(/version comparison weakens the release-only explanation/)).toBeVisible();
    await expect(report.getByText(/underlying cause is unknown/)).toBeVisible();
    const comparison = report.getByRole("region", { name: "Hypothesis comparison" });
    await expect(comparison.getByText(/Release causality is still open/)).toBeVisible();
    await expect(comparison.getByRole("heading", { name: "Revised assessment · v2" })).toBeVisible();
    const baselineCitation = comparison.getByRole("button", { name: "Inspect evidence E1" });
    await baselineCitation.click();
    await expect(page.getByRole("dialog", { name: "Evidence E1" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(baselineCitation).toBeFocused();
    const evidence = report.getByRole("button", { name: "Inspect evidence E4" }).first();
    await evidence.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Evidence E4" }).getByText(/5.9% errors/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(evidence).toBeFocused();
    expect(second.toString()).toContain("[E4](#e4)");
    expect(second.toString()).toContain("Guided fixture");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    expect(uncaught).toEqual([]);
    for (const endpoint of ["/api", "/api/made-up"]) {
      const response = await request.get(endpoint);
      expect(response.status()).toBe(404);
      expect(response.headers()["content-type"]).toContain("application/json");
    }

    if (viewport.width === 1440 && browser.browserType().name() === "chromium" && process.env.SIGNALBRIEF_CAPTURE === "1") {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: "docs/revised-handoff.png", animations: "disabled", fullPage: true });
    }
    const seconds = ((performance.now() - started) / 1000).toFixed(2);
    const sha256 = createHash("sha256").update(second).digest("hex");
    console.log(`${viewport.width}px, ${browser.browserType().name()} ${browser.version()}: ${seconds}s through reload, export and citation; SHA-256 ${sha256}`);
  });
}

test("blank evidence remains plain text and entering guided preserves the blank workspace", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start blank" }).click();
  await page.getByLabel("Incident title").fill("Synthetic isolation check");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("button", { name: "Add evidence", exact: true }).click();
  await page.getByLabel("Source label").fill("Pasted evidence");
  const raw = "<script>window.injected = true</script>";
  await page.getByLabel("Observation").fill(raw);
  await page.getByRole("button", { name: "Save evidence" }).click();
  await expect(page.getByText(raw, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => "injected" in window)).toBe(false);
  await page.getByRole("button", { name: "All workspaces" }).click();
  await page.getByRole("button", { name: "Try guided sample" }).click();
  await expect(page.getByRole("heading", { name: "Checkout error spike", exact: true })).toBeVisible();
  await expect(page.getByText(raw, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "All workspaces" }).click();
  await page.getByRole("button", { name: "Resume blank workspace" }).click();
  await expect(page.getByText(raw, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reset workspace" }).click();
  await page.getByRole("button", { name: "Clear workspace" }).click();
  await expect(page.getByRole("button", { name: "Start blank" })).toBeVisible();
  await page.getByRole("button", { name: "Try guided sample" }).click();
  await expect(page.getByRole("heading", { name: "Checkout error spike", exact: true })).toBeVisible();
});
