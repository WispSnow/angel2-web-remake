/**
 * 画面内指针：把原版 `A/0001` 鼠标图画进 640×350 逻辑画面，随游戏画面一起缩放。
 *
 * 原版的鼠标本来就是软件光标：模块 29 每次更新都经 `0000:F859` 把 `A/0001` 的一帧画进
 * 画面（`reverse/notes/input-and-battle-ui.md`），所以它永远和游戏像素同一个倍率。宿主
 * CSS 游标只按图片固有尺寸显示，逻辑画面的 `transform` 放大不会带上它；浏览器还把自定义
 * 游标限制在 128 px 以内，伸出视口的游标会被换成后备游标。这里改在画面内画一个精灵并藏起
 * 宿主游标：精灵跟着逻辑画面一起变换，任何缩放来源下都与游戏像素同倍率，也跟随「畫面縮放」
 * 的锐利／平滑设置。
 *
 * 精灵比系统游标晚两三帧上屏。能交给宿主的地方（鼠标、页面没有缩放、游标完全落在视口内），
 * 改由 `native-pointer-hardware.ts` 按游戏倍率画好的系统游标显示同一帧，画面标
 * `data-native-pointer="hardware"`；其余地方仍是精灵，标 `"sprite"`。
 *
 * 两者都只负责表现，命中判定仍由真实指针事件决定。触控不显示指针；指针离开画面、或在新
 * 画面里还没有已知位置时，交回 `styles.css` 里原有的宿主游标规则。
 */
