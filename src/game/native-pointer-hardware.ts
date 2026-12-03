/**
 * 按游戏倍率绘制系统游标。PNG 按画面实际占用的设备像素生成，`image-set()` 用宿主屏幕
 * 倍率声明分辨率，因为游标本身不随页面缩放。浏览器在视口边缘拒绝大图时，CSS 游标列表
 * 会继续尝试原尺寸图与系统光标，由宿主完成切换。
 */
import {
  DIAGONAL_EDGE_SCROLL_CURSOR_ART,
  DIAGONAL_EDGE_SCROLL_CURSORS,
  NATIVE_POINTER_SPRITES,
  type BattlePointerCursor,
  type DiagonalEdgeScrollCursor,
} from "./edge-scroll-cursors";
import { NATIVE_UI_CSS_ASSETS } from "./native-ui-assets";
import {
  loadStagedRenderImage,
  onStagedRenderAssetsChanged,
  stagedRenderAssetSource,
} from "./staged-render-asset-cache";

/** Chromium 与 WebKit 接受的自定义游标最大边长（DIP）。 */
const HARDWARE_CURSOR_MAX_SIZE = 128;

/**
 * `outerWidth − innerWidth` 在这个范围内就当作页面缩放为 100%：Windows 的窗口外框计入
 * `outerWidth`（约 16 px），而最小一档缩放（90%／110%）在任何实际窗口宽度下都差得更多。
 */
const UNZOOMED_WINDOW_WIDTH_SLACK = 24;

/** 一帧指针图里要画出来的部分：不透明像素的外接框，并且一定包含热点像素。 */
interface PointerArtBox {
  readonly width: number;
  readonly height: number;
  /** 热点相对外接框左上角，逻辑像素。 */
  readonly hotspot: Readonly<{ x: number; y: number }>;
}

interface HardwareCursorLayout {
  /** PNG 尺寸，设备像素。 */
  readonly bitmapWidth: number;
  readonly bitmapHeight: number;
  /** 外接框在 PNG 里的落点与大小，设备像素。 */
  readonly drawX: number;
  readonly drawY: number;
  readonly drawWidth: number;
  readonly drawHeight: number;
  /** 写进 CSS 的热点，以宿主逻辑像素计。Chromium 与 WebKit 都把热点存成整数。 */
  readonly hotspotX: number;
  readonly hotspotY: number;
}

/**
 * 按设备倍率（每游戏像素对应的设备像素数）与分辨率（每宿主逻辑像素对应的设备像素数）摆放 PNG。
 *
 * 热点必须是整数，所以在左上补透明设备像素，让热点像素落在宿主的整数逻辑像素上；整数
 * 倍率下 PNG 的每个逻辑像素仍是完整的方块。热点像素在外接框最远一列／行时（右箭头、下箭头
 * 与朝右下的斜箭头），取这个像素最远的设备像素作热点，否则游标比指针多伸出一个逻辑像素，
 * 箭尖贴着视口右缘或下缘时就会被 Chromium 拒绝；其他情况取像素左上角。
 */
export function hardwareCursorLayout(
  box: PointerArtBox,
  deviceScale: number,
  resolution: number,
): HardwareCursorLayout {
  const axis = (hot: number, size: number) => {
    const start = hot * deviceScale;
    const device = hot === size - 1 ? Math.max(start, Math.ceil((hot + 1) * deviceScale) - 1) : start;
    const hotspot = Math.max(0, Math.ceil(device / resolution - 1e-6));
    const pad = Math.max(0, Math.round(hotspot * resolution - device));
    const draw = size * deviceScale;
    return { hotspot, pad, draw, bitmap: Math.ceil(pad + draw - 1e-6) };
  };
  const x = axis(box.hotspot.x, box.width);
  const y = axis(box.hotspot.y, box.height);
  return {
    bitmapWidth: x.bitmap,
    bitmapHeight: y.bitmap,
    drawX: x.pad,
    drawY: y.pad,
    drawWidth: x.draw,
    drawHeight: y.draw,
    hotspotX: x.hotspot,
    hotspotY: y.hotspot,
  };
}

/** 页面缩放是否为 100%；读不到窗口外框（嵌入框架、无头外壳）时当作不确定。 */
export function pageLooksUnzoomed(outerWidth: number, innerWidth: number): boolean {
  return outerWidth > 0 && innerWidth > 0 && Math.abs(outerWidth - innerWidth) <= UNZOOMED_WINDOW_WIDTH_SLACK;
}

