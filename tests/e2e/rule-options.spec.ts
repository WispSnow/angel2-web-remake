import { expect, type Page, test } from "@playwright/test";
import { arenaBattleState, clickArenaWorldCell, type ArenaBattleDebugState } from "./arena-test-support";
import { hostMenu, openHostMenu, resumeFromHostMenu } from "./host-menu-helpers";
import { captureVisualAudit } from "./visual-audit";

/**
 * `REMAKE-215`／`REMAKE-216` 懷舊規則選項：右下角宿主選單裡的「敗退保留經驗」與「原版冰雪」。
 * 兩者預設關閉、按瀏覽器保存；正式戰役表面兩個都列，競技場與對陣實驗室的獨立戰鬥只列
 * 「原版冰雪」（`REMAKE-222`），沒有戰鬥的實驗室不列。
 */

const RULE_PREFERENCES_KEY = "angel2.preferences.rules.v1";

const keepRow = (page: Page) => page.getByTestId("host-menu-row-keep-growth");
const iceRow = (page: Page) => page.getByTestId("host-menu-row-original-ice");

async function storedRules(page: Page): Promise<unknown> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), RULE_PREFERENCES_KEY);
}

async function setOriginalIceFromMenu(page: Page, enabled: boolean): Promise<void> {
  await openHostMenu(page);
  if (await iceRow(page).getAttribute("aria-checked") !== String(enabled)) await iceRow(page).click();
  await expect(iceRow(page)).toHaveAttribute("aria-checked", String(enabled));
  await resumeFromHostMenu(page);
}

test("the corner menu offers both nostalgia switches, off by default and remembered", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("startup-screen")).toBeVisible();
  await openHostMenu(page);
  const description = page.getByTestId("host-menu-description");

  for (const [row, lamp] of [
    [keepRow(page), page.getByTestId("host-menu-keep-growth-lamp")],
    [iceRow(page), page.getByTestId("host-menu-original-ice-lamp")],
  ] as const) {
    await expect(row).toHaveAttribute("role", "menuitemcheckbox");
    await expect(row).toHaveAttribute("aria-checked", "false");
    await expect(lamp).toHaveAttribute("data-state", "off");
  }
  expect(await storedRules(page)).toBeNull();

  // Keyboard: ↓ from 繼續遊戲 → 畫面縮放 → 游標大小 → 敗退保留經驗, Enter toggles it.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(keepRow(page)).toBeFocused();
  await expect(description).toContainText("敗退保留經驗");
  await expect(description).toContainText("關");
  await expect(description).toContainText("回到進入本關時");
  await page.keyboard.press("Enter");
  await expect(keepRow(page)).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("host-menu-keep-growth-lamp")).toHaveAttribute("data-state", "on");
  await expect(description).toContainText("保留這次嘗試得到的經驗值");

  // Pointer: one click on 原版冰雪.
  await iceRow(page).click();
  await expect(iceRow(page)).toHaveAttribute("aria-checked", "true");
  await expect(description).toContainText("原版機制明顯過強、不平衡");
  expect(await storedRules(page)).toEqual({ keepFailedAttemptGrowth: true, originalIce: true });
  await captureVisualAudit(page.getByTestId("host-menu"), { path: "artifacts/playwright/rule-options-host-menu.png" });

  await page.reload();
  await expect(page.getByTestId("startup-screen")).toBeVisible();
  await openHostMenu(page);
  await expect(keepRow(page)).toHaveAttribute("aria-checked", "true");
  await expect(iceRow(page)).toHaveAttribute("aria-checked", "true");
  await keepRow(page).click();
  await expect(keepRow(page)).toHaveAttribute("aria-checked", "false");
  expect(await storedRules(page)).toEqual({ keepFailedAttemptGrowth: false, originalIce: true });
});