import {
  NATIVE_POINTER_SPRITES,
  applyDiagonalEdgeScrollCursors,
  type BattlePointerCursor,
} from "./edge-scroll-cursors";
import {
  hardwareCursorAvailable,
  hardwareCursorFits,
  hardwareCursorProperty,
  hardwareCursorSet,
  onHardwareCursorArtReady,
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

interface LastPointer {
  clientX: number;
  clientY: number;
  pointerType: string;
  /** 最后一次指针事件是否落在某个逻辑画面内。 */
  inside: boolean;
}

/**
 * 换画面时（战斗 → 部署、剧情 → 战场……）指针多半没动，新画面收不到任何指针事件；
 * 记住最后一次位置，新画面一挂上就能在原处接着画，不会先闪回宿主小游标。
 */
let lastPointer: LastPointer | undefined;

export interface NativePointer {
  /** 画面缩放或位移后按最后已知位置重新摆放。 */
  refresh(): void;
  dispose(): void;
}

export function mountNativePointer(screen: HTMLElement): NativePointer {
  const sprite = screen.ownerDocument.createElement("span");
  sprite.className = "native-pointer";
  sprite.dataset.testid = "native-pointer";
  sprite.setAttribute("aria-hidden", "true");
  sprite.hidden = true;
  screen.append(sprite);
  applyDiagonalEdgeScrollCursors(screen);

  let cursor: BattlePointerCursor = "hand";
  let target: Element | null = null;
  let installedCursors: HardwareCursorSet | undefined;
  /** 系统游标换回精灵时，等精灵上屏再藏系统游标的那次 `requestAnimationFrame`。 */
  let handover = 0;

  const cancelHandover = () => {
    if (handover !== 0) cancelAnimationFrame(handover);
    handover = 0;
  };

  const hide = () => {
    cancelHandover();
    sprite.hidden = true;
    delete screen.dataset.nativePointer;
  };

  /** 当前倍率的系统游标，写进 `styles.css` 读取的变量；这次不能用时回传 `undefined`。 */
  const hardwareCursors = (screenBox: DOMRect, resolution: number): HardwareCursorSet | undefined => {
    if (!hardwareCursorAvailable()) return undefined;
    // 整数模式下是整数；其余模式只保留到万分之一，免得浮点尾数让同一倍率反复重画。
    const deviceScale = Math.round(screenBox.width / LOGICAL_SCREEN_WIDTH * resolution * 1e4) / 1e4;
    const smooth = document.documentElement.dataset.imageScaling === "smooth";
    const cursors = hardwareCursorSet(deviceScale, resolution, smooth);
    if (cursors && cursors !== installedCursors) {
      for (const [frame, { cursor: declaration }] of cursors) {
        screen.style.setProperty(hardwareCursorProperty(frame), declaration);
      }
      installedCursors = cursors;
    }
    return cursors;
  };

  const showSprite = (placement: Readonly<{ x: number; y: number }>) => {
    // 结尾统计、剧情等画面会整片重写逻辑画面的子节点，精灵要跟着回到画面里。
    if (sprite.parentElement !== screen) screen.append(sprite);
    const { width, height } = NATIVE_POINTER_SPRITES[cursor];
    sprite.dataset.frame = cursor;
    sprite.style.width = `${width}px`;
    sprite.style.height = `${height}px`;
    sprite.style.transform = `translate(${placement.x}px, ${placement.y}px)`;
    sprite.hidden = false;
    const mode = screen.dataset.nativePointer;
    if (mode === "sprite") return;
    if (mode !== "hardware") {
      screen.dataset.nativePointer = "sprite";
      return;
    }
    // 从系统游标换回精灵：精灵要过两三帧才上屏，先留着系统游标，等精灵画出来再藏，
    // 交接时不会有一下什么都看不到。
    if (handover !== 0) return;
    handover = requestAnimationFrame(() => {
      handover = requestAnimationFrame(() => {
        handover = 0;
        if (!sprite.hidden) screen.dataset.nativePointer = "sprite";
      });
    });
  };

  const render = () => {
    const pointer = lastPointer;
    const screenBox = screen.getBoundingClientRect();
    // 触控没有悬停位置，也就没有游标可画。
    const placement = pointer?.inside && pointer.pointerType !== "touch"
      ? nativePointerPlacement({ x: pointer.clientX, y: pointer.clientY }, screenBox, cursor)
      : undefined;
    if (!pointer || !placement) {
      hide();
      return;
    }
    const resolution = window.devicePixelRatio || 1;
    const cursors = pointer.pointerType === "mouse" ? hardwareCursors(screenBox, resolution) : undefined;
    const layout = cursors?.get(cursor)?.layout;
    const root = screen.ownerDocument.documentElement;
    if (layout && hardwareCursorFits(
      { x: pointer.clientX, y: pointer.clientY },
      { width: root.clientWidth, height: root.clientHeight },
      layout,
      resolution,
    )) {
      // 指针移动时每次都走到这里；值没变就不写，免得每次移动都给观察者排一笔变动记录。
      cancelHandover();
      if (!sprite.hidden) sprite.hidden = true;
      if (screen.dataset.nativePointer !== "hardware") screen.dataset.nativePointer = "hardware";
      return;
    }
    showSprite(placement);
  };

  /** 只有战场画布会报告边缘箭头，其他元素一律是手指。 */
  const cursorForTarget = (): BattlePointerCursor => {
    const reported = target instanceof HTMLElement ? target.dataset.nativePointerCursor : undefined;
    return isBattlePointerCursor(reported) ? reported : "hand";
  };

  const track = (event: PointerEvent) => {
    lastPointer = {
      clientX: event.clientX,
      clientY: event.clientY,
      pointerType: event.pointerType,
      inside: true,
    };
    target = event.target instanceof Element ? event.target : null;
    cursor = cursorForTarget();
    render();
  };

  const leave = (event: PointerEvent) => {
    // `pointerleave` 不冒泡，但子元素的离开事件仍会经过画面的捕获阶段。
    if (event.target !== screen) return;
    lastPointer = {
      clientX: event.clientX,
      clientY: event.clientY,
      pointerType: event.pointerType,
      inside: false,
    };
    target = null;
    hide();
  };

  // 捕获阶段监听：子元素停止冒泡（选单、小地图拖曳）也挡不住指针位置的更新。
  const listenerOptions = { capture: true, passive: true } as const;
  screen.addEventListener("pointermove", track, listenerOptions);
  screen.addEventListener("pointerdown", track, listenerOptions);
  screen.addEventListener("pointerup", track, listenerOptions);
  screen.addEventListener("pointerleave", leave, { passive: true });

  // Phaser 用画布的 `mousemove`／`mousedown` 更新边缘方向，它们比 `pointermove` 晚派发；
  // 画布改写 `data-native-pointer-cursor` 之后才换帧，同一帧内就能画上正确的箭头。
  const cursorObserver = new MutationObserver(() => {
    const next = cursorForTarget();
    if (next === cursor) return;
    cursor = next;
    render();
  });
  cursorObserver.observe(screen, {
    subtree: true,
    attributes: true,
    attributeFilter: ["data-native-pointer-cursor"],
  });
  // 整片重写子节点时精灵会被带走，只看直接子节点，不必跟着每次选单重建。
  const childObserver = new MutationObserver(() => {
    if (!sprite.hidden && sprite.parentElement !== screen) screen.append(sprite);
  });
  childObserver.observe(screen, { childList: true });
  // 系统游标的原图第一次读好时，指针多半停着没动；就地换成系统游标，不必等下一次移动。
  const unsubscribeArt = onHardwareCursorArtReady(render);

  render();

  return {
    refresh: render,
    dispose() {
      screen.removeEventListener("pointermove", track, listenerOptions);
      screen.removeEventListener("pointerdown", track, listenerOptions);
      screen.removeEventListener("pointerup", track, listenerOptions);
      screen.removeEventListener("pointerleave", leave);
      cursorObserver.disconnect();
      childObserver.disconnect();
      unsubscribeArt();
      cancelHandover();
      sprite.remove();
      delete screen.dataset.nativePointer;
      for (const frame of installedCursors?.keys() ?? []) {
        screen.style.removeProperty(hardwareCursorProperty(frame));
      }
    },
  };
}
