import { expect, test, type Locator, type Page } from "@playwright/test";
import type { BattlePointerCursor } from "../../src/game/edge-scroll-cursors";
import { hdPointerImage } from "../../src/game/hd-pointer-art";
import type { PointerSize } from "../../src/game/preferences";
import { openHostMenu, resumeFromHostMenu } from "./host-menu-helpers";
import { captureVisualAudit } from "./visual-audit";

/**
 * `REMAKE-223`：「美術風格　高清」的游標換成復刻自繪的高清九態，固定宿主尺寸，大小由宿主選單的
 * 「游標大小」決定。原版風格的游標照舊（見 `display-scaling.spec.ts`）。
 */

const DISPLAY_KEY = "angel2.preferences.display.v1";

const moveTo = async (page: Page, screen: Locator, logical: { x: number; y: number }) => {
  const box = await screen.boundingBox();
  if (!box) throw new Error("the logical screen has no layout box");
  await page.mouse.move(box.x + (logical.x + 0.5) * box.width / 640, box.y + (logical.y + 0.5) * box.height / 350);
};

/** 解開 `url("data:image/svg+xml,…") x y, keyword`，並確認瀏覽器真的能把這張 SVG 點陣化。 */
const readHdCursor = (target: Locator) => target.evaluate(async (element) => {
  const value = getComputedStyle(element).cursor;
  const match = /^url\("(data:image\/svg\+xml,[^"]+)"\) (\d+) (\d+), ([a-z-]+)$/u.exec(value);
  if (!match) return { value: value.slice(0, 80) };
  const image = new Image();
  image.src = match[1];
  await image.decode();
  return {
    hotspot: { x: Number(match[2]), y: Number(match[3]) },
    fallback: match[4],
    bitmap: { width: image.naturalWidth, height: image.naturalHeight },
  };
});

const expectedCursor = (frame: BattlePointerCursor, size: PointerSize, fallback: string) => {
  const image = hdPointerImage(frame, size);
  return { hotspot: image.hotspot, fallback, bitmap: { width: image.width, height: image.height } };
};

