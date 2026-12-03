/**
 * `REMAKE-223` 高清美術風格的指標：向量圖，九態與原版一一對應（手指、原版四向箭頭、復刻四枚
 * 斜向箭頭）。每一態都照對應的點陣圖描，高清版只是解析度更高，不另外設計造型或配色：
 *
 * - 手指照原版 `A/0001` frame 0：同一個 24×24 像素座標，沿原版輪廓描成平滑曲線——細長的食指
 *   斜指左上、手背的橢圓、左側收在陰影裡的拇指、手腕斜切——只用原版那五色，按原版的明暗分區
 *   上色（左下暗、右上亮、手背中央的白色網點高光），分區邊緣改成柔和過渡。
 * - 箭頭照原版 frame 1–4 與復刻四角的像素箭頭（`edge-scroll-cursors.ts`），和原版一樣是純白
 *   剪影、沒有描邊，在亮雲、雪地上不容易看清這一點也和原版相同。
 *
 * 九態都在原版像素座標上描、用同一個比例尺，彼此的大小比例和原版一樣；只另加一層淡投影。
 *
 * 和原版指標不同，高清指標不跟遊戲倍率縮放，而是固定的宿主尺寸（DIP），由玩家在宿主選單選大小。
 * 圖是 SVG：Chromium 與 WebKit 都按螢幕倍率直接點陣化 SVG 游標，頁面縮放也不影響它的大小，
 * 所以這裡不需要推定螢幕倍率，也不必先畫成 PNG。
 *
 * 熱點是整數 DIP。瀏覽器只顯示完全落在可視視口內的自訂游標，所以朝外的尖端一律貼著點陣圖
 * 的邊：上、左尖端的熱點在第 0 列／行，右、下尖端的熱點在最後一列／行，投影在尖端那一側
 * 被裁掉。指標壓在視窗邊緣捲動地圖時，箭頭因此不會被換成系統游標。
 *
 * 這個模組只描述圖，不碰 DOM；`native-pointer.ts` 把結果寫進 CSS 變數。它只改表現：
 * 命中判定照舊由真實指標事件決定，與美術風格無關。
 */
import type { BattlePointerCursor } from "./edge-scroll-cursors";
import type { PointerSize } from "./preferences";

type Point = readonly [number, number];

/**
 * 熱點在這一軸落在哪裡：外形的起點（上／左尖端，熱點在第 0 列／行）、終點（右／下尖端，熱點在
 * 最後一列／行），或設計座標原點（箭頭的另一軸；手指的指尖，指尖是圓的，貼邊裁切會切掉指尖兩側）。
 */
type TipMode = "start" | "end" | "origin";

/** 宿主選單三檔大小：手指可見最長邊（不含投影）的 DIP。箭頭用同一個比例尺，所以比手指小。 */
export const HD_POINTER_SIZE_DIP: Readonly<Record<PointerSize, number>> = {
  small: 24,
  medium: 32,
  large: 48,
};

/** 投影按 DIP 定，換大小時不會糊成一團或淡到看不見。原版沒有投影，這裡只取淡淡一層。 */
const SHADOW_OFFSET_DIP: Point = [1.1, 1.6];
const SHADOW_BLUR_DIP = 0.7;
const SHADOW_OPACITY = 0.34;

const format = ([x, y]: Point): string => `${round(x)} ${round(y)}`;
const round = (value: number): string => `${Math.round(value * 1000) / 1000}`;

interface Range {
  readonly min: number;
  readonly max: number;
}

interface AxisLayout {
  /** 點陣圖這一軸的 DIP 長度。 */
  readonly size: number;
  /** 熱點，整數 DIP。 */
  readonly hotspot: number;
  /** viewBox 在這一軸的起點，設計單位。 */
  readonly viewStart: number;
}

/**
 * 一軸的擺法。`min`／`max` 是外形在這一軸的範圍；`shadowMin`／`shadowMax` 含投影。
 * 尖端那一側只到外形為止（投影被裁掉），另一側留給投影。
 */