test("labs without a battle do not show the switches", async ({ page }) => {
  await page.goto("/combat-lab.html");
  await openHostMenu(page);
  await expect(hostMenu(page).locator("[data-host-menu-row]").first()).toBeVisible();
  await expect(keepRow(page)).toHaveCount(0);
  await expect(iceRow(page)).toHaveCount(0);
});

test("the class showdown battle lists only 原版冰雪 (REMAKE-222)", async ({ page }) => {
  await page.goto("/class-showdown.html?test=1");
  await page.getByTestId("class-showdown-start").click();
  await expect(page.getByTestId("battle-canvas")).toBeVisible();
  await openHostMenu(page);
  await expect(iceRow(page)).toHaveAttribute("aria-checked", "false");
  await expect(keepRow(page)).toHaveCount(0);
});

test("an arena battle follows 原版冰雪: the outer ring stays and freezes, and a frozen enemy can be shot", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/arena.html?test=1");
  await page.getByTestId("arena-clear").click();
  const placed = await page.evaluate(() => {
    const arena = window.__ANGEL2_ARENA__;
    if (!arena) return [];
    arena.setSide(1);
    arena.setClass("wizard");
    arena.setLevel(1);
    const wizard = arena.interact(20, 30);
    arena.setClass("archer");
    const archer = arena.interact(22, 32);
    arena.setSide(2);
    arena.setClass("soldier");
    const inner = arena.interact(21, 30);
    const outer = arena.interact(23, 30);
    return [wizard, archer, inner, outer];
  });
  expect(placed).toEqual([true, true, true, true]);
  await page.getByTestId("arena-start").click();
  await expect(page.getByTestId("battle-canvas")).toBeVisible();

  // The arena lists the one switch that reaches a battle; retry growth needs a campaign stage.
  await openHostMenu(page);
  await expect(keepRow(page)).toHaveCount(0);
  await expect(iceRow(page)).toHaveAttribute("aria-checked", "false");
  await captureVisualAudit(page.getByTestId("host-menu"), { path: "artifacts/playwright/rule-options-arena-host-menu.png" });
  await resumeFromHostMenu(page);
  await setOriginalIceFromMenu(page, true);

  const before = await arenaBattleState(page);
  const outerBefore = before?.units.find(({ x, y }) => x === 23 && y === 30);
  if (!outerBefore) throw new Error("arena outer-ring enemy missing");

  await clickArenaWorldCell(page, 20, 30);
  await page.getByTestId("unit-command-technique").click();
  await page.getByTestId("technique-ice-2").click();
  // Original ice: the whole 25-cell footprint is one freeze band.
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-ice-cast-preview-freeze-cell-count", "25");
  await expect(page.getByTestId("battle-canvas"))
    .toHaveAttribute("data-ice-cast-preview-displacement-cell-count", "0");
  await page.keyboard.press(" ");
  await page.waitForFunction(() => {
    const battle = (window.__ANGEL2_ARENA__?.getState() as { battle?: ArenaBattleDebugState }).battle;
    return battle?.lastSpecialAction?.actionId === "ice-2" && battle.specialActionPresentation === undefined;
  });
  const frozen = await arenaBattleState(page);
  // REMAKE-221: the value-3 neighbour steps down one cell, the value-1 rim stays put; both freeze.
  expect(frozen?.lastSpecialAction?.affectedUnits).toEqual([
    expect.objectContaining({ positionAfter: { x: 21, y: 31 }, actionDisabledAfter: true, moved: true }),
    expect.objectContaining({
      unitId: outerBefore.id,
      positionAfter: { x: 23, y: 30 },
      actionDisabledAfter: true,
      moved: false,
    }),
  ]);

  // Original ice does not shield a frozen unit: the archer may shoot it, and it stays frozen.
  await clickArenaWorldCell(page, 22, 32);
  await page.getByTestId("unit-command-shoot").click();
  await expect(page.getByTestId("game-screen")).toHaveAttribute("data-action-mode", "specialTarget");
  await clickArenaWorldCell(page, 23, 30);
  await page.waitForFunction(() => {
    const battle = (window.__ANGEL2_ARENA__?.getState() as { battle?: ArenaBattleDebugState }).battle;
    return battle?.lastSpecialAction?.actionId === "archer-shot" && battle.specialActionPresentation === undefined;
  }, undefined, { timeout: 30_000 });
  const shot = await arenaBattleState(page);
  expect(shot?.lastSpecialAction).toMatchObject({ blocked: false });
  expect(shot?.lastSpecialAction?.affectedUnits).toEqual([
    expect.objectContaining({ unitId: outerBefore.id, actionDisabledAfter: true }),
  ]);
  const outerAfter = shot?.units.find(({ id }) => id === outerBefore.id);
  expect(outerAfter?.life).toBeLessThan(outerBefore.life);
  expect(outerAfter?.actionDisabled).toBe(true);
  expect(pageErrors).toEqual([]);
});

