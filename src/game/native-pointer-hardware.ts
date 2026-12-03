/**
 * 系统游标接手：画面内指针能交给宿主时，改由系统游标按游戏倍率显示同一帧。
 *
 * 画面内精灵（`native-pointer.ts`）是 DOM：指针事件对齐到画面更新才派发，改动还要经过样式、
 * 绘制、合成与呈现，屏幕上比系统游标晚两三帧，主线程忙时还会再停顿，玩家感觉“不跟手”。
 * 系统游标由操作系统直接画，没有这段延迟。这里把精灵用的同一帧按当前设备倍率画成 PNG
 * （锐利／整数模式最近邻，平滑模式双线性插值），用 `image-set()` 声明它的分辨率，系统游标
 * 因此和游戏像素同倍率；四周的透明边先裁掉，朝外的箭尖才能一路贴到视口边缘。
 *
 * 宿主游标有几条限制，任何一条不满足就照旧由精灵显示：
 * - Chromium 只接受完全落在可视视口内、边长不超过 128 DIP 的自定义游标
 *   （`third_party/blink/renderer/core/input/event_handler.cc` 的 `SelectCursor`），否则退回
 *   声明里的后备关键字；视口边缘附近因此改用精灵，后备写 `none`，越界那一下不会闪出系统箭头；
 * - Chromium 在派发 `pointermove` 之前就按旧样式选好了游标，这里改模式要到下一次指针事件才
 *   生效，所以离边缘还有 `HARDWARE_CURSOR_EDGE_MARGIN` 时就先交给精灵；
 * - 游标不随页面缩放放大：只有页面缩放为 100% 时 `devicePixelRatio` 才是屏幕倍率，PNG 才能
 *   和游戏像素同倍率。页面缩放读不到，只能用 `outerWidth` 与 `innerWidth` 是否相等来判断；
 * - Gecko 的 `outerWidth` 也按页面缩放换算，判断不出缩放，游标与缩放的关系也未核实；
 * - 录制模式要把指针录进画面，只能用精灵。
 *
 * 系统游标只负责表现，命中判定照旧由真实指针事件决定；它跟随设备像素移动，不像精灵那样
 * 先取整到逻辑像素。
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
export const HARDWARE_CURSOR_MAX_SIZE = 128;

/**
 * 预留的指针位移（CSS px）。模式切换晚一次事件才生效，这段余量让指针在那一次事件里
 * 不至于先越过 Chromium 的视口边界。
 */
export const HARDWARE_CURSOR_EDGE_MARGIN = 8;

/**
 * `outerWidth − innerWidth` 在这个范围内就当作页面缩放为 100%：Windows 的窗口外框计入
 * `outerWidth`（约 16 px），而最小一档缩放（90%／110%）在任何实际窗口宽度下都差得更多。
 */
export const UNZOOMED_WINDOW_WIDTH_SLACK = 24;

/** 一帧指针图里要画出来的部分：不透明像素的外接框，并且一定包含热点像素。 */
export interface PointerArtBox {
  readonly width: number;
  readonly height: number;
  /** 热点相对外接框左上角，逻辑像素。 */
  readonly hotspot: Readonly<{ x: number; y: number }>;
}

export interface HardwareCursorLayout {
  /** PNG 尺寸，设备像素。 */
  readonly bitmapWidth: number;
  readonly bitmapHeight: number;
  /** 外接框在 PNG 里的落点与大小，设备像素。 */
  readonly drawX: number;
  readonly drawY: number;
  readonly drawWidth: number;
  readonly drawHeight: number;
  /** 写进 CSS 的热点，CSS px。Chromium 与 WebKit 都把热点存成整数。 */
  readonly hotspotX: number;
  readonly hotspotY: number;
  /** 游标在页面上占的大小，CSS px。 */
  readonly width: number;
  readonly height: number;
}

