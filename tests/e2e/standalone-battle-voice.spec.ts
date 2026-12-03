import { expect, test, type Page } from "@playwright/test";
import { GROUP_COMMAND_DIALOGUE } from "../../src/game/content/group-command-dialogue";
import { OUTCOME_FEEDBACK_PORTRAIT, OUTCOME_FEEDBACK_TEXT } from "../../src/game/content/outcome-feedback";
import { PROMOTION_DIALOGUE_TEXT } from "../../src/game/content/promotion-dialogue.generated";
import { voiceLineFor } from "../../src/game/content/voice-catalog";
import { attackOnlyAdjacentEnemy } from "./command-controls";
import { captureVisualAudit } from "./visual-audit";

async function enterBattle(page: Page, entry: string, volume = "4") {
  await page.goto("/debug.html");
  await page.getByTestId("debug-voice-volume").selectOption(volume);
  await page.getByTestId(`debug-${entry}-link`).click();

  // Observe the normal entrance without enabling test mode or changing its audio timing.
  const voiceEvents = await page.evaluateHandle(async () => {
    const moduleUrl = "/src/game/presentation-probe.ts";
    const probe: typeof import("../../src/game/presentation-probe") = await import(moduleUrl);
    const events: string[] = [];
    probe.onPresentationProbe(({ type, voice }) => {
      if ((type === "voice-start" || type === "voice-end") && typeof voice === "string") {
        events.push(`${type}:${voice}`);
      }
    });
    return events;
  });
  const requested: string[] = [];
  const completed: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/assets/original/voice/")) requested.push(path);
  });
  page.on("requestfinished", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/assets/original/voice/")) completed.push(path);
  });
  await page.getByTestId(`${entry}-start`).click();
  await expect(page.getByTestId("battle-canvas")).toBeVisible();
  return { voiceEvents, requested, completed };
}

for (const entry of ["class-showdown", "arena"]) {
  test(`${entry} plays the first group order with the debug hub voice preference`, async ({ page }) => {
    const order = voiceLineFor(47, GROUP_COMMAND_DIALOGUE.allRest.page.upper?.text);
    if (!order) throw new Error("missing soldier group-order voice");
    const { voiceEvents, requested, completed } = await enterBattle(page, entry);
    await expect.poll(() => completed).toContain(order.source);
    if (entry === "arena") {
      const retreat = voiceLineFor(OUTCOME_FEEDBACK_PORTRAIT, OUTCOME_FEEDBACK_TEXT.retreat);
      if (!retreat) throw new Error("missing retreat voice");
      await expect.poll(() => completed).toContain(retreat.source);
      await page.keyboard.press("F4");
      await expect(page.getByTestId("retreat-confirm")).toBeVisible();
      await expect.poll(() => voiceEvents.jsonValue()).toContain(`voice-start:${retreat.key}`);
      await page.getByTestId("retreat-confirm-menu").getByRole("menuitem", { name: /取/u }).click();
      await expect(page.getByTestId("retreat-confirm")).toBeHidden();
    }
    await page.keyboard.press("g");
    await page.getByTestId("group-command-allRest").click();
    await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-record", "battle-command");
    await expect.poll(() => voiceEvents.jsonValue()).toContain(`voice-start:${order.key}`);
    expect(requested.filter((url) => url === order.source)).toHaveLength(1);
    expect(requested.every((url) => url.includes("/voice/line/"))).toBe(true);
    await captureVisualAudit(page.getByTestId("game-screen"), {
      path: `artifacts/playwright/${entry}-group-order-voice.png`,
    });
  });
}

test("promotion lab voices Nia's first promotion question", async ({ page }) => {
  const question = voiceLineFor(46, PROMOTION_DIALOGUE_TEXT.niaQuestion);
  if (!question) throw new Error("missing Nia promotion voice");
  const { voiceEvents, completed } = await enterBattle(page, "promotion-lab");
  await expect.poll(() => completed).toContain(question.source);
  // The lab starts with the cursor on Nia, adjacent to her paired opponent.
  await page.keyboard.press("Enter");
  await attackOnlyAdjacentEnemy(page);
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-record", "promotion", {
    timeout: 15_000,
  });
  await expect.poll(() => voiceEvents.jsonValue()).toContain(`voice-start:${question.key}`);
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/promotion-lab-voice.png",
  });
  await expect(page.getByTestId("promotion-layer")).toBeVisible({ timeout: 10_000 });
  expect(await voiceEvents.jsonValue()).toContain(`voice-end:${question.key}`);
});

test("standalone battles request no voice files when the debug hub voice setting is off", async ({ page }) => {
  const { voiceEvents, requested } = await enterBattle(page, "class-showdown", "0");
  await page.keyboard.press("g");
  await page.getByTestId("group-command-allRest").click();
  const dialogue = page.getByTestId("dialogue-layer");
  await expect(dialogue).toHaveAttribute("data-source-record", "battle-command");
  await expect(page.locator("#dialogue-text")).toContainText("補充體力");
  expect(requested).toEqual([]);
  expect(await voiceEvents.jsonValue()).toEqual([]);
});