export function hdPointerAxisLayout(
  mode: TipMode,
  min: number,
  max: number,
  shadowMin: number,
  shadowMax: number,
  scale: number,
): AxisLayout {
  const low = Math.min(min, shadowMin);
  const high = Math.max(max, shadowMax);
  if (mode === "start") {
    const size = Math.ceil((high - min) * scale - 1e-6);
    return { size, hotspot: 0, viewStart: min };
  }
  if (mode === "end") {
    const size = Math.ceil((max - low) * scale - 1e-6);
    return { size, hotspot: size - 1, viewStart: max - size / scale };
  }
  const hotspot = Math.ceil(-low * scale - 1e-6);
  const size = hotspot + Math.ceil(high * scale - 1e-6);
  return { size, hotspot, viewStart: -hotspot / scale };
}

export interface HdPointerImage {
  /** 完整的 SVG 文件。 */
  readonly svg: string;
  /** 點陣圖大小，DIP。 */
  readonly width: number;
  readonly height: number;
  /** 熱點，整數 DIP。 */
  readonly hotspot: Readonly<{ x: number; y: number }>;
}

/** 外形在兩軸的範圍加上投影後，按熱點規則擺進整數 DIP 的點陣圖。 */
function layoutImage(
  extent: { x: Range; y: Range },
  tipX: TipMode,
  tipY: TipMode,
  scale: number,
): { x: AxisLayout; y: AxisLayout; shadowOffset: Point; blur: number } {
  const shadowOffset: Point = [SHADOW_OFFSET_DIP[0] / scale, SHADOW_OFFSET_DIP[1] / scale];
  const blur = SHADOW_BLUR_DIP / scale;
  // 高斯模糊在 2σ 外幾乎看不到，投影範圍取到那裡。
  const axis = (mode: TipMode, index: 0 | 1, range: Range) => hdPointerAxisLayout(
    mode,
    range.min,
    range.max,
    range.min + shadowOffset[index] - 2 * blur,
    range.max + shadowOffset[index] + 2 * blur,
    scale,
  );
  return { x: axis(tipX, 0, extent.x), y: axis(tipY, 1, extent.y), shadowOffset, blur };
}

function svgDocument(
  layout: { x: AxisLayout; y: AxisLayout },
  scale: number,
  content: readonly string[],
): HdPointerImage {
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.x.size}" height="${layout.y.size}"`,
    ` viewBox="${round(layout.x.viewStart)} ${round(layout.y.viewStart)} ${round(layout.x.size / scale)}`,
    ` ${round(layout.y.size / scale)}">`,
    ...content,
    "</svg>",
  ].join("");
  return {
    svg,
    width: layout.x.size,
    height: layout.y.size,
    hotspot: { x: layout.x.hotspot, y: layout.y.hotspot },
  };
}

// ---------------------------------------------------------------------------
// 手指：照原版描。

/** 平滑曲線上的一點；`corner` 的兩側不求平滑，用在指縫、虎口與手腕切口的尖角。 */
interface CurveNode {
  readonly at: Point;
  readonly corner?: true;
}
const n = (x: number, y: number): CurveNode => ({ at: [x, y] });
const c = (x: number, y: number): CurveNode => ({ at: [x, y], corner: true });

/** 穿過每一點的 Catmull-Rom 曲線，換成三次貝茲寫進 SVG path。 */
function curvePath(nodes: readonly CurveNode[], closed: boolean): string {
  const count = nodes.length;
  const at = (index: number): Point =>
    nodes[closed ? (index + count) % count : Math.min(Math.max(index, 0), count - 1)].at;
  const tangent = (index: number): Point => {
    if (nodes[index].corner) return [0, 0];
    const [px, py] = at(index - 1);
    const [nx, ny] = at(index + 1);
    return [(nx - px) / 2, (ny - py) / 2];
  };
  const segments = closed ? count : count - 1;
  let d = `M${format(at(0))}`;
  for (let index = 0; index < segments; index += 1) {
    const [ax, ay] = at(index);
    const [bx, by] = at(index + 1);
    const [tax, tay] = tangent(index);
    const [tbx, tby] = tangent((index + 1) % count);
    d += `C${format([ax + tax / 3, ay + tay / 3])} ${format([bx - tbx / 3, by - tby / 3])} ${format([bx, by])}`;
  }
  return closed ? `${d}Z` : d;
}

/** 原版手指的五色（`command-menu-pointer.png` 調色盤 1–5）。 */
const HAND_COLORS = {
  outline: "#a27551",
  shade: "#e78a45",
  mid: "#ffbe69",
  light: "#ffdbaa",
  gloss: "#ffffff",
} as const;