interface IceDebugState {
  units: Array<{ id: string; x: number; y: number; actionDisabled: boolean }>;
  lastSpecialAction?: { actionId?: string; affectedUnits: Array<{ unitId: string; moved: boolean }> };
  specialActionPresentation?: object;
}

const iceState = (page: Page) => page.evaluate(() => window.__ANGEL2__?.getState() as IceDebugState);

test("原版冰雪 previews one band and pushes in the fixed native order", async ({ page }) => {
  await page.goto("/?debugScenario=stage-01-magician&difficulty=0&test=1");
  const canvas = page.getByTestId("battle-canvas");
  await expect(canvas).toBeVisible();
  await expect(page.getByTestId("game-screen")).toHaveAttribute("data-phase", "player");

  // Remake rules first: the preview has the amber shove-only ring.
  await page.keyboard.press("Space");
  await page.getByTestId("unit-command-technique").click();
  await page.getByTestId("technique-ice-1").click();
  await expect(page.getByTestId("game-screen")).toHaveAttribute("data-action-mode", "selfAreaConfirm");
  await expect(canvas).not.toHaveAttribute("data-ice-cast-preview-displacement-cell-count", "0");
  await expect(page.getByTestId("ice-cast-summary")).toContainText("黃圈只推開");
  const footprint = Number(await canvas.getAttribute("data-ice-cast-preview-freeze-cell-count"))
    + Number(await canvas.getAttribute("data-ice-cast-preview-displacement-cell-count"));

  // Switching mid-preview takes effect at once: the whole footprint freezes.
  await setOriginalIceFromMenu(page, true);
  await expect(canvas).toHaveAttribute("data-ice-cast-preview-displacement-cell-count", "0");
  await expect(canvas).toHaveAttribute("data-ice-cast-preview-freeze-cell-count", String(footprint));
  await expect(page.getByTestId("ice-cast-summary")).not.toContainText("黃圈只推開");
  // The full sentence (title / accessible name) follows the switch too.
  await expect(page.getByTestId("ice-cast-summary")).toHaveAttribute("aria-label", /範圍內的敵軍都會被冰封/u);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/rule-options-original-ice-preview.png" });

  const before = await iceState(page);
  const target = before.units.find(({ id }) => id === "2:45");
  if (!target) throw new Error("stage-01-magician fields 2:45 beside the magician");
  await page.keyboard.press(" ");
  await page.waitForFunction(() => {
    const current = window.__ANGEL2__?.getState() as IceDebugState | undefined;
    return current?.lastSpecialAction?.actionId === "ice-1" && current.specialActionPresentation === undefined;
  });
  const after = await iceState(page);
  const pushed = after.units.find(({ id }) => id === "2:45");
  // The fixture stands it due east of the caster. The remake pushes it further east
  // (REMAKE-096); the native down/up/left/right scan takes a vertical step instead.
  expect(pushed).toMatchObject({ x: target.x, actionDisabled: true });
  expect(Math.abs((pushed?.y ?? target.y) - target.y)).toBe(1);
  await expect(canvas).toHaveAttribute("data-ice-disabled-unit-ids", /2:45/u);
});
