/**
 * 实体鼠标交给宿主绘制，只有触控笔与录制模式需要画面内精灵。两条路径使用同一套
 * A/0001 手指、原版四向与复刻斜向箭头。战场和控件仍使用真实指针事件。
 */
import {
  NATIVE_POINTER_SPRITES,
  applyDiagonalEdgeScrollCursors,
  type BattlePointerCursor,
} from "./edge-scroll-cursors";
import {
  hardwareCursorProperty,
  hardwareCursorSet,
  onHardwareCursorArtReady,
  pageLooksUnzoomed,
  type HardwareCursorSet,
} from "./native-pointer-hardware";
import { LOGICAL_SCREEN_HEIGHT, LOGICAL_SCREEN_WIDTH } from "./scaling-constants";

export { NATIVE_POINTER_SPRITES, type NativePointerSprite } from "./edge-scroll-cursors";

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
  let gameScale = 1;
  let desktopScaleFactor: number | undefined;

  const hideSprite = () => {
    if (!sprite.hidden) sprite.hidden = true;
    if (capture) delete screen.dataset.nativePointer;
    else if (screen.dataset.nativePointer !== "hardware") screen.dataset.nativePointer = "hardware";
  };

  const updateHardwareArt = () => {
    if (capture) return;
    const ratio = window.devicePixelRatio || 1;
    // 网页读不到宿主自己的屏幕倍率。只在窗口几何符合 100% 时用 DPR 推定，
    // 其余情况让 CSS 用原尺寸游标。桌面版可以直接读取窗口的 scaleFactor。
    let resolution = desktopScaleFactor;
    if (!desktop && window === window.top && !/\bFirefox\//u.test(navigator.userAgent)
      && pageLooksUnzoomed(window.outerWidth, window.innerWidth)) {
      resolution = ratio;
    }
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

  /** 只有战场画布会报告边缘箭头，其他元素一律是手指。 */
  const cursorForTarget = (): BattlePointerCursor => {
    const reported = target instanceof HTMLElement ? target.dataset.nativePointerCursor : undefined;
    return isBattlePointerCursor(reported) ? reported : "hand";
  };

  const renderSprite = () => {
    const placement = lastSpritePointer
      && nativePointerPlacement(lastSpritePointer, screen.getBoundingClientRect(), cursor);
    if (!placement) {
      hideSprite();
      return;
    }
    // 结尾统计、剧情等画面会整片重写逻辑画面的子节点。
    if (sprite.parentElement !== screen) screen.append(sprite);
    const { width, height } = NATIVE_POINTER_SPRITES[cursor];
    sprite.dataset.frame = cursor;
    sprite.style.width = `${width}px`;
    sprite.style.height = `${height}px`;
    sprite.style.transform = `translate(${placement.x}px, ${placement.y}px)`;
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

  renderSprite();

  return {
    refresh(scale, scaleFactor) {
      gameScale = scale;
      desktopScaleFactor = scaleFactor;
      updateHardwareArt();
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
      sprite.remove();
      delete screen.dataset.nativePointer;
      for (const frame of installedCursors?.keys() ?? []) {
        screen.style.removeProperty(hardwareCursorProperty(frame));
      }
    },
  };
}
