import { describe, expect, it } from "vitest";
import {
  DIAGONAL_EDGE_SCROLL_CURSOR_ART,
  DIAGONAL_EDGE_SCROLL_CURSORS,
} from "../../src/game/edge-scroll-cursors";
import {
  HARDWARE_CURSOR_EDGE_MARGIN,
  HARDWARE_CURSOR_MAX_SIZE,
  hardwareCursorFits,
  hardwareCursorLayout,
  opaquePointerArtBox,
  pageLooksUnzoomed,
} from "../../src/game/native-pointer-hardware";

const hand = { width: 24, height: 24, hotspot: { x: 3, y: 2 } };
const downArrow = { width: 24, height: 19, hotspot: { x: 12, y: 18 } };
const leftArrow = { width: 24, height: 19, hotspot: { x: 0, y: 9 } };

describe("hardware pointer layout", () => {
  it("scales the frame to whole device pixels with the hotspot in CSS pixels", () => {
    // 桌面 2 倍画面、1 倍屏：每个逻辑像素 2×2 设备像素，热点 (3,2) 落在 (6,4)。
    expect(hardwareCursorLayout(hand, 2, 1)).toEqual({
      bitmapWidth: 48,
      bitmapHeight: 48,
      drawX: 0,
      drawY: 0,
      drawWidth: 48,
      drawHeight: 48,
      hotspotX: 6,
      hotspotY: 4,
      width: 48,
      height: 48,
    });
    // Retina 上整数 3 倍（CSS 1.5 倍）：热点像素起点 (9,6) 设备像素，x 不是整数 CSS px，
    // 左边补一列透明像素让它落在 10 = 5 CSS px，图样本身仍是完整的 3×3 方块。
    expect(hardwareCursorLayout(hand, 3, 2)).toMatchObject({
      bitmapWidth: 73,
      bitmapHeight: 72,
      drawX: 1,
      drawY: 0,
      hotspotX: 5,
      hotspotY: 3,
      width: 36.5,
      height: 36,
    });
  });

  it("puts the hotspot on the far device pixel of a tip that ends the frame", () => {
    // 下箭头的箭尖在最后一行：热点取箭尖像素最下面的设备像素，游标只比指针多伸出一个设备像素。
    const doubled = hardwareCursorLayout(downArrow, 2, 1);
    expect(doubled.hotspotY).toBe(37);
    expect(doubled.bitmapHeight - doubled.hotspotY).toBe(1);
    const retina = hardwareCursorLayout(downArrow, 4, 2);
    expect(retina).toMatchObject({ hotspotY: 38, drawY: 1, bitmapHeight: 77 });
    expect(retina.height - retina.hotspotY).toBe(0.5);
    // 左箭头的箭尖在第一列：热点就在最左一列。
    expect(hardwareCursorLayout(leftArrow, 2, 1)).toMatchObject({ hotspotX: 0, drawX: 0 });
  });

  it("keeps fractional scales inside the bitmap", () => {
    const layout = hardwareCursorLayout(hand, 2.7, 1.25);
    expect(layout.drawX + layout.drawWidth).toBeLessThanOrEqual(layout.bitmapWidth);
    expect(layout.drawY + layout.drawHeight).toBeLessThanOrEqual(layout.bitmapHeight);
    expect(Number.isInteger(layout.hotspotX) && Number.isInteger(layout.hotspotY)).toBe(true);
    expect(layout.width).toBeCloseTo(layout.bitmapWidth / 1.25, 10);
  });
});