/** 指尖圓心與半徑：原版指尖頂到第 1 列、第 1 行，食指寬約 2.1 px，往指尖略收。 */
const FINGERTIP_CENTER: Point = [2.02, 2.02];
const FINGERTIP_RADIUS = 1;
const tipPoint = (degrees: number): CurveNode => {
  const radians = (degrees * Math.PI) / 180;
  return n(
    FINGERTIP_CENTER[0] + FINGERTIP_RADIUS * Math.cos(radians),
    FINGERTIP_CENTER[1] + FINGERTIP_RADIUS * Math.sin(radians),
  );
};

/**
 * 熱點：指尖最前端（約 1.31, 1.31）沿食指往內 0.3 px，熱點像素落在指尖上，不在邊緣的半透明上。
 * 原版熱點 (3, 2) 是格子化的結果，在圓滑的指尖上會偏到食指右緣，所以不照抄。
 */
const HAND_ORIGIN: Point = [1.6, 1.6];

/**
 * 整隻手的外形，原版像素座標，順時針：指尖 → 食指右緣 → 食指與中指指節之間的小缺口 → 指節
 * 上緣 → 手背右緣（原版每級台階的中點）→ 手腕斜切 → 左下緣 → 拇指 → 拇指與手掌之間的
 * 細縫 → 食指左緣。
 */
const HAND_OUTLINE: readonly CurveNode[] = [
  tipPoint(135), tipPoint(180), tipPoint(225), tipPoint(270), tipPoint(315),
  n(5.6, 4.1), n(8.6, 7.1), n(9.35, 7.75), c(10.3, 7.9), n(10.75, 7.25), n(10.6, 6.5), n(11.1, 6.02),
  n(12.8, 5.92), n(14.8, 5.95), n(16.3, 6.12), n(17.6, 6.6), n(18.9, 7.35), n(19.85, 8.4),
  n(20.25, 9.9), n(20.7, 11.9), n(21.2, 13.9), n(21.75, 15.7), n(22.35, 17.3), n(23.15, 18.6), c(23.95, 19.5),
  c(19.7, 23.95), n(18.4, 24.05), n(17.3, 23.75), n(16.2, 22.75), n(14.6, 21.75), n(13, 20.8), n(11.2, 19.8),
  n(9.45, 18.75), n(8.1, 17.7), n(7, 16.6), n(6.25, 15.4), n(5.95, 13.6), n(5.98, 11.6), n(6.15, 10.45),
  n(6.65, 9.98), n(7.25, 10.3), n(7.85, 11.15), n(8.25, 12.3), c(8.6, 13), n(8.95, 12.1), n(8.75, 11.1),
  n(8, 10.2), n(7.25, 9.25), n(6.85, 8.35), n(4.1, 5.6),
];

/**
 * 中間色（原版色 2）的範圍，其餘露出底下的暗橘（色 1）：食指左下三分之一、指節上緣一列、手背
 * 右緣一列、左下緣兩三列，以及食指與指節缺口裡的陰影。伸到外形以外的點會被外形裁掉，柔化時
 * 外緣才不會透出暗色。
 */
const HAND_MID: readonly CurveNode[] = [
  n(2.3, 1), c(3.4, 0.6), n(8.5, 5.8), n(8.8, 6.7), n(9.2, 7.55), n(10.15, 8.1), n(11.4, 8),
  n(12.3, 7.4), n(13.2, 6.98), n(16.8, 6.98), n(18.1, 7.85), n(19, 9.2), n(19.15, 10.9), n(19.95, 11.8),
  n(20.05, 14.8), n(20.9, 15.8), n(21.05, 17.8), n(21.95, 18.8), n(22.3, 20.4), c(24.6, 21.4), c(21.5, 25.5),
  c(18, 25.5), n(17.95, 23.4), n(17.6, 22.5), n(16.8, 21.5), n(15.8, 20.5), n(14.6, 19.5), n(12.6, 18.5),
  n(10.8, 17.5), n(9.9, 16.5), n(9.15, 15.6), n(9.45, 14.6), n(9.9, 13.5), n(9.75, 12.5), n(9.55, 11.5),
  n(9.05, 10.5), n(8.6, 9.4), n(8, 8.5), n(5, 5.5), n(2.2, 2.7), n(2, 1.7),
];

