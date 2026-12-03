/**
 * 实体鼠标交给宿主绘制，只有触控笔与录制模式需要画面内精灵。两条路径使用同一套
 * A/0001 手指、原版四向与复刻斜向箭头。战场和控件仍使用真实指针事件。
 *
 * `REMAKE-223`「美術風格　高清」改用复刻自绘的高清九态（`hd-pointer-art.ts`）：固定宿主尺寸，
 * 不跟游戏倍率缩放，大小由宿主选单的「游標大小」决定。宿主游标、录制与触控笔的精灵、键盘开
 * 选单的手形滑行都换成同一套图；命中判定照旧由真实指针决定，与美术风格无关。
 */
import { onPointerSizeChange, pointerSize } from "./display-settings";
import {
  DIAGONAL_EDGE_SCROLL_CURSORS,
  NATIVE_POINTER_SPRITES,
  applyDiagonalEdgeScrollCursors,
  type BattlePointerCursor,
} from "./edge-scroll-cursors";
import { hdPointerDataUrl, hdPointerImage } from "./hd-pointer-art";
import {
  hardwareCursorProperty,
  hardwareCursorSet,
  onHardwareCursorArtReady,
  pageLooksUnzoomed,
  type HardwareCursorSet,
} from "./native-pointer-hardware";
import { onPortraitStyleChange, portraitStyle } from "./portrait-style";
import type { PointerSize } from "./preferences";
import { LOGICAL_SCREEN_HEIGHT, LOGICAL_SCREEN_WIDTH } from "./scaling-constants";

export { NATIVE_POINTER_SPRITES, type NativePointerSprite } from "./edge-scroll-cursors";

const POINTER_FRAMES: readonly BattlePointerCursor[] = [
  "hand", "up", "down", "left", "right", ...DIAGONAL_EDGE_SCROLL_CURSORS,
];

/** `styles.css` 按帧读取的高清游标变量：含热点与结尾逗号的完整值，后面接系统游标关键字。 */
export const hdCursorProperty = (frame: BattlePointerCursor): string => `--native-pointer-hd-${frame}`;

const isBattlePointerCursor = (value: string | undefined): value is BattlePointerCursor =>
  value !== undefined && Object.hasOwn(NATIVE_POINTER_SPRITES, value);

export interface ClientRectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * 精灵左上角的逻辑座标；指针不在画面内时为 `undefined`。指针先落到整数逻辑像素，与
 * 原版整数鼠标座标一致，精灵的像素格也因此和游戏像素格对齐，非整数倍缩放时不会半格错开。
 */
export function nativePointerPlacement(
  client: Readonly<{ x: number; y: number }>,
  screen: ClientRectLike,
  cursor: BattlePointerCursor,
): { x: number; y: number } | undefined {
  if (screen.width <= 0 || screen.height <= 0) return undefined;
  const x = Math.floor((client.x - screen.left) * LOGICAL_SCREEN_WIDTH / screen.width);
  const y = Math.floor((client.y - screen.top) * LOGICAL_SCREEN_HEIGHT / screen.height);
  // 拖曳小地图时指针被画面捕获，拖出画面外仍会收到事件；外面交给宿主游标。
  if (x < 0 || y < 0 || x >= LOGICAL_SCREEN_WIDTH || y >= LOGICAL_SCREEN_HEIGHT) return undefined;
  const { hotspot } = NATIVE_POINTER_SPRITES[cursor];
  return { x: x - hotspot.x, y: y - hotspot.y };
}

/**
 * 高清精灵左上角与大小，逻辑座标。高清图是固定 DIP，`logicalPerDip` 把它换成逻辑画面里的长度；
 * 位置不取整到逻辑像素：高清图不对齐游戏像素格，取整只会让精灵比指针晚半格。
 */
export function hdPointerPlacement(
  client: Readonly<{ x: number; y: number }>,
  screen: ClientRectLike,
  cursor: BattlePointerCursor,
  size: PointerSize,
  logicalPerDip: number,
): { x: number; y: number; width: number; height: number } | undefined {
  if (screen.width <= 0 || screen.height <= 0) return undefined;
  const x = (client.x - screen.left) * LOGICAL_SCREEN_WIDTH / screen.width;
  const y = (client.y - screen.top) * LOGICAL_SCREEN_HEIGHT / screen.height;
  if (x < 0 || y < 0 || x >= LOGICAL_SCREEN_WIDTH || y >= LOGICAL_SCREEN_HEIGHT) return undefined;
  const image = hdPointerImage(cursor, size);
  return {
    x: x - image.hotspot.x * logicalPerDip,
    y: y - image.hotspot.y * logicalPerDip,
    width: image.width * logicalPerDip,
    height: image.height * logicalPerDip,
  };
}

/**
 * 换画面时指针多半没动，录制或触控笔的精灵沿用最后的位置。
 * 实体鼠标的位置直接由宿主管理。
 */
let lastSpritePointer: { x: number; y: number } | undefined;

export interface NativePointer {
  /** 重新生成缩放后的游标图，并在画面位移后重摆精灵。 */
  refresh(gameScale: number, desktopScaleFactor?: number): void;
  dispose(): void;
}