type ImageSetFunction = "image-set" | "-webkit-image-set";

let imageSetFunction: ImageSetFunction | null | undefined;

/** 这个引擎能用哪个名字写 `image-set()` 游标。 */
function supportedImageSetFunction(): ImageSetFunction | undefined {
  if (imageSetFunction === undefined) {
    const supports = (name: ImageSetFunction) =>
      typeof CSS !== "undefined" && CSS.supports("cursor", `${name}(url("data:,") 2x) 1 1, none`);
    imageSetFunction = supports("image-set") ? "image-set" : supports("-webkit-image-set") ? "-webkit-image-set" : null;
  }
  return imageSetFunction ?? undefined;
}

type OriginalPointerFrame = Exclude<BattlePointerCursor, DiagonalEdgeScrollCursor>;

/** 原版 `A/0001` 五帧在资源包里的来源，与精灵读的 CSS 变量同一份。 */
const ORIGINAL_FRAME_ASSETS: Readonly<Record<OriginalPointerFrame, string>> = {
  hand: NATIVE_UI_CSS_ASSETS["--native-cursor-hand-image"],
  up: NATIVE_UI_CSS_ASSETS["--native-cursor-up-image"],
  down: NATIVE_UI_CSS_ASSETS["--native-cursor-down-image"],
  left: NATIVE_UI_CSS_ASSETS["--native-cursor-left-image"],
  right: NATIVE_UI_CSS_ASSETS["--native-cursor-right-image"],
};

const ORIGINAL_POINTER_FRAMES: readonly OriginalPointerFrame[] = ["hand", "up", "down", "left", "right"];

const POINTER_FRAMES: readonly BattlePointerCursor[] = [...ORIGINAL_POINTER_FRAMES, ...DIAGONAL_EDGE_SCROLL_CURSORS];

interface CroppedPointerArt extends PointerArtBox {
  /** 裁好的 1 倍图。 */
  readonly canvas: HTMLCanvasElement;
}

/**
 * 四周全透明的行列裁掉后剩下的外接框，但一定包含热点像素。`hotspot` 用原图座标，与
 * `NATIVE_POINTER_SPRITES` 相同；回传的热点相对外接框左上角。
 */
export function opaquePointerArtBox(
  opaque: (x: number, y: number) => boolean,
  width: number,
  height: number,
  hotspot: Readonly<{ x: number; y: number }>,
): PointerArtBox & Readonly<{ left: number; top: number }> {
  let left = hotspot.x;
  let top = hotspot.y;
  let right = hotspot.x;
  let bottom = hotspot.y;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!opaque(x, y)) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  return {
    left,
    top,
    width: right - left + 1,
    height: bottom - top + 1,
    hotspot: { x: hotspot.x - left, y: hotspot.y - top },
  };
}

function cropPointerArt(
  source: CanvasImageSource,
  width: number,
  height: number,
  hotspot: Readonly<{ x: number; y: number }>,
): CroppedPointerArt | undefined {
  const full = document.createElement("canvas");
  full.width = width;
  full.height = height;
  const context = full.getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  context.drawImage(source, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  const box = opaquePointerArtBox((x, y) => data[(y * width + x) * 4 + 3] !== 0, width, height, hotspot);
  const canvas = document.createElement("canvas");
  canvas.width = box.width;
  canvas.height = box.height;
  canvas.getContext("2d")?.drawImage(full, -box.left, -box.top);
  return { canvas, width: box.width, height: box.height, hotspot: box.hotspot };
}

function diagonalArtCanvas(cursor: DiagonalEdgeScrollCursor): HTMLCanvasElement | undefined {
  const { rows } = DIAGONAL_EDGE_SCROLL_CURSOR_ART[cursor];
  const canvas = document.createElement("canvas");
  canvas.width = rows[0].length;
  canvas.height = rows.length;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.fillStyle = "#fff";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === "#") context.fillRect(x, y, 1, 1);
    }
  });
  return canvas;
}

async function loadOriginalFrame(url: string): Promise<HTMLImageElement> {
  const staged = loadStagedRenderImage(url);
  if (staged) return staged;
  const image = new Image();
  image.src = stagedRenderAssetSource(url);
  await image.decode();
  return image;
}

let artPromise: Promise<ReadonlyMap<BattlePointerCursor, CroppedPointerArt>> | undefined;
let art: ReadonlyMap<BattlePointerCursor, CroppedPointerArt> | undefined;
const artListeners = new Set<() => void>();