describe("hardware pointer placement limits", () => {
  const viewport = { width: 1280, height: 800 };

  it("accepts the cursor only while it stays inside the viewport with room to move", () => {
    const layout = hardwareCursorLayout(hand, 2, 1);
    expect(hardwareCursorFits({ x: 400, y: 300 }, viewport, layout, 1)).toBe(true);
    // 手指朝右下伸出 42／44 px：离右缘或下缘不足这些再加余量，就交给精灵。
    const rightmost = viewport.width - (layout.width - layout.hotspotX) - HARDWARE_CURSOR_EDGE_MARGIN;
    expect(hardwareCursorFits({ x: rightmost, y: 300 }, viewport, layout, 1)).toBe(true);
    expect(hardwareCursorFits({ x: rightmost + 1, y: 300 }, viewport, layout, 1)).toBe(false);
    const lowest = viewport.height - (layout.height - layout.hotspotY) - HARDWARE_CURSOR_EDGE_MARGIN;
    expect(hardwareCursorFits({ x: 400, y: lowest }, viewport, layout, 1)).toBe(true);
    expect(hardwareCursorFits({ x: 400, y: lowest + 1 }, viewport, layout, 1)).toBe(false);
    // 热点左边还有 6 px 图：再往左移动余量就会伸出视口。
    expect(hardwareCursorFits({ x: layout.hotspotX + HARDWARE_CURSOR_EDGE_MARGIN, y: 300 }, viewport, layout, 1))
      .toBe(true);
    expect(hardwareCursorFits({ x: layout.hotspotX + HARDWARE_CURSOR_EDGE_MARGIN - 1, y: 300 }, viewport, layout, 1))
      .toBe(false);
  });

  it("lets arrows whose tip is the hotspot reach the last pixel of the viewport", () => {
    // 指针出不了视口，朝外的余量在边缘截止：战场贴着窗口时，边缘滚屏箭头一路都是系统游标。
    expect(hardwareCursorFits({ x: 0, y: 300 }, viewport, hardwareCursorLayout(leftArrow, 2, 1), 1)).toBe(true);
    expect(hardwareCursorFits({ x: 400, y: 799 }, viewport, hardwareCursorLayout(downArrow, 2, 1), 1)).toBe(true);
    expect(hardwareCursorFits({ x: 400, y: 799.5 }, viewport, hardwareCursorLayout(downArrow, 4, 2), 2)).toBe(true);
  });

  it("refuses cursors larger than the browsers allow", () => {
    const largest = hardwareCursorLayout({ width: 24, height: 24, hotspot: { x: 0, y: 0 } }, 5, 1);
    expect(largest.width).toBeLessThanOrEqual(HARDWARE_CURSOR_MAX_SIZE);
    expect(hardwareCursorFits({ x: 400, y: 300 }, viewport, largest, 1)).toBe(true);
    const tooLarge = hardwareCursorLayout({ width: 24, height: 24, hotspot: { x: 0, y: 0 } }, 6, 1);
    expect(tooLarge.width).toBeGreaterThan(HARDWARE_CURSOR_MAX_SIZE);
    expect(hardwareCursorFits({ x: 400, y: 300 }, viewport, tooLarge, 1)).toBe(false);
  });

  it("treats only an unzoomed page as safe for the system cursor", () => {
    expect(pageLooksUnzoomed(1280, 1280)).toBe(true);
    // Windows 的窗口外框计入 outerWidth。
    expect(pageLooksUnzoomed(1296, 1280)).toBe(true);
    // 110% 与 90% 页面缩放，以及读不到窗口外框的情况。
    expect(pageLooksUnzoomed(1280, Math.round(1280 / 1.1))).toBe(false);
    expect(pageLooksUnzoomed(1280, Math.round(1280 / 0.9))).toBe(false);
    expect(pageLooksUnzoomed(0, 1280)).toBe(false);
  });
});

describe("hardware pointer crop", () => {
  it("drops the transparent border of the diagonal arrows and keeps the hotspot on the tip", () => {
    for (const cursor of DIAGONAL_EDGE_SCROLL_CURSORS) {
      const { rows, hotspot } = DIAGONAL_EDGE_SCROLL_CURSOR_ART[cursor];
      const box = opaquePointerArtBox((x, y) => rows[y][x] === "#", rows[0].length, rows.length, hotspot);
      expect(box).toMatchObject({ left: 1, top: 1, width: rows[0].length - 2, height: rows.length - 2 });
      // 箭尖落在外接框的角上：朝右／下的箭头因此是最后一列／行，能贴着视口边缘。
      expect(box.hotspot.x).toBe(cursor.endsWith("right") ? box.width - 1 : 0);
      expect(box.hotspot.y).toBe(cursor.startsWith("down") ? box.height - 1 : 0);
    }
  });

  it("keeps a transparent hotspot pixel inside the box", () => {
    const box = opaquePointerArtBox((x, y) => x >= 4 && y >= 4 && x < 8 && y < 8, 12, 12, { x: 1, y: 10 });
    expect(box).toEqual({ left: 1, top: 4, width: 7, height: 7, hotspot: { x: 0, y: 6 } });
  });
});