/**
 * 亮色（原版色 3）：食指右上三分之一，到指根轉進指節後的亮面，再連到手背右上的大塊亮區。
 * 原版亮帶在指根處從食指右緣移到中線，因為右緣在缺口的陰影裡。
 */
const HAND_LIGHT: readonly CurveNode[] = [
  c(3.05, 2.55), c(3.35, 1.95), c(4.1, 1.7), n(8.25, 5.85), n(8.45, 7), n(9.15, 8), n(10.8, 9.15),
  n(11.7, 9.15), n(12.6, 8.35), n(13.4, 7.95), n(16.8, 7.95), n(18, 8.8), n(18.95, 10), n(19.05, 12),
  n(19, 14), n(18.6, 14.95), n(14.4, 14.95), n(13, 13.5), n(11, 11.5), n(9, 9.5), n(7.6, 8.1), n(7, 7.2),
  n(6.4, 5.9),
];

/**
 * 拇指整隻在陰影裡，原版塗棕色（色 4）：上段兩像素寬、貼著細縫，第 13、14 列只剩最左一像素，
 * 旁邊露出暗橘，第 15 列又寬回兩像素接上左下緣的棕邊。
 */
const HAND_THUMB: readonly CurveNode[] = [
  c(4, 9.3), n(6.6, 9.75), n(7.4, 10.25), n(8.05, 11.15), n(8.4, 12.3), c(8.7, 13.05), n(7.6, 13.25),
  n(7.05, 13.75), n(7.05, 14.6), n(7.6, 15.25), c(8, 15.75), c(6.6, 17.5), c(4, 16),
];

/** 原版左下緣與手腕外側一路是一像素的棕邊。 */
const HAND_SHADOW_EDGE: readonly CurveNode[] = [
  n(6.25, 15.4), n(7, 16.6), n(8.1, 17.7), n(9.45, 18.75), n(11.2, 19.8), n(13, 20.8), n(14.6, 21.75),
  n(16.2, 22.75), n(17.3, 23.75), n(18.4, 24.05),
];

/** 原版手背右緣每級台階的外角是棕色，整條邊因此比暗橘再深一點。 */
const HAND_RIGHT_EDGE: readonly CurveNode[] = [
  n(18.9, 7.35), n(19.85, 8.4), n(20.25, 9.9), n(20.7, 11.9), n(21.2, 13.9), n(21.75, 15.7), n(22.35, 17.3),
  n(23.15, 18.6), n(23.95, 19.5),
];

/** 食指根部與中指指節之間的棕色分界（原版 (10,6)、(11,7)、(11,8)）。 */
const HAND_KNUCKLE_SEAM: readonly CurveNode[] = [n(10.45, 6.2), n(11.15, 7.25), n(11.45, 8.25), n(11.5, 8.9)];

/**
 * 拇指根與手掌的摺痕：細縫底下的棕點 (8,13) 接一道暗橘，斜進手掌到 (11,15)，下面是拇指根受光
 * 的中間色。
 */
const HAND_THUMB_SLIT_END: readonly CurveNode[] = [n(8.62, 12.95), n(8.7, 13.6)];
const HAND_THUMB_CREASE: readonly CurveNode[] = [n(8.7, 13.75), n(9.7, 14.3), n(10.7, 14.75), n(11.55, 15.5)];

/** 外形各點的範圍，原版像素座標。曲線穿過每一點，點與點之間的鼓出很小，另留 0.05 px。 */
function nodeExtent(nodes: readonly CurveNode[]): { x: Range; y: Range } {
  const axis = (index: 0 | 1): Range => ({
    min: Math.min(...nodes.map(({ at }) => at[index])) - 0.05,
    max: Math.max(...nodes.map(({ at }) => at[index])) + 0.05,
  });
  return { x: axis(0), y: axis(1) };
}

/** 每原版像素幾 DIP：手指可見最長邊等於所選大小。九態共用。 */
function pixelScale(size: PointerSize): number {
  const { x, y } = nodeExtent(HAND_OUTLINE);
  return HD_POINTER_SIZE_DIP[size] / Math.max(x.max - x.min, y.max - y.min);
}