export function mountNativePointer(screen: HTMLElement, desktop: boolean): NativePointer {
  const document = screen.ownerDocument;
  const capture = import.meta.env.MODE !== "release" && document.documentElement.dataset.capture === "true";
  const sprite = document.createElement("span");
  sprite.className = "native-pointer";
  sprite.dataset.testid = "native-pointer";
  sprite.setAttribute("aria-hidden", "true");
  sprite.hidden = true;
  screen.append(sprite);
  applyDiagonalEdgeScrollCursors(screen);

  let cursor: BattlePointerCursor = "hand";
  let target: Element | null = null;
  let installedCursors: HardwareCursorSet | undefined;
  let installedHdSize: PointerSize | undefined;
  let gameScale = 1;
  let desktopScaleFactor: number | undefined;

  /** 高清风格时回传所选大小；原版风格回传 `undefined`。 */
  const hdSize = (): PointerSize | undefined => (portraitStyle() === "hd" ? pointerSize() : undefined);

  /**
   * 宿主屏幕倍率（每 DIP 的设备像素）。网页读不到，只在窗口几何符合 100% 页面缩放时用 DPR
   * 推定；桌面版直接读窗口的 scaleFactor。录制模式不交给宿主，也就不需要。
   */
  const hostResolution = (): number | undefined => {
    if (capture) return undefined;
    if (!desktop && window === window.top && !/\bFirefox\//u.test(navigator.userAgent)
      && pageLooksUnzoomed(window.outerWidth, window.innerWidth)) {
      return window.devicePixelRatio || 1;
    }
    return desktopScaleFactor;
  };

  /**
   * 一 DIP 在逻辑画面里多长。页面缩放读不到时当作 100%：只影响精灵与滑行手形的大小，
   * 宿主游标本身由浏览器按 DIP 画。
   */
  const logicalPerDip = (): number => {
    const resolution = hostResolution();
    const cssPerDip = resolution === undefined ? 1 : resolution / (window.devicePixelRatio || 1);
    return cssPerDip / (gameScale > 0 ? gameScale : 1);
  };

  const hideSprite = () => {
    if (!sprite.hidden) sprite.hidden = true;
    if (capture) delete screen.dataset.nativePointer;
    else if (screen.dataset.nativePointer !== "hardware") screen.dataset.nativePointer = "hardware";
  };

  const updateHardwareArt = () => {
    if (capture) return;
    const ratio = window.devicePixelRatio || 1;
    // 倍率不确定时让 CSS 用原尺寸游标。
    const resolution = hostResolution();
    const deviceScale = Math.round(gameScale * ratio * 1e4) / 1e4;
    const cursors = resolution === undefined ? undefined
      : hardwareCursorSet(deviceScale, resolution, document.documentElement.dataset.imageScaling === "smooth");
    if (installedCursors === cursors) return;
    for (const frame of installedCursors?.keys() ?? []) {
      if (!cursors?.has(frame)) screen.style.removeProperty(hardwareCursorProperty(frame));
    }
    for (const [frame, image] of cursors ?? []) {
      screen.style.setProperty(hardwareCursorProperty(frame), `${image},`);
    }
    installedCursors = cursors;
  };

  /**
   * 高清九态写进 CSS 变量：宿主游标读含热点的完整值；键盘开选单的滑行手形读手指的图、
   * 逻辑大小与热点（逻辑大小随游戏倍率变，所以每次 `refresh` 都重写）。
   */
  const updateHdArt = () => {
    const size = hdSize();
    if (size !== installedHdSize) {
      for (const frame of POINTER_FRAMES) {
        if (size === undefined) {
          screen.style.removeProperty(hdCursorProperty(frame));
          continue;
        }
        const image = hdPointerImage(frame, size);
        screen.style.setProperty(
          hdCursorProperty(frame),
          `url("${hdPointerDataUrl(image)}") ${image.hotspot.x} ${image.hotspot.y},`,
        );
      }
      if (size === undefined) {
        screen.style.removeProperty("--native-pointer-hd-hand-image");
        delete screen.dataset.pointerArt;
      } else {
        screen.style.setProperty("--native-pointer-hd-hand-image", `url("${hdPointerDataUrl(hdPointerImage("hand", size))}")`);
        screen.dataset.pointerArt = "hd";
      }
      installedHdSize = size;
    }
    if (size === undefined) {
      for (const name of ["width", "height", "hotspot-x", "hotspot-y"]) {
        screen.style.removeProperty(`--native-pointer-hd-hand-${name}`);
      }
      return;
    }
    const hand = hdPointerImage("hand", size);
    const perDip = logicalPerDip();
    const logical = (dip: number) => `${Math.round(dip * perDip * 1000) / 1000}px`;
    screen.style.setProperty("--native-pointer-hd-hand-width", logical(hand.width));
    screen.style.setProperty("--native-pointer-hd-hand-height", logical(hand.height));
    screen.style.setProperty("--native-pointer-hd-hand-hotspot-x", logical(hand.hotspot.x));
    screen.style.setProperty("--native-pointer-hd-hand-hotspot-y", logical(hand.hotspot.y));
  };

  /** 只有战场画布会报告边缘箭头，其他元素一律是手指。 */
  const cursorForTarget = (): BattlePointerCursor => {
    const reported = target instanceof HTMLElement ? target.dataset.nativePointerCursor : undefined;
    return isBattlePointerCursor(reported) ? reported : "hand";
  };

  /** 原版精灵的大小来自 `A/0001` 帧表。 */
  const spritePlacement = (origin: { x: number; y: number } | undefined) => origin && {
    ...origin,
    width: NATIVE_POINTER_SPRITES[cursor].width,
    height: NATIVE_POINTER_SPRITES[cursor].height,
  };

  const renderSprite = () => {
    const size = hdSize();
    const rect = screen.getBoundingClientRect();
    const placement = !lastSpritePointer ? undefined
      : size === undefined ? spritePlacement(nativePointerPlacement(lastSpritePointer, rect, cursor))
        : hdPointerPlacement(lastSpritePointer, rect, cursor, size, logicalPerDip());
    if (!placement) {
      hideSprite();
      return;
    }
    // 结尾统计、剧情等画面会整片重写逻辑画面的子节点。
    if (sprite.parentElement !== screen) screen.append(sprite);
    const { width, height } = placement;
    sprite.dataset.frame = cursor;
    sprite.style.width = `${width}px`;
    sprite.style.height = `${height}px`;
    sprite.style.transform = `translate(${placement.x}px, ${placement.y}px)`;
    // 内联变量盖过按帧写的原版图。
    if (size === undefined) sprite.style.removeProperty("--native-pointer-image");
    else sprite.style.setProperty("--native-pointer-image", `url("${hdPointerDataUrl(hdPointerImage(cursor, size))}")`);
    sprite.hidden = false;
    if (screen.dataset.nativePointer !== "sprite") screen.dataset.nativePointer = "sprite";
  };

  const track = (event: PointerEvent) => {
    if (event.pointerType === "pen" || (capture && event.pointerType === "mouse")) {
      lastSpritePointer = { x: event.clientX, y: event.clientY };
      target = event.target instanceof Element ? event.target : null;
      cursor = cursorForTarget();
      renderSprite();
    } else if (lastSpritePointer) {
      lastSpritePointer = undefined;
      target = null;
      hideSprite();
    }
  };

  const leave = (event: PointerEvent) => {
    if (event.target !== screen || !lastSpritePointer) return;
    lastSpritePointer = undefined;
    target = null;
    hideSprite();
  };

  // 捕获阶段监听：子元素停止冒泡（选单、小地图拖曳）也挡不住精灵的位置更新。
  const listenerOptions = { capture: true, passive: true } as const;
  screen.addEventListener("pointermove", track, listenerOptions);
  screen.addEventListener("pointerdown", track, listenerOptions);
  screen.addEventListener("pointerup", track, listenerOptions);
  screen.addEventListener("pointerleave", leave, { passive: true });

  // Phaser 在原生 pointermove 之后更新方向；宿主经 CSS 换图，精灵由这里换图。
  const cursorObserver = new MutationObserver(() => {
    if (sprite.hidden) return;
    const next = cursorForTarget();
    if (next === cursor) return;
    cursor = next;
    renderSprite();
  });
  cursorObserver.observe(screen, {
    subtree: true,
    attributes: true,
    attributeFilter: ["data-native-pointer-cursor"],
  });
  const childObserver = new MutationObserver(() => {
    if (!sprite.hidden && sprite.parentElement !== screen) screen.append(sprite);
  });
  childObserver.observe(screen, { childList: true });
  const unsubscribeArt = capture ? undefined : onHardwareCursorArtReady(updateHardwareArt);
  const restyle = () => {
    updateHdArt();
    if (lastSpritePointer) renderSprite();
  };
  const unsubscribeStyle = onPortraitStyleChange(restyle);
  const unsubscribeSize = onPointerSizeChange(restyle);

  updateHdArt();
  renderSprite();

  return {
    refresh(scale, scaleFactor) {
      gameScale = scale;
      desktopScaleFactor = scaleFactor;
      updateHardwareArt();
      updateHdArt();
      if (lastSpritePointer) renderSprite();
    },
    dispose() {
      screen.removeEventListener("pointermove", track, listenerOptions);
      screen.removeEventListener("pointerdown", track, listenerOptions);
      screen.removeEventListener("pointerup", track, listenerOptions);
      screen.removeEventListener("pointerleave", leave);
      cursorObserver.disconnect();
      childObserver.disconnect();
      unsubscribeArt?.();
      unsubscribeStyle();
      unsubscribeSize();
      sprite.remove();
      delete screen.dataset.nativePointer;
      delete screen.dataset.pointerArt;
      for (const frame of installedCursors?.keys() ?? []) {
        screen.style.removeProperty(hardwareCursorProperty(frame));
      }
      for (const frame of POINTER_FRAMES) screen.style.removeProperty(hdCursorProperty(frame));
      for (const name of ["image", "width", "height", "hotspot-x", "hotspot-y"]) {
        screen.style.removeProperty(`--native-pointer-hd-hand-${name}`);
      }
    },
  };
}
