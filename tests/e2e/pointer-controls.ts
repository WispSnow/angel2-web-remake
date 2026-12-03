import { expect, type Locator, type Page } from "@playwright/test";

/**
 * 画面内指针（`src/game/native-pointer.ts`）在视口边缘等系统游标接不了手的地方是逻辑画面
 * 里的真实 DOM 精灵，会跟着截图一起被拍下来。逐像素比对前先把指针移到画面下方的宿主区域，
 * 精灵收起、交回宿主游标，比对的就只有游戏画面本身。
 */
export async function parkPointerOutsideScreen(
  page: Page,
  screen: Locator = page.getByTestId("game-screen"),
): Promise<void> {
  const box = await screen.boundingBox();
  if (!box) throw new Error("the logical screen has no layout box to park the pointer beside");
  const viewport = page.viewportSize();
  const below = box.y + box.height + 2;
  const beside = box.x + box.width + 2;
  if (viewport && below < viewport.height) await page.mouse.move(box.x + 2, below);
  else if (viewport && beside < viewport.width) await page.mouse.move(beside, box.y + 2);
  else throw new Error("the logical screen fills the viewport; nowhere outside it to park the pointer");
  await expect(screen.getByTestId("native-pointer")).toBeHidden();
}

export interface HardwarePointerRead {
  /** `image-set()` 声明的分辨率（dppx）。 */
  readonly resolution: number;
  /** 声明的热点，CSS px。 */
  readonly hotspot: Readonly<{ x: number; y: number }>;
  readonly bitmap: Readonly<{ width: number; height: number }>;
  /** 去掉透明边以后，PNG 与同一帧原图按设备倍率最近邻放大的结果逐像素相同。 */
  readonly matchesArt: boolean;
  /** 热点在不透明内容里的设备像素位置：实际值，与原图热点像素放大后应在的位置。 */
  readonly hotspotInArt: Readonly<{ x: number; y: number }>;
  readonly expectedHotspotInArt: Readonly<{ x: number; y: number }>;
}

/**
 * 系统游标接手（`src/game/native-pointer-hardware.ts`）时 `target` 上生效的游标：解出
 * `image-set()` 里的 PNG，与精灵读的同一帧原图（原版五帧来自资源包变量，斜向箭头来自
 * 像素表画成的变量）比对。`deviceScale` 是每逻辑像素的设备像素数，必须是整数。
 */
export async function readHardwarePointer(
  target: Locator,
  frame: string,
  hotspot: Readonly<{ x: number; y: number }>,
  deviceScale: number,
): Promise<HardwarePointerRead> {
  if (!Number.isInteger(deviceScale)) throw new Error(`readHardwarePointer needs an integer scale, got ${deviceScale}`);
  return target.evaluate(async (element, { frame, hotspot, deviceScale }) => {
    const value = getComputedStyle(element).cursor;
    const declared = /^(?:-webkit-)?image-set\(url\("([^"]+)"\) ([\d.]+)dppx\) (\d+) (\d+), none$/u.exec(value);
    if (!declared) throw new Error(`not a hardware pointer: ${value.slice(0, 120)}`);
    const screen = element.closest<HTMLElement>(".logical-screen");
    if (!screen) throw new Error("the target is not inside a logical screen");
    const property = frame === "hand"
      ? "--native-cursor-hand-image"
      : frame.includes("-") ? `--edge-scroll-cursor-${frame}-image` : `--native-cursor-${frame}-image`;
    const source = /url\("?([^")]+)"?\)/u.exec(getComputedStyle(screen).getPropertyValue(property))?.[1];
    if (!source) throw new Error(`no ${property} on the logical screen`);
    const pixels = async (url: string) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("no 2d context");
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height);
    };
    const opaqueBox = (data: ImageData) => {
      let left = data.width;
      let top = data.height;
      let right = -1;
      let bottom = -1;
      for (let y = 0; y < data.height; y += 1) {
        for (let x = 0; x < data.width; x += 1) {
          if (data.data[(y * data.width + x) * 4 + 3] === 0) continue;
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
      }
      return { left, top, width: right - left + 1, height: bottom - top + 1 };
    };
    const [cursor, art] = await Promise.all([pixels(declared[1]), pixels(source)]);
    const cursorBox = opaqueBox(cursor);
    const artBox = opaqueBox(art);
    let matchesArt = cursorBox.width === artBox.width * deviceScale && cursorBox.height === artBox.height * deviceScale;
    for (let y = 0; matchesArt && y < cursorBox.height; y += 1) {
      for (let x = 0; matchesArt && x < cursorBox.width; x += 1) {
        const from = ((cursorBox.top + y) * cursor.width + cursorBox.left + x) * 4;
        const to = ((artBox.top + Math.floor(y / deviceScale)) * art.width + artBox.left + Math.floor(x / deviceScale)) * 4;
        for (let channel = 0; channel < 4; channel += 1) {
          if (cursor.data[from + channel] !== art.data[to + channel]) matchesArt = false;
        }
      }
    }
    const resolution = Number(declared[2]);
    const declaredHotspot = { x: Number(declared[3]), y: Number(declared[4]) };
    // 箭尖在内容最远一列／行时，热点是箭尖像素最远的那个设备像素，其余是像素左上角。
    const expected = (hot: number, start: number, size: number) =>
      (hot - start) * deviceScale + (hot - start === size - 1 ? deviceScale - 1 : 0);
    return {
      resolution,
      hotspot: declaredHotspot,
      bitmap: { width: cursor.width, height: cursor.height },
      matchesArt,
      hotspotInArt: {
        x: Math.round(declaredHotspot.x * resolution) - cursorBox.left,
        y: Math.round(declaredHotspot.y * resolution) - cursorBox.top,
      },
      expectedHotspotInArt: {
        x: expected(hotspot.x, artBox.left, artBox.width),
        y: expected(hotspot.y, artBox.top, artBox.height),
      },
    };
  }, { frame, hotspot, deviceScale });
}