/**
 * 读一次九帧原图（原版五帧来自资源包，与精灵同一份；斜向箭头来自像素表），之后整个页面共用。
 * 资源包还没就绪时读取会失败，换包时再试。
 */
function requestPointerArt(): void {
  if (art || artPromise) return;
  const pending = (async () => {
    const frames = new Map<BattlePointerCursor, CroppedPointerArt>();
    const originals = await Promise.all(ORIGINAL_POINTER_FRAMES.map(async (frame) =>
      [frame, await loadOriginalFrame(ORIGINAL_FRAME_ASSETS[frame])] as const));
    for (const [frame, image] of originals) {
      const { width, height, hotspot } = NATIVE_POINTER_SPRITES[frame];
      const cropped = cropPointerArt(image, width, height, hotspot);
      if (!cropped) throw new Error(`could not crop the ${frame} pointer frame`);
      frames.set(frame, cropped);
    }
    for (const cursor of DIAGONAL_EDGE_SCROLL_CURSORS) {
      const canvas = diagonalArtCanvas(cursor);
      const { width, height, hotspot } = NATIVE_POINTER_SPRITES[cursor];
      const cropped = canvas && cropPointerArt(canvas, width, height, hotspot);
      if (!cropped) throw new Error(`could not crop the ${cursor} pointer frame`);
      frames.set(cursor, cropped);
    }
    return frames;
  })();
  artPromise = pending;
  pending.then((frames) => {
    art = frames;
    for (const listener of artListeners) listener();
  }, () => {
    // 没有图就继续用精灵；换包后再试一次。
    if (artPromise === pending) artPromise = undefined;
  });
}

let artRequested = false;

onStagedRenderAssetsChanged(() => {
  if (artRequested && !art && !artPromise) requestPointerArt();
});

/** 缩放后的游标图和热点；CSS 负责追加后备游标。 */
export type HardwareCursorSet = ReadonlyMap<BattlePointerCursor, string>;

/**
 * 最近用过的几种倍率。平滑／锐利模式拖动窗口时每一步都是新的小数倍率，只留最近几组，
 * 免得整个会话一直累积下去。
 */
const cursorSets = new Map<string, HardwareCursorSet>();
const CURSOR_SET_CACHE_LIMIT = 4;

/**
 * 当前倍率下的九帧系统游标；原图还没读好时回传 `undefined`，读好后经
 * `onHardwareCursorArtReady` 通知。
 * 同一倍率只画一次，换画面、换关都重用同一组字串。
 */
export function hardwareCursorSet(
  deviceScale: number,
  resolution: number,
  smooth: boolean,
): HardwareCursorSet | undefined {
  const imageSet = supportedImageSetFunction();
  if (!imageSet || !(deviceScale > 0) || !(resolution > 0)) return undefined;
  artRequested = true;
  if (!art) {
    requestPointerArt();
    return undefined;
  }
  const key = `${deviceScale}|${resolution}|${smooth ? "smooth" : "pixelated"}`;
  const cached = cursorSets.get(key);
  if (cached) return cached;
  const frames = new Map<BattlePointerCursor, string>();
  for (const frame of POINTER_FRAMES) {
    const source = art.get(frame);
    if (!source) return undefined;
    const layout = hardwareCursorLayout(source, deviceScale, resolution);
    if (Math.max(layout.bitmapWidth, layout.bitmapHeight) > HARDWARE_CURSOR_MAX_SIZE * resolution) continue;
    const canvas = document.createElement("canvas");
    canvas.width = layout.bitmapWidth;
    canvas.height = layout.bitmapHeight;
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    context.imageSmoothingEnabled = smooth;
    context.drawImage(source.canvas, layout.drawX, layout.drawY, layout.drawWidth, layout.drawHeight);
    const url = canvas.toDataURL("image/png");
    frames.set(frame, `${imageSet}(url("${url}") ${resolution}x) ${layout.hotspotX} ${layout.hotspotY}`);
  }
  if (cursorSets.size >= CURSOR_SET_CACHE_LIMIT) {
    const oldest = cursorSets.keys().next().value;
    if (oldest !== undefined) cursorSets.delete(oldest);
  }
  cursorSets.set(key, frames);
  return frames;
}

/** 原图读好时通知；回传取消订阅。 */
export function onHardwareCursorArtReady(listener: () => void): () => void {
  artListeners.add(listener);
  return () => artListeners.delete(listener);
}

/** `styles.css` 按帧读取的变量名。 */
export const hardwareCursorProperty = (frame: BattlePointerCursor): string =>
  `--native-pointer-hardware-${frame}`;