/**
 * 按设备倍率（每逻辑像素几个设备像素）与分辨率（每 CSS px 几个设备像素）摆放 PNG。
 *
 * 热点必须是整数 CSS px，所以在左上补透明设备像素，让热点像素落在整数 CSS px 上；整数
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
    width: x.bitmap / resolution,
    height: y.bitmap / resolution,
  };
}

/**
 * Chromium 会不会接受这个位置上的游标，并且指针再朝任何方向移动 `HARDWARE_CURSOR_EDGE_MARGIN`
 * 仍然接受。指针不会越出视口，所以朝外的余量在视口边缘截止：热点就在箭尖的箭头因此能
 * 一直用到最边上一个像素。
 */
export function hardwareCursorFits(
  client: Readonly<{ x: number; y: number }>,
  viewport: Readonly<{ width: number; height: number }>,
  layout: HardwareCursorLayout,
  resolution: number,
): boolean {
  if (layout.width > HARDWARE_CURSOR_MAX_SIZE || layout.height > HARDWARE_CURSOR_MAX_SIZE) return false;
  const lastPixel = 1 / resolution;
  const reach = (position: number, extent: number) => ({
    low: Math.max(0, position - HARDWARE_CURSOR_EDGE_MARGIN),
    high: Math.min(extent - lastPixel, position + HARDWARE_CURSOR_EDGE_MARGIN),
  });
  const x = reach(client.x, viewport.width);
  const y = reach(client.y, viewport.height);
  return x.low - layout.hotspotX >= 0
    && y.low - layout.hotspotY >= 0
    && x.high - layout.hotspotX + layout.width <= viewport.width
    && y.high - layout.hotspotY + layout.height <= viewport.height;
}

/** 页面缩放是否为 100%；读不到窗口外框（嵌入框架、无头外壳）时当作不确定。 */
export function pageLooksUnzoomed(outerWidth: number, innerWidth: number): boolean {
  return outerWidth > 0 && innerWidth > 0 && Math.abs(outerWidth - innerWidth) <= UNZOOMED_WINDOW_WIDTH_SLACK;
}

type ImageSetFunction = "image-set" | "-webkit-image-set";

let imageSetFunction: ImageSetFunction | null | undefined;

/** 这个引擎能不能用、该用哪个名字写 `image-set()` 游标；Gecko 一律不用。 */
function supportedImageSetFunction(): ImageSetFunction | undefined {
  if (imageSetFunction === undefined) {
    const gecko = /\bFirefox\//u.test(navigator.userAgent);
    const supports = (name: ImageSetFunction) =>
      typeof CSS !== "undefined" && CSS.supports("cursor", `${name}(url("data:,") 2x) 1 1, none`);
    imageSetFunction = gecko ? null : supports("image-set") ? "image-set" : supports("-webkit-image-set") ? "-webkit-image-set" : null;
  }
  return imageSetFunction ?? undefined;
}

const captureMode = (): boolean =>
  import.meta.env.MODE !== "release" && document.documentElement.dataset.capture === "true";

/** 这次页面能不能用系统游标；不能时整页都用精灵。 */
export function hardwareCursorAvailable(): boolean {
  return !captureMode()
    && supportedImageSetFunction() !== undefined
    && pageLooksUnzoomed(window.outerWidth, window.innerWidth);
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

export interface HardwareCursorFrame {
  readonly layout: HardwareCursorLayout;
  /** 完整的 `cursor` 声明，含热点与后备关键字。 */
  readonly cursor: string;
}

export type HardwareCursorSet = ReadonlyMap<BattlePointerCursor, HardwareCursorFrame>;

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
  const frames = new Map<BattlePointerCursor, HardwareCursorFrame>();
  for (const frame of POINTER_FRAMES) {
    const source = art.get(frame);
    if (!source) return undefined;
    const layout = hardwareCursorLayout(source, deviceScale, resolution);
    const canvas = document.createElement("canvas");
    canvas.width = layout.bitmapWidth;
    canvas.height = layout.bitmapHeight;
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    context.imageSmoothingEnabled = smooth;
    context.drawImage(source.canvas, layout.drawX, layout.drawY, layout.drawWidth, layout.drawHeight);
    const url = canvas.toDataURL("image/png");
    frames.set(frame, {
      layout,
      cursor: `${imageSet}(url("${url}") ${resolution}x) ${layout.hotspotX} ${layout.hotspotY}, none`,
    });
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
