import { describe, expect, it } from "vitest";
import { DIAGONAL_EDGE_SCROLL_CURSORS, type BattlePointerCursor } from "../../src/game/edge-scroll-cursors";
import {
  HD_POINTER_SIZE_DIP,
  hdPointerAxisLayout,
  hdPointerDataUrl,
  hdPointerImage,
} from "../../src/game/hd-pointer-art";
import type { PointerSize } from "../../src/game/preferences";

const FRAMES: readonly BattlePointerCursor[] = ["hand", "up", "down", "left", "right", ...DIAGONAL_EDGE_SCROLL_CURSORS];
const SIZES: readonly PointerSize[] = ["small", "medium", "large"];

describe("REMAKE-223 HD pointer art", () => {
  it("draws all nine frames at every size inside the browsers' 128 DIP cursor limit", () => {
    for (const size of SIZES) {
      for (const frame of FRAMES) {
        const image = hdPointerImage(frame, size);
        expect(Number.isInteger(image.width) && Number.isInteger(image.height), `${frame}/${size}`).toBe(true);
        expect(Math.max(image.width, image.height), `${frame}/${size}`).toBeLessThanOrEqual(128);
        expect(Number.isInteger(image.hotspot.x) && Number.isInteger(image.hotspot.y), `${frame}/${size}`).toBe(true);
        expect(image.hotspot.x).toBeGreaterThanOrEqual(0);
        expect(image.hotspot.x).toBeLessThan(image.width);
        expect(image.hotspot.y).toBeGreaterThanOrEqual(0);
        expect(image.hotspot.y).toBeLessThan(image.height);
        // 點陣圖大小寫在 SVG 本身：瀏覽器按它決定游標的 DIP 大小。
        expect(image.svg).toMatch(new RegExp(`^<svg [^>]*width="${image.width}" height="${image.height}"`, "u"));
      }
    }
  });

  it("keeps every arrow tip on the bitmap edge it points at, so the edge scroll never drops to a system cursor", () => {
    // 瀏覽器只顯示完全落在可視視口內的游標；指標壓在視窗邊緣時，尖端那一側不能再多出任何像素。
    for (const size of SIZES) {
      for (const frame of FRAMES.filter((name) => name !== "hand")) {
        const { width, height, hotspot } = hdPointerImage(frame, size);
        if (frame.startsWith("up")) expect(hotspot.y, `${frame}/${size}`).toBe(0);
        if (frame.startsWith("down")) expect(hotspot.y, `${frame}/${size}`).toBe(height - 1);
        if (frame.endsWith("left")) expect(hotspot.x, `${frame}/${size}`).toBe(0);
        if (frame.endsWith("right")) expect(hotspot.x, `${frame}/${size}`).toBe(width - 1);
      }
      // 四向箭頭的另一軸熱點落在箭身中線附近。
      const up = hdPointerImage("up", size);
      expect(Math.abs(up.hotspot.x - up.width / 2)).toBeLessThanOrEqual(3);
      const right = hdPointerImage("right", size);
      expect(Math.abs(right.hotspot.y - right.height / 2)).toBeLessThanOrEqual(3);
    }
  });

  it("points the hand up-left with its hotspot on the fingertip", () => {
    for (const size of SIZES) {
      const hand = hdPointerImage("hand", size);
      // 圓指尖兩側伸出描邊，熱點離點陣圖左上角只有幾個 DIP。
      expect(hand.hotspot.x, size).toBeLessThanOrEqual(4);
      expect(hand.hotspot.y, size).toBeLessThanOrEqual(4);
      // 可見最長邊等於所選大小，另加右下的投影。
      expect(hand.width, size).toBeGreaterThanOrEqual(HD_POINTER_SIZE_DIP[size]);
      expect(hand.width, size).toBeLessThanOrEqual(HD_POINTER_SIZE_DIP[size] + 6);
    }
  });

  it("traces the hand in the original sprite's five colours only", () => {
    // 原版 `command-menu-pointer.png` 調色盤 1–5：暗橘、中間色、亮色、棕、白。高清手指照原版描，不另配色；
    // 投影沒有寫顏色（預設黑）。
    const original = ["#a27551", "#e78a45", "#ffbe69", "#ffdbaa", "#ffffff"];
    for (const size of SIZES) {
      const colours = new Set(hdPointerImage("hand", size).svg.match(/#[0-9a-f]{6}\b/giu));
      expect([...colours].sort(), size).toEqual(original);
    }
  });

  it("draws every arrow as a plain white silhouette like the original, on the hand's pixel scale", () => {
    // 原版 frame 1–4 與復刻四角的斜向箭頭都是純白剪影、沒有描邊；投影寫的是 `#000`。
    for (const size of SIZES) {
      for (const frame of FRAMES.filter((name) => name !== "hand")) {
        const colours = new Set(hdPointerImage(frame, size).svg.match(/#[0-9a-f]{6}\b/giu));
        expect([...colours], `${frame}/${size}`).toEqual(["#ffffff"]);
      }
      // 原版向上箭頭高 18 像素、手指最長邊約 23 像素，兩者同一比例尺（另加投影與取整）。
      const up = hdPointerImage("up", size);
      const dipPerPixel = HD_POINTER_SIZE_DIP[size] / 23;
      expect(up.height, size).toBeGreaterThanOrEqual(Math.floor(18 * dipPerPixel));
      expect(up.height, size).toBeLessThanOrEqual(Math.ceil(18.7 * dipPerPixel) + 3);
    }
  });

  it("grows every frame with the chosen size", () => {
    for (const frame of FRAMES) {
      const [small, medium, large] = SIZES.map((size) => hdPointerImage(frame, size));
      expect(small.width, frame).toBeLessThan(medium.width);
      expect(medium.width, frame).toBeLessThan(large.width);
    }
  });

  it("encodes a data URL that is safe inside CSS url(\"…\")", () => {
    const url = hdPointerDataUrl(hdPointerImage("hand", "medium"));
    expect(url.startsWith("data:image/svg+xml,")).toBe(true);
    expect(url).not.toMatch(/["#<>\s]/u);
    expect(decodeURIComponent(url.slice("data:image/svg+xml,".length))).toBe(hdPointerImage("hand", "medium").svg);
  });

  it("lays out an axis from its tip side", () => {
    // 外形 [-2, 10]、投影到 [-1.5, 12]，每單位 2 DIP。
    expect(hdPointerAxisLayout("start", -2, 10, -1.5, 12, 2)).toEqual({ size: 28, hotspot: 0, viewStart: -2 });
    expect(hdPointerAxisLayout("end", -2, 10, -1.5, 12, 2)).toEqual({ size: 24, hotspot: 23, viewStart: -2 });
    expect(hdPointerAxisLayout("origin", -2, 10, -1.5, 12, 2)).toEqual({ size: 28, hotspot: 4, viewStart: -2 });
  });
});