test("REMAKE-223: 高清 swaps every pointer frame for the fixed-size HD art and 游標大小 resizes it", async ({ page }) => {
  await page.goto("/?debugScenario=stage-00-player&difficulty=0&test=1");
  const canvas = page.getByTestId("battle-canvas");
  const screen = page.getByTestId("game-screen");
  await expect(canvas).toBeVisible();
  await page.addStyleTag({ content: ".debug-toolbar { display: none !important; }" });

  // 原版風格：仍是原版手指，沒有高清標記。
  await moveTo(page, screen, { x: 200, y: 150 });
  await expect(screen).toHaveAttribute("data-native-pointer", "hardware");
  await expect(screen).not.toHaveAttribute("data-pointer-art", "hd");
  expect(await canvas.evaluate((element) => getComputedStyle(element).cursor)).not.toContain("svg");

  // 在「遊戲功能」切到高清，游標當場換掉，不必重新整理。
  await page.keyboard.press("Escape");
  await page.getByTestId("system-command-settings").click();
  await page.getByTestId("settings-portrait-style-hd").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("settings-menu")).toBeHidden();
  await expect(screen).toHaveAttribute("data-pointer-art", "hd");

  await moveTo(page, screen, { x: 200, y: 150 });
  await expect(canvas).toHaveAttribute("data-native-pointer-cursor", "hand");
  await expect.poll(() => readHdCursor(canvas)).toEqual(expectedCursor("hand", "medium", "pointer"));
  // 邊緣捲動的箭頭各自換成高清版，圖被拒時退到對應的系統游標，不經過原版點陣圖。
  await moveTo(page, screen, { x: 220, y: 5 });
  await expect(canvas).toHaveAttribute("data-native-pointer-cursor", "up");
  await expect.poll(() => readHdCursor(canvas)).toEqual(expectedCursor("up", "medium", "n-resize"));
  await moveTo(page, screen, { x: 5, y: 340 });
  await expect(canvas).toHaveAttribute("data-native-pointer-cursor", "down-left");
  await expect.poll(() => readHdCursor(canvas)).toEqual(expectedCursor("down-left", "medium", "sw-resize"));
  // 右欄的 DOM 控件同樣是高清手指。
  await expect.poll(() => readHdCursor(page.getByTestId("unit-hud")))
    .toEqual(expectedCursor("hand", "medium", "pointer"));

  // 宿主選單的「游標大小」：三檔，說明寫明只用於高清。
  await openHostMenu(page);
  await page.getByTestId("host-menu-row-pointer-size").click();
  await expect(page.getByTestId("host-menu-submenu").getByRole("menuitemradio")).toHaveText(
    ["小", "中", "大"].map((label) => new RegExp(`^\\s*${label}`)),
  );
  await expect(page.getByTestId("host-menu-option-medium")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("host-menu-description")).toContainText("固定大小");
  await page.getByTestId("host-menu-option-large").click();
  await expect(page.getByTestId("host-menu-submenu")).toBeHidden();
  await expect(page.getByTestId("host-menu-description")).toContainText("大");
  await resumeFromHostMenu(page);
  await moveTo(page, screen, { x: 201, y: 150 });
  await expect.poll(() => readHdCursor(canvas)).toEqual(expectedCursor("hand", "large", "pointer"));

  // 觸控筆的畫面內精灵也是高清圖：精確落在指標上，大小是 DIP 而不是遊戲像素。
  const sprite = page.getByTestId("native-pointer");
  const box = await screen.boundingBox();
  if (!box) throw new Error("the logical screen has no layout box");
  const input = await page.context().newCDPSession(page);
  await input.send("Input.dispatchMouseEvent", {
    type: "mouseMoved", pointerType: "pen", x: Math.round(box.x + 300), y: Math.round(box.y + 160),
  });
  await expect(screen).toHaveAttribute("data-native-pointer", "sprite");
  await expect(sprite).toBeVisible();
  const large = hdPointerImage("hand", "large");
  const spriteBox = await sprite.boundingBox();
  expect(spriteBox?.width).toBeCloseTo(large.width * box.width / 640, 1);
  expect(spriteBox && spriteBox.x + large.hotspot.x * box.width / 640).toBeCloseTo(Math.round(box.x + 300), 0);
  expect(await sprite.evaluate((element) => getComputedStyle(element).backgroundImage)).toContain("data:image/svg+xml");
  await captureVisualAudit(screen, { path: "artifacts/playwright/hd-pointer-pen.png" });

  // 鍵盤開選單的滑行手形與宿主游標同一張圖、同一大小。
  const glide = page.getByTestId("command-menu-pointer");
  expect(await glide.evaluate((element) => {
    const style = getComputedStyle(element);
    return { width: style.width, height: style.height, image: style.backgroundImage.startsWith('url("data:image/svg+xml') };
  })).toEqual({
    width: `${large.width * box.width / 640}px`,
    height: `${large.height * box.width / 640}px`,
    image: true,
  });

  // 偏好按瀏覽器保存。
  await page.reload();
  await expect(screen).toHaveAttribute("data-pointer-art", "hd");
  expect(JSON.parse(await page.evaluate((key) => localStorage.getItem(key) ?? "{}", DISPLAY_KEY)))
    .toMatchObject({ portraitStyle: "hd", pointerSize: "large" });

  // 切回原版，高清標記與變數一起撤掉。
  await page.addStyleTag({ content: ".debug-toolbar { display: none !important; }" });
  await page.keyboard.press("Escape");
  await page.getByTestId("system-command-settings").click();
  await page.getByTestId("settings-portrait-style-original").click();
  await expect(screen).not.toHaveAttribute("data-pointer-art", "hd");
  expect(await screen.evaluate((element) => element.style.getPropertyValue("--native-pointer-hd-hand"))).toBe("");
});