function handImage(size: PointerSize): HdPointerImage {
  const outline = nodeExtent(HAND_OUTLINE);
  const scale = pixelScale(size);
  // 設計原點移到熱點，熱點規則才能用「原點」模式。
  const extent = {
    x: { min: outline.x.min - HAND_ORIGIN[0], max: outline.x.max - HAND_ORIGIN[0] },
    y: { min: outline.y.min - HAND_ORIGIN[1], max: outline.y.max - HAND_ORIGIN[1] },
  };
  const layout = layoutImage(extent, "origin", "origin", scale);
  const { shade, mid, light, outline: brown, gloss } = HAND_COLORS;
  const shape = curvePath(HAND_OUTLINE, true);
  const stroke = (nodes: readonly CurveNode[], color: string, width: number, extra = "") =>
    `<path d="${curvePath(nodes, false)}" fill="none" stroke="${color}" stroke-width="${width}"`
    + ` stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  return svgDocument(layout, scale, [
    "<defs>",
    `<clipPath id="hand"><path d="${shape}"/></clipPath>`,
    `<filter id="shadow" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="${round(layout.blur)}"/></filter>`,
    // 原版分區是硬邊的像素色塊；高清版把分區邊緣柔化約 0.3 原版像素，看起來是平滑的明暗。
    '<filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="0.3"/></filter>',
    '<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.55"/></filter>',
    '<filter id="line" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.14"/></filter>',
    "</defs>",
    `<g transform="translate(${format([-HAND_ORIGIN[0], -HAND_ORIGIN[1]])})">`,
    `<path d="${shape}" transform="translate(${format(layout.shadowOffset)})" opacity="${SHADOW_OPACITY}"`
      + ' filter="url(#shadow)"/>',
    `<path d="${shape}" fill="${shade}"/>`,
    '<g clip-path="url(#hand)">',
    '<g filter="url(#soft)">',
    `<path d="${curvePath(HAND_MID, true)}" fill="${mid}"/>`,
    `<path d="${curvePath(HAND_LIGHT, true)}" fill="${light}"/>`,
    // 原版亮區往手腕延伸的一道網點亮紋，與手腕上方的暗橘網點。
    stroke([n(15.6, 15.3), n(17.1, 16.8), n(18.5, 18.4)], light, 1.4, ' opacity="0.55"'),
    stroke(HAND_THUMB_CREASE, shade, 0.9),
    `<ellipse cx="17.9" cy="21.6" rx="1.9" ry="0.85" transform="rotate(40 17.9 21.6)" fill="${shade}" opacity="0.5"/>`,
    "</g>",
    // 原版手背中央白色與亮色交錯的網點，混起來是一塊柔和的高光。
    `<ellipse cx="15.75" cy="10.75" rx="2.3" ry="1.3" transform="rotate(20 15.75 10.75)" fill="${gloss}"`
      + ' opacity="0.6" filter="url(#glow)"/>',
    '<g filter="url(#line)">',
    `<path d="${curvePath(HAND_THUMB, true)}" fill="${brown}"/>`,
    stroke(HAND_THUMB_SLIT_END, brown, 0.7),
    stroke(HAND_SHADOW_EDGE, brown, 1.3),
    stroke(HAND_RIGHT_EDGE, brown, 0.7, ' opacity="0.8"'),
    stroke(HAND_KNUCKLE_SEAM, brown, 0.8),
    "</g>",
    "</g>",
    "</g>",
  ]);
}

// ---------------------------------------------------------------------------
// 箭頭：照原版描，純白剪影。

/** 多邊形向外圓角擴張 `r` 的外形：一組圓的凸包，邊界好算。 */
interface RoundedPolygon {
  readonly points: readonly Point[];
  readonly r: number;
}

/**
 * 原版向上箭頭（`A/0001` frame 1）朝上擺、尖端在原點，原版像素單位：頂角 90°、底寬 17，箭桿寬 9、
 * 長 9。斜邊取每級台階的中點。下、左、右三幀是同一枚轉過去。
 */
const ARROW_UPRIGHT: readonly Point[] = [
  [0, 0], [8.5, 8.5], [4.5, 8.5], [4.5, 18], [-4.5, 18], [-4.5, 8.5], [-8.5, 8.5],
];

/**
 * 復刻四角的斜向像素箭頭（`edge-scroll-cursors.ts` 的 `UP_LEFT_ARROW`）轉成朝上擺：腰長 11、箭桿
 * 垂直寬 8、沿斜向長 11，比原版向上箭頭的箭桿細長一點。斜邊同樣取台階中點：箭頭底在 `x + y = 13.5`、
 * 箭桿兩緣在 `x − y = ±5.5`、桿尾在 `x + y = 28.5`，換成沿箭身的長度再除以 √2。
 */
const DIAGONAL_ARROW_UPRIGHT: readonly Point[] = (() => {
  const head = 11.5 / Math.SQRT2;
  const shaft = 5.5 / Math.SQRT2;
  const tail = 26.5 / Math.SQRT2;
  return [[0, 0], [head, head], [shaft, head], [shaft, tail], [-shaft, tail], [-shaft, head], [-head, head]];
})();

/** 原版是像素邊，尖角只略為圓一點，免得點陣化後尖端閃爍。 */
const ARROW_ROUNDING = 0.35;

/** 箭頭朝向對應的外形、旋轉角度與熱點規則；尖端在哪一側，那一側就貼著點陣圖的邊。 */
const ARROW_FRAMES: Readonly<Record<Exclude<BattlePointerCursor, "hand">, {
  readonly upright: readonly Point[];
  readonly rotation: number;
  readonly tipX: TipMode;
  readonly tipY: TipMode;
}>> = {
  up: { upright: ARROW_UPRIGHT, rotation: 0, tipX: "origin", tipY: "start" },
  down: { upright: ARROW_UPRIGHT, rotation: 180, tipX: "origin", tipY: "end" },
  left: { upright: ARROW_UPRIGHT, rotation: -90, tipX: "start", tipY: "origin" },
  right: { upright: ARROW_UPRIGHT, rotation: 90, tipX: "end", tipY: "origin" },
  "up-left": { upright: DIAGONAL_ARROW_UPRIGHT, rotation: -45, tipX: "start", tipY: "start" },
  "up-right": { upright: DIAGONAL_ARROW_UPRIGHT, rotation: 45, tipX: "end", tipY: "start" },
  "down-left": { upright: DIAGONAL_ARROW_UPRIGHT, rotation: -135, tipX: "start", tipY: "end" },
  "down-right": { upright: DIAGONAL_ARROW_UPRIGHT, rotation: 135, tipX: "end", tipY: "end" },
};

const rotatePoint = (degrees: number) => {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return ([x, y]: Point): Point => [x * cos - y * sin, x * sin + y * cos];
};

/** 圓角多邊形在兩軸的範圍，原版像素單位。 */
function polygonExtent({ points, r }: RoundedPolygon): { x: Range; y: Range } {
  const axis = (index: 0 | 1): Range => ({
    min: Math.min(...points.map((point) => point[index])) - r,
    max: Math.max(...points.map((point) => point[index])) + r,
  });
  return { x: axis(0), y: axis(1) };
}

function arrowImage(frame: Exclude<BattlePointerCursor, "hand">, size: PointerSize): HdPointerImage {
  const { upright, rotation, tipX, tipY } = ARROW_FRAMES[frame];
  const body: RoundedPolygon = { points: upright.map(rotatePoint(rotation)), r: ARROW_ROUNDING };
  const scale = pixelScale(size);
  const layout = layoutImage(polygonExtent(body), tipX, tipY, scale);
  const shape = (paint: string) =>
    `<polygon points="${body.points.map(format).join(" ")}" fill="${paint}" stroke="${paint}"`
    + ` stroke-width="${round(2 * body.r)}" stroke-linejoin="round"/>`;
  return svgDocument(layout, scale, [
    `<defs><filter id="shadow" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="${round(layout.blur)}"/></filter></defs>`,
    `<g transform="translate(${format(layout.shadowOffset)})" opacity="${SHADOW_OPACITY}" filter="url(#shadow)">`,
    shape("#000"),
    "</g>",
    shape("#ffffff"),
  ]);
}

const svgCache = new Map<string, HdPointerImage>();

/** 某一態在某一檔大小下的圖、大小與熱點。同一組參數只算一次。 */
export function hdPointerImage(frame: BattlePointerCursor, size: PointerSize): HdPointerImage {
  const key = `${frame}|${size}`;
  const cached = svgCache.get(key);
  if (cached) return cached;
  const image = frame === "hand" ? handImage(size) : arrowImage(frame, size);
  svgCache.set(key, image);
  return image;
}

/** SVG 的 data URL；CSS `url("…")` 用雙引號包住，所以引號也要編碼。 */
export const hdPointerDataUrl = (image: HdPointerImage): string =>
  `data:image/svg+xml,${encodeURIComponent(image.svg)}`;
