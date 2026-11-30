import * as Phaser from "phaser";
import { bindPhaserProgramPause } from "./program-pause";
import { STAGE0_ACTION_PRESENTATION_ASSETS } from "../content/stage0-actions.generated";
import {
  STAGE1_ACTION_PRESENTATION,
  STAGE1_ACTION_PRESENTATION_ASSETS,
} from "../content/stage1-actions.generated";
import {
  TECHNIQUE_LAB_ATTACK_UP,
  TECHNIQUE_LAB_DEFENSE_UP,
  TECHNIQUE_LAB_MAGIC_GUARD,
  TECHNIQUE_LAB_POISON,
  TECHNIQUE_LAB_CONFUSION,
  TECHNIQUE_LAB_ATTACK_DOWN,
  TECHNIQUE_LAB_DEFENSE_DOWN,
  TECHNIQUE_LAB_SPELL_SEAL,
  TECHNIQUE_LAB_DISPEL,
  TECHNIQUE_LAB_FIRE,
  TECHNIQUE_LAB_HEAL,
  TECHNIQUE_LAB_ICE,
  TECHNIQUE_LAB_IRON_PLATE,
  TECHNIQUE_LAB_LIGHTNING,
  TECHNIQUE_LAB_OBSTACLE,
  TECHNIQUE_LAB_STOMPS,
  TECHNIQUE_LAB_UNIT_ASSETS,
} from "../content/technique-lab.generated";
import { TECHNIQUE_LAB_FORMAL_GRAPHIC_ASSETS } from "../content/technique-lab-formal-assets";
import {
  buildLightningTimeline,
  type LightningPresentationDefinition,
  type LightningPresentationFrame,
  type TimedLightningFrame,
} from "../map-technique-presentation";
import {
  TECHNIQUE_LAB_MAP,
  type TechniqueLabSession,
  type TechniqueLabState,
} from "../technique-lab-session";
import {
  mapTechniqueTextureKey,
  renderLightningFrame,
  type MapTechniqueGraphicAssets,
} from "./MapTechniqueRenderer";
import {
  addMapActionImageFromSource,
  collectMapActionSources,
  mapActionAtlasFrame,
  mapActionDebugTextureKey,
  preloadMapActionAtlases,
} from "./map-action-atlas";
import type { StompPresentationStep } from "../stomp-presentation";
import { renderPrayerPresentation } from "./PrayerRenderer";
import { MapActionHdLayer, type MapActionHdShow } from "./map-action-hd-layer";
import { lightningHdCells } from "./map-action-hd-cells";
import {
  MAP_ACTION_HD_ICE_SHELL,
  mapActionHdCast,
  mapActionHdCastTimeline,
  mapActionHdClip,
  mapActionHdVisibleAt,
  type MapActionHdClip,
} from "../content/map-action-hd";
import { mapActionHdClipEnd, mapActionHdFailed, markMapActionHdFailed } from "../map-action-hd";
import type { PortraitStyle } from "../preferences";
import type { PrayerOutcomeKind } from "../simulation/actions/types";

const TILE_WIDTH = 40;
const TILE_HEIGHT = 44;
const WIDTH = TECHNIQUE_LAB_MAP.width * TILE_WIDTH;
const HEIGHT = TECHNIQUE_LAB_MAP.height * TILE_HEIGHT;

const techniqueLabGraphicAssets: MapTechniqueGraphicAssets =
  TECHNIQUE_LAB_FORMAL_GRAPHIC_ASSETS;

const techniqueLabLightningAssets: Readonly<
  Record<keyof typeof TECHNIQUE_LAB_LIGHTNING, MapTechniqueGraphicAssets>
> = {
  "1L": {
    "MAGIC/8": STAGE1_ACTION_PRESENTATION_ASSETS.lightning1.main,
    "MAGIC/31": STAGE1_ACTION_PRESENTATION_ASSETS.lightning1.hit,
    "MAGIC/6": STAGE1_ACTION_PRESENTATION_ASSETS.lightning1.cleanup,
  },
  "2L": {
    "MAGIC/47": STAGE1_ACTION_PRESENTATION_ASSETS.lightning2.primary,
    "MAGIC/48": STAGE1_ACTION_PRESENTATION_ASSETS.lightning2.column,
    "MAGIC/24": STAGE1_ACTION_PRESENTATION_ASSETS.lightning2.hit,
    "MAGIC/6": STAGE1_ACTION_PRESENTATION_ASSETS.lightning2.cleanup,
  },
  "3L": {
    "MAGIC/3": STAGE1_ACTION_PRESENTATION_ASSETS.lightning3.cloud,
    "MAGIC/4": STAGE1_ACTION_PRESENTATION_ASSETS.lightning3.column,
    "MAGIC/25": STAGE1_ACTION_PRESENTATION_ASSETS.lightning3.hit,
    "MAGIC/6": STAGE1_ACTION_PRESENTATION_ASSETS.lightning3.cleanup,
  },
  "4L": {
    "MAGIC/39": STAGE1_ACTION_PRESENTATION_ASSETS.lightning4.primary,
    "MAGIC/40": STAGE1_ACTION_PRESENTATION_ASSETS.lightning4.column,
    "MAGIC/26": STAGE1_ACTION_PRESENTATION_ASSETS.lightning4.hit,
    "MAGIC/6": STAGE1_ACTION_PRESENTATION_ASSETS.lightning4.cleanup,
  },
};

function mapActionSource(resource: string, frame: number): string {
  const source = techniqueLabGraphicAssets[resource]?.[frame];
  if (!source) throw new Error(`missing map-action atlas source ${resource}/${frame}`);
  return source;
}

function addMapTechniqueImage(
  scene: Phaser.Scene,
  x: number,
  y: number,
  resource: string,
  frame: number,
): Phaser.GameObjects.Image {
  return addMapActionImageFromSource(
    scene,
    x,
    y,
    mapActionSource(resource, frame),
    mapTechniqueTextureKey(resource, frame),
  );
}

export type TechniqueLabVisualFrame =
  | { readonly kind: "none" }
  /** `timeMs`／`rate` 供高清落雷（`REMAKE-210`）在原版逐幀節點之間連續地動。 */
  | {
    readonly kind: "lightning";
    readonly frame: LightningPresentationFrame;
    readonly timeMs?: number;
    readonly rate?: number;
  }
  | {
    readonly kind: "poison";
    readonly phase: 0 | 1;
    readonly frame: number;
    readonly timeMs?: number;
    readonly rate?: number;
  }
  | {
    readonly kind: "prayer";
    readonly outcome: PrayerOutcomeKind;
    readonly rolledAmount?: number;
    readonly unitId: string;
  }
  /**
   * `timeMs`：連續的時間軸位置，高清特效（`REMAKE-203`、`REMAKE-204`）據此在原版逐幀節點之間連續地動；
   * `rate` 是時間軸相對原速的播放倍率，暫停時為 0。`heal-blank` 是 `1H` 的空白清除幀，`hd-afterglow`
   * 是原版已結束、高清餘韻還在播的那段（只在高清時出現）。
   */
  | { readonly kind: "fire"; readonly frame: number; readonly timeMs: number; readonly rate: number }
  | { readonly kind: "heal-primary"; readonly frame: number; readonly timeMs: number; readonly rate: number }
  | { readonly kind: "heal-blank"; readonly timeMs: number; readonly rate: number }
  | { readonly kind: "heal-tail"; readonly frame: number; readonly timeMs: number; readonly rate: number }
  | { readonly kind: "hd-afterglow"; readonly timeMs: number; readonly rate: number }
  | { readonly kind: "recovery"; readonly frame: number; readonly timeMs?: number; readonly rate?: number }
  | {
    readonly kind: "status";
    readonly action: "attack-up" | "defense-up" | "magic-guard" | "confusion" | "attack-down" | "defense-down" | "spell-seal";
    readonly frame: number;
    readonly timeMs?: number;
    readonly rate?: number;
  }
  | {
    readonly kind: "dispel";
    readonly frame: number;
    readonly runtimeTileCodes: readonly number[];
    readonly timeMs?: number;
    readonly rate?: number;
  }
  | { readonly kind: "stomp"; readonly step: StompPresentationStep }
  | { readonly kind: "construction"; readonly completed: boolean }
  | {
    readonly kind: "ice";
    readonly frame: number;
    readonly rangeValue: number;
    readonly distanceFromCenter: number;
    readonly timeMs?: number;
    readonly rate?: number;
  };

/** 實驗室時間軸此刻的位置與播放倍率（暫停時為 0）；帶過來的高清餘韻跟著它走。 */
export interface TechniqueLabClock {
  readonly timeMs: number;
  readonly rate: number;
}

export interface TechniqueLabSceneHandle {
  readonly game: Phaser.Game;
  setVisualFrame(frame: TechniqueLabVisualFrame, clock?: TechniqueLabClock): void;
  setFrozenUnitIds(unitIds: readonly string[]): void;
  /** 實驗室自己的「美術風格」：高清時有高清版的技術（`REMAKE-203`、`REMAKE-204`）改畫高清特效，其餘照畫原版。 */
  setArtStyle(style: PortraitStyle): void;
  /**
   * 序列換到下一個技能前呼叫：把目前技能在時間軸 `timeMs` 處還沒播完的高清餘韻留下來，疊在下一個技能上、跟著新的
   * 時間軸（從 0 起）自己播完。與戰場一樣，餘韻不擋程序（`REMAKE-204`）。
   */
  carryAfterglow(timeMs: number): void;
  /** 丟掉帶過來的餘韻（從頭、拖動時間軸、換技能或換美術風格）。 */
  clearCarriedAfterglow(): void;
  /**
   * 先載入這些技能的高清片段（網址的 `sequence`）：每個技能從第一幀就畫高清，不先閃幾幀原版；錄製模式的準備門會等這些
   * 視訊解出第一幀。
   */
  prepareHd(actionCodes: readonly string[]): void;
}

/** 這個實驗室動作代碼在高清時會用到的全部片段（落雷各部分、踩踏兩側的腿與影子、其餘的分段片段）。 */
function techniqueLabHdClips(actionCode: string): readonly MapActionHdClip[] {
  const lightning = /^([1-4])L$/u.exec(actionCode)?.[1];
  if (lightning) {
    return (mapActionHdCast(`lightning-${lightning}`) ?? []).flatMap(({ clipId }) => mapActionHdClip(clipId) ?? []);
  }
  const stomp = /^([123])D$/u.exec(actionCode)?.[1];
  if (stomp) {
    return [1, 2].flatMap((side) => ["leg", "shadow"].flatMap((part) =>
      mapActionHdClip(`stomp-${stomp}-side${side}-${part}`) ?? []));
  }
  const actionId = techniqueLabHdActionId(actionCode);
  return (actionId ? mapActionHdCastTimeline(actionId)?.segments : undefined)?.map(({ clip }) => clip) ?? [];
}

/** 從上一個技能帶過來的一段高清餘韻：畫在哪些格、在新時間軸 0 處走到片段的哪一 tick。 */
interface CarriedAfterglow {
  readonly clip: MapActionHdClip;
  readonly cells: readonly { readonly x: number; readonly y: number }[];
  readonly baseTick: number;
}

/** 實驗室動作代碼對到有高清版的動作（`1F`→`fire-1`、`2H`→`heal-2`）；其餘沒有。 */
/** 單格狀態技術的原版代碼對到動作（`REMAKE-205`）；攻擊提昇與防魔共用一段高清片段，但動作各自登記。 */
const TECHNIQUE_LAB_HD_STATUS: Readonly<Record<string, string>> = {
  AA: "attack-up", FM: "magic-guard", AD: "defense-up", SA: "attack-down", SD: "defense-down", LA: "confusion",
  SN: "spell-seal", IP: "poison", TR: "dispel",
};
/** 分檔技術的原版代碼字母對到動作族（`1F` → `fire-1`；回復、冰雪見 `REMAKE-206`）。 */
const TECHNIQUE_LAB_HD_TIERS: Readonly<Record<string, string>> = { F: "fire", H: "heal", I: "recovery", C: "ice" };

export function techniqueLabHdActionId(actionCode: string): string | undefined {
  if (Object.hasOwn(TECHNIQUE_LAB_HD_STATUS, actionCode)) return TECHNIQUE_LAB_HD_STATUS[actionCode];
  const match = /^([1-4])([FHIC])$/u.exec(actionCode);
  const family = match ? TECHNIQUE_LAB_HD_TIERS[match[2]] : undefined;
  return match && family ? `${family}-${match[1]}` : undefined;
}

export function startTechniqueLabPhaser(
  session: TechniqueLabSession,
  parent: HTMLElement,
): TechniqueLabSceneHandle {
  let sceneInstance: TechniqueLabScene | undefined;
  let pendingFrame: TechniqueLabVisualFrame = { kind: "none" };
  let pendingFrozenUnitIds: readonly string[] = [];
  let pendingClock: TechniqueLabClock = { timeMs: 0, rate: 0 };
  let carriedAfterglow: readonly CarriedAfterglow[] = [];
  let preparedHdClips: readonly MapActionHdClip[] = [];
  let artStyle: PortraitStyle = "original";

  class TechniqueLabScene extends Phaser.Scene {
    private state!: TechniqueLabState;
    private unsubscribe?: () => void;
    private unitObjects: Phaser.GameObjects.GameObject[] = [];
    private frozenObjects: Phaser.GameObjects.Image[] = [];
    private effectObjects: Phaser.GameObjects.GameObject[] = [];
    private overlay!: Phaser.GameObjects.Graphics;
    private mapActionHd?: MapActionHdLayer;

    constructor() {
      super("technique-lab");
    }

    preload(): void {
      this.load.image("technique-lab-map", "/assets/original/stage1-map.png");
      this.load.image("technique-lab-iron-plate", TECHNIQUE_LAB_IRON_PLATE.tile);
      this.load.image("technique-lab-obstacle", TECHNIQUE_LAB_OBSTACLE.tile);
      for (const [classId, assets] of Object.entries(TECHNIQUE_LAB_UNIT_ASSETS)) {
        if (assets.ally) this.load.image(`technique-lab-ally-${classId}`, assets.ally);
        this.load.image(`technique-lab-enemy-${classId}`, assets.enemy);
      }
      const mapActionSources = [
        ...collectMapActionSources(techniqueLabGraphicAssets),
        ...collectMapActionSources(STAGE0_ACTION_PRESENTATION_ASSETS),
        ...collectMapActionSources(STAGE1_ACTION_PRESENTATION_ASSETS),
      ];
      preloadMapActionAtlases(this, mapActionSources);
    }

    create(): void {
      sceneInstance = this;
      this.cameras.main.setBounds(0, 0, 2000, 2200);
      this.cameras.main.setScroll(
        TECHNIQUE_LAB_MAP.origin.x * TILE_WIDTH,
        TECHNIQUE_LAB_MAP.origin.y * TILE_HEIGHT,
      );
      this.add.image(0, 0, "technique-lab-map").setOrigin(0).setDepth(0);
      this.overlay = this.add.graphics().setDepth(3);
      // 高清特效畫在蓋住整塊實驗室畫布的 DOM 畫布上（Phaser 畫布被 CSS 縮放，高清細節畫進去會被縮掉）。
      // 掛在 Phaser 容器的外框上（兄弟節點），不放進容器裡，免得容器內出現第二塊 canvas。
      this.mapActionHd = new MapActionHdLayer(parent.parentElement ?? parent, {
        hostWidth: WIDTH, hostHeight: HEIGHT, left: 0, top: 0, width: WIDTH, height: HEIGHT,
      }, markMapActionHdFailed);
      this.mapActionHd.prepare(preparedHdClips);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.mapActionHd?.destroy());
      this.events.on(Phaser.Scenes.Events.PRE_RENDER, this.syncHdIceShells, this);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.events.off(Phaser.Scenes.Events.PRE_RENDER, this.syncHdIceShells, this);
      });
      this.unsubscribe = session.subscribe((state) => {
        this.state = state;
        this.drawState();
      });
      this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        const x = Math.floor(pointer.worldX / TILE_WIDTH);
        const y = Math.floor(pointer.worldY / TILE_HEIGHT);
        if (pointer.button === 2) session.erase(x, y);
        else if (pointer.button === 0) session.interact(x, y);
      });
      this.game.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsubscribe?.());
      this.drawVisualFrame(pendingFrame);
    }

    drawVisualFrame(frame: TechniqueLabVisualFrame): void {
      pendingFrame = frame;
      for (const object of this.effectObjects) object.destroy();
      this.effectObjects = [];
      for (const object of this.unitObjects) {
        (object as Phaser.GameObjects.Image).setVisible(true);
      }
      // the session, not `this.state`: the page redraws on an action change before this scene hears of it
      const hdActionId = "timeMs" in frame && artStyle === "hd" && this.state
        ? techniqueLabHdActionId(session.state.actionCode)
        : undefined;
      const hdTimeline = hdActionId ? mapActionHdCastTimeline(hdActionId) : undefined;
      const hdClips = hdTimeline?.segments.map(({ clip }) => clip) ?? [];
      this.mapActionHd?.prepare(hdClips);
      const hdReady = hdClips.length > 0
        && hdClips.every(({ clipId }) => !mapActionHdFailed(clipId) && this.mapActionHd?.ready(clipId));
      // Every path below hands the HD layer its shows exactly once. `setShows` redraws at once when it is given
      // nothing, so clearing first and setting afterwards wiped the canvas whenever the layer's own animation frame
      // had already run in that frame: once 4L restarted the layer's loop inside the lab's, the HD lightning was
      // erased on every frame and neither it nor the original was visible.
      if (!this.state || frame.kind === "none") {
        this.applyHdShows([]);
        this.updateCanvasDataset(frame, 0);
        return;
      }
      const center = session.effectCenter();
      if (!center) {
        this.applyHdShows([]);
        this.updateCanvasDataset(frame, 0);
        return;
      }
      if ("timeMs" in frame && frame.timeMs !== undefined && hdTimeline && hdReady) {
        // every clip visible at this point of the timeline (an afterglow overlaps the next clip's start)
        const rate = frame.rate ?? 0;
        const camera = this.cameras.main;
        this.applyHdShows(mapActionHdVisibleAt(hdTimeline, frame.timeMs / 10).map(({ clip, tick, repeat }) => ({
          clip,
          tick: () => tick,
          // the HD canvas covers the lab viewport, not the scrolled world: take the camera scroll off
          target: () => this.hdCells(clip.clipId, repeat, center, pendingFrozenUnitIds).map((cell) => ({
            x: cell.x * TILE_WIDTH + TILE_WIDTH / 2 - camera.scrollX,
            y: (cell.y + 1) * TILE_HEIGHT - camera.scrollY,
          })),
          rate,
          playing: rate > 0,
        })));
        this.updateCanvasDataset(frame, 0);
        return;
      }
      const hdPart = frame.kind === "stomp" && artStyle === "hd"
        ? this.hdStompShows(frame.step, center)
        : frame.kind === "lightning" && artStyle === "hd"
          ? this.hdLightningShows(frame, center)
          : undefined;
      this.applyHdShows(hdPart ?? []);
      if (hdPart || frame.kind === "heal-blank" || frame.kind === "hd-afterglow") {
        this.updateCanvasDataset(frame, 0);
        return;
      }
      let mapAnchorOffset: { readonly x: number; readonly y: number } | undefined;
      if (frame.kind === "lightning") {
        const actionCode = this.state.actionCode as keyof typeof TECHNIQUE_LAB_LIGHTNING;
        const definition = TECHNIQUE_LAB_LIGHTNING[actionCode];
        if (definition) {
          // Native `1000:6DE8` draws MAGIC/6 on the same cells the damage pass
          // scans: effect-range value non-zero and occupied by the target side.
          const hitPositions = session.affectedUnits().map(({ x, y }) => ({ x, y }));
          const rendered = renderLightningFrame(this, definition, frame.frame, {
            center,
            effectCells: session.effectCells(),
            wavePositions: hitPositions,
            cleanupPositions: hitPositions,
            assets: techniqueLabLightningAssets[actionCode],
          });
          this.effectObjects.push(...rendered.images);
          mapAnchorOffset = rendered.anchorOffset;
        }
      } else if (frame.kind === "fire") {
        const definition = TECHNIQUE_LAB_FIRE[
          this.state.actionCode as keyof typeof TECHNIQUE_LAB_FIRE
        ];
        let remaining = frame.frame;
        const phase = definition?.phases.find((candidate) => {
          if (remaining < candidate.descriptorSequence.length) return true;
          remaining -= candidate.descriptorSequence.length;
          return false;
        });
        const descriptor = phase?.descriptorSequence[remaining];
        if (!phase || !descriptor) return;
        const anchorOffset = "anchorOffsetSequence" in phase
          ? phase.anchorOffsetSequence[remaining] ?? { x: 0, y: 0 }
          : { x: 0, y: 0 };
        mapAnchorOffset = anchorOffset;
        descriptor.low7BitFrameIndices.forEach((sourceFrame, index) => {
          if (sourceFrame === null) return;
          const column = index % descriptor.width;
          const row = Math.floor(index / descriptor.width);
          this.effectObjects.push(addMapTechniqueImage(this,
            (center.x + anchorOffset.x + descriptor.xOffset + column) * TILE_WIDTH,
            (center.y + anchorOffset.y + descriptor.yOffset + row) * TILE_HEIGHT,
            phase.resource,
            sourceFrame,
          ).setOrigin(0).setDepth(8));
        });
      } else if (frame.kind === "heal-primary"
        && (this.state.actionCode === "2H" || this.state.actionCode === "3H")) {
        const definition = TECHNIQUE_LAB_HEAL[this.state.actionCode];
        let phaseFrame = frame.frame;
        const phase = definition.phases.slice(0, -1).find((candidate) => {
          if (phaseFrame < candidate.descriptorSequence.length) return true;
          phaseFrame -= candidate.descriptorSequence.length;
          return false;
        });
        const descriptor = phase?.descriptorSequence[phaseFrame];
        descriptor?.low7BitFrameIndices.forEach((sourceFrame, index) => {
          if (sourceFrame === null || !phase) return;
          const column = index % descriptor.width;
          const row = Math.floor(index / descriptor.width);
          this.effectObjects.push(addMapTechniqueImage(this,
            (center.x + descriptor.xOffset + column) * TILE_WIDTH,
            (center.y + descriptor.yOffset + row) * TILE_HEIGHT,
            phase.resource,
            sourceFrame,
          ).setOrigin(0).setDepth(8));
        });
      } else if (frame.kind === "heal-primary" || frame.kind === "heal-tail") {
        // one-tile descriptors at offset (0,0), drawn from the cell's top-left like the battle scene
        this.effectObjects.push(addMapActionImageFromSource(this,
          center.x * TILE_WIDTH,
          center.y * TILE_HEIGHT,
          frame.kind === "heal-primary"
            ? STAGE0_ACTION_PRESENTATION_ASSETS.heal1.primary[frame.frame]
            : STAGE0_ACTION_PRESENTATION_ASSETS.heal1.tail[frame.frame],
        ).setOrigin(0).setDepth(8));
      } else if (frame.kind === "recovery") {
        const recovery = this.state.actionCode === "3I"
          ? STAGE1_ACTION_PRESENTATION.recovery3
          : this.state.actionCode === "2I"
            ? STAGE1_ACTION_PRESENTATION.recovery2
            : STAGE1_ACTION_PRESENTATION.recovery1;
        const descriptor = recovery.presentation
          .descriptorSequence[frame.frame];
        const sourceFrame = descriptor?.low7BitFrameIndices[0];
        if (sourceFrame !== null && sourceFrame !== undefined) {
          const frozenIds = new Set(pendingFrozenUnitIds);
          for (const unit of session.affectedUnits().filter(({ id }) => !frozenIds.has(id))) {
            this.effectObjects.push(addMapActionImageFromSource(this,
              unit.x * TILE_WIDTH + TILE_WIDTH / 2,
              unit.y * TILE_HEIGHT + TILE_HEIGHT / 2,
              STAGE1_ACTION_PRESENTATION_ASSETS.recovery1.effect[sourceFrame],
            ).setOrigin(.5).setDepth(8));
          }
        }
      } else if (frame.kind === "status") {
        if (frame.action === "confusion" || frame.action === "attack-down"
          || frame.action === "defense-down" || frame.action === "spell-seal") {
          const phase = frame.action === "attack-down"
            ? TECHNIQUE_LAB_ATTACK_DOWN.phases[0]
            : frame.action === "defense-down"
              ? TECHNIQUE_LAB_DEFENSE_DOWN.phases[0]
              : frame.action === "spell-seal"
                ? TECHNIQUE_LAB_SPELL_SEAL.phases[0]
              : TECHNIQUE_LAB_CONFUSION.phases[0];
          const descriptor = phase.descriptorSequence[frame.frame];
          descriptor?.low7BitFrameIndices.forEach((sourceFrame, index) => {
            if (sourceFrame === null) return;
            const column = index % descriptor.width;
            const row = Math.floor(index / descriptor.width);
            this.effectObjects.push(addMapTechniqueImage(this,
              (center.x + descriptor.xOffset + column) * TILE_WIDTH,
              (center.y + descriptor.yOffset + row) * TILE_HEIGHT,
              phase.resource,
              sourceFrame,
            ).setOrigin(0).setDepth(8));
          });
        } else if (frame.action === "attack-up" || frame.action === "magic-guard") {
          const phase = frame.action === "magic-guard"
            ? TECHNIQUE_LAB_MAGIC_GUARD.phases[0]
            : TECHNIQUE_LAB_ATTACK_UP.phases[0];
          const runtimeTileCodes = phase.runtimeTileCodePairs[frame.frame] ?? [];
          runtimeTileCodes.forEach((runtimeTileCode, row) => {
            this.effectObjects.push(addMapTechniqueImage(this,
              center.x * TILE_WIDTH,
              (center.y + phase.descriptor.yOffset + row) * TILE_HEIGHT,
              phase.resource,
              runtimeTileCode - 1,
            ).setOrigin(0).setDepth(8));
          });
        } else {
          const phase = TECHNIQUE_LAB_DEFENSE_UP.phases[0];
          const descriptor = phase.descriptorSequence[frame.frame];
          descriptor?.low7BitFrameIndices.forEach((sourceFrame, index) => {
            const column = index % descriptor.width;
            const row = Math.floor(index / descriptor.width);
            this.effectObjects.push(addMapTechniqueImage(this,
              (center.x + descriptor.xOffset + column) * TILE_WIDTH,
              (center.y + descriptor.yOffset + row) * TILE_HEIGHT,
              phase.resource,
              sourceFrame,
            ).setOrigin(0).setDepth(8));
          });
        }
      } else if (frame.kind === "poison") {
        const poisonPhase = TECHNIQUE_LAB_POISON.phases[frame.phase];
        if (frame.phase === 0) {
          const runtimeTileCodes = TECHNIQUE_LAB_POISON.phases[0]
            .runtimeTileCodeStates[frame.frame] ?? [];
          runtimeTileCodes.forEach((runtimeTileCode, index) => {
            const descriptor = TECHNIQUE_LAB_POISON.phases[0].descriptor;
            const column = index % descriptor.width;
            const row = Math.floor(index / descriptor.width);
            this.effectObjects.push(addMapTechniqueImage(this,
              (center.x + descriptor.xOffset + column) * TILE_WIDTH,
              (center.y + descriptor.yOffset + row) * TILE_HEIGHT,
              poisonPhase.resource,
              runtimeTileCode - 1,
            ).setOrigin(0).setDepth(8));
          });
        } else {
          const descriptor = TECHNIQUE_LAB_POISON.phases[1]
            .descriptorSequence[frame.frame];
          descriptor?.low7BitFrameIndices.forEach((sourceFrame, index) => {
            const column = index % descriptor.width;
            const row = Math.floor(index / descriptor.width);
            this.effectObjects.push(addMapTechniqueImage(this,
              (center.x + descriptor.xOffset + column) * TILE_WIDTH,
              (center.y + descriptor.yOffset + row) * TILE_HEIGHT,
              poisonPhase.resource,
              sourceFrame,
            ).setOrigin(0).setDepth(8));
          });
        }
      } else if (frame.kind === "prayer") {
        this.effectObjects.push(...renderPrayerPresentation(
          this,
          frame.outcome,
          frame.rolledAmount,
        ));
        const recipient = this.state.units.find(({ id }) => id === frame.unitId);
        if (recipient) {
          this.effectObjects.push(this.add.circle(
            recipient.x * TILE_WIDTH + TILE_WIDTH / 2,
            recipient.y * TILE_HEIGHT + TILE_HEIGHT / 2,
            19,
          ).setStrokeStyle(3, 0xffee67, 1).setDepth(8));
        }
      } else if (frame.kind === "dispel") {
        frame.runtimeTileCodes.forEach((runtimeTileCode, row) => {
          if (runtimeTileCode === 0) return;
          this.effectObjects.push(addMapTechniqueImage(this,
            center.x * TILE_WIDTH,
            (center.y + TECHNIQUE_LAB_DISPEL.dynamicPresentation.descriptor.yOffset + row)
              * TILE_HEIGHT,
            TECHNIQUE_LAB_DISPEL.dynamicPresentation.resource,
            runtimeTileCode - 1,
          ).setOrigin(0).setDepth(8));
        });
      } else if (frame.kind === "stomp") {
        const placement = this.stompPlacement(frame.step, center);
        this.effectObjects.push(
          addMapTechniqueImage(this, placement.x, placement.legY, placement.resource, 0).setOrigin(0).setDepth(8),
          addMapTechniqueImage(this, placement.x, placement.shadowY, placement.resource, 1).setOrigin(0).setDepth(8),
        );
      } else if (frame.kind === "construction") {
        if (frame.completed) {
          for (const { position } of session.effectCells()) {
            this.effectObjects.push(this.add.image(
              position.x * TILE_WIDTH,
              position.y * TILE_HEIGHT,
              session.state.actionCode === "2K"
                ? "technique-lab-obstacle"
                : "technique-lab-iron-plate",
            ).setOrigin(0).setDepth(2));
          }
          const actor = session.actor();
          if (actor) {
            for (const object of this.unitObjects) {
              if (object.getData("unitId") === actor.id) {
                (object as Phaser.GameObjects.Image).setVisible(false);
              }
            }
            this.effectObjects.push(
              this.add.image(
                center.x * TILE_WIDTH + TILE_WIDTH / 2,
                center.y * TILE_HEIGHT + TILE_HEIGHT,
                `technique-lab-${actor.side === 1 ? "ally" : "enemy"}-${actor.classId}`,
              ).setOrigin(.5, 1).setDepth(6),
              this.add.circle(
                center.x * TILE_WIDTH + 6,
                center.y * TILE_HEIGHT + 7,
                4,
                actor.side === 1 ? 0x56c7ee : 0xe76b70,
                .95,
              ).setStrokeStyle(1, 0x12090c, 1).setDepth(7),
            );
          }
        }
      } else {
        const sourceFrame = frame.frame % STAGE1_ACTION_PRESENTATION_ASSETS.ice1.expansion.length;
        for (const { position, value } of session.effectCells()) {
          if (value !== frame.rangeValue) continue;
          // from each ring cell's top-left like the battle scene (`REMAKE-206`)
          this.effectObjects.push(addMapActionImageFromSource(this,
            position.x * TILE_WIDTH,
            position.y * TILE_HEIGHT,
            STAGE1_ACTION_PRESENTATION_ASSETS.ice1.expansion[sourceFrame],
          ).setOrigin(0).setDepth(8));
        }
      }
      this.updateCanvasDataset(frame, this.effectObjects.length, mapAnchorOffset);
    }

    /** 踩踏這一步的腿與影子（原版圖的左上角）：原版圖塊與高清靜態片段（`REMAKE-209`）共用。 */
    private stompPlacement(
      step: StompPresentationStep,
      center: { readonly x: number; readonly y: number },
    ): { readonly resource: string; readonly side: 1 | 2; readonly x: number; readonly legY: number; readonly shadowY: number } {
      const stomp = TECHNIQUE_LAB_STOMPS[session.state.actionCode as keyof typeof TECHNIQUE_LAB_STOMPS];
      if (!stomp) throw new Error(`${session.state.actionCode} has no stomp presentation`);
      const side = session.actor()?.side === 1 ? 2 : 1;
      const targetGroundX = center.x * TILE_WIDTH + TILE_WIDTH / 2;
      const targetGroundY = center.y * TILE_HEIGHT + TILE_HEIGHT;
      const { targetImpactAnchor } = stomp.presentation;
      return {
        resource: side === 1 ? stomp.action.graphicByTargetSide.side1 : stomp.action.graphicByTargetSide.side2,
        side,
        x: targetGroundX + stomp.action.drawXCoordinate - targetImpactAnchor.x,
        legY: targetGroundY + step.y - targetImpactAnchor.y,
        shadowY: targetGroundY + stomp.action.shadowDrawYCoordinate - targetImpactAnchor.y,
      };
    }

    /**
     * 高清踩踏（`REMAKE-209`）：兩段靜態片段照原版這一步的位置擺；片段不全或還沒解碼時回 `undefined`（照畫原版）。
     */
    private hdStompShows(
      step: StompPresentationStep,
      center: { readonly x: number; readonly y: number },
    ): readonly MapActionHdShow[] | undefined {
      const tier = /^([123])D$/u.exec(session.state.actionCode)?.[1];
      if (!tier || !this.mapActionHd) return undefined;
      const placement = this.stompPlacement(step, center);
      const parts = [["leg", placement.legY], ["shadow", placement.shadowY]] as const;
      const clips = parts.map(([part]) => mapActionHdClip(`stomp-${tier}-side${placement.side}-${part}`));
      if (!clips.every((clip): clip is MapActionHdClip => Boolean(clip))) return undefined;
      this.mapActionHd.prepare(clips);
      if (!clips.every(({ clipId }) => !mapActionHdFailed(clipId) && this.mapActionHd?.ready(clipId))) return undefined;
      const camera = this.cameras.main;
      return clips.map((clip, index) => ({
        clip,
        tick: () => 0,
        target: () => ({ x: placement.x - camera.scrollX, y: (parts[index]?.[1] ?? 0) - camera.scrollY }),
        rate: 0,
        playing: false,
      }));
    }

    /**
     * 高清落雷（`REMAKE-210`）：與戰場同一套格子規則（`lightningHdCells`），每組「片段＋幀」一場放映；時鐘是那一幀的
     * 原版起點加上在這一原版幀裡走過的比例。主段的餘韻照戰場一樣與命中波重疊，受擊標記的餘韻與收尾重疊；收尾的餘韻
     * 實驗室不畫（時間軸停在原版終點）。
     * 片段不全或還沒解碼時回 `undefined`（照畫原版）。
     */
    private hdLightningShows(
      frame: Extract<TechniqueLabVisualFrame, { kind: "lightning" }>,
      center: { readonly x: number; readonly y: number },
    ): readonly MapActionHdShow[] | undefined {
      const tier = Number(/^([1-4])L$/u.exec(session.state.actionCode)?.[1] ?? 0);
      const definition = TECHNIQUE_LAB_LIGHTNING[session.state.actionCode as keyof typeof TECHNIQUE_LAB_LIGHTNING];
      const cast = tier ? mapActionHdCast(`lightning-${tier}`) : undefined;
      if ((tier !== 1 && tier !== 2 && tier !== 3 && tier !== 4) || !definition || !cast || !this.mapActionHd) {
        return undefined;
      }
      const clips = cast.flatMap(({ clipId }) => mapActionHdClip(clipId) ?? []);
      const staggered = new Set(cast.filter((segment) => segment.staggered).map(({ clipId }) => clipId));
      this.mapActionHd.prepare(clips);
      if (!clips.every(({ clipId }) => !mapActionHdFailed(clipId) && this.mapActionHd?.ready(clipId))) return undefined;
      const timeline = this.lightningTimeline(session.state.actionCode, definition);
      const nativeTick = (frame.timeMs ?? 0) / 10;
      const current = timeline.find(({ endNativeTicks }) => nativeTick < endNativeTicks) ?? timeline.at(-1);
      if (!current) return undefined;
      const span = current.endNativeTicks - current.startNativeTicks;
      const progress = Math.min(Math.max(nativeTick - current.startNativeTicks, 0) / span, 1 - 1e-4);
      const controllerFrame = frame.frame.kind === "main" ? frame.frame.globalDrawIndex : frame.frame.frame;
      const input = {
        tier,
        definition,
        center,
        effectCells: session.effectCells(),
        hitPositions: session.affectedUnits().map(({ x, y }) => ({ x, y })),
      } as const;
      const cells = lightningHdCells({ ...input, phase: frame.frame.kind, frame: controllerFrame });
      const camera = this.cameras.main;
      const point = ({ x, y }: { readonly x: number; readonly y: number }) => ({
        x: x * TILE_WIDTH + TILE_WIDTH / 2 - camera.scrollX,
        y: (y + 1) * TILE_HEIGHT - camera.scrollY,
      });
      const rate = frame.rate ?? 0;
      const groups = new Map<string, { clip: MapActionHdClip; clipFrame: number; cells: { x: number; y: number }[] }>();
      for (const cell of cells) {
        const clip = cell.clipId ? mapActionHdClip(cell.clipId) : undefined;
        if (!clip) continue;
        const clipFrame = cell.frame ?? controllerFrame;
        const key = `${clip.clipId}:${clipFrame}`;
        const group = groups.get(key) ?? { clip, clipFrame, cells: [] };
        group.cells.push({ x: cell.x, y: cell.y });
        groups.set(key, group);
      }
      const shows: MapActionHdShow[] = [];
      // the main part's afterglow runs on under the wave, where the last main draw left the cloud
      const mainClip = mapActionHdClip(`lightning-${tier}-main`);
      const mainEnd = timeline.filter(({ frame: timed }) => timed.kind === "main").at(-1);
      if (frame.frame.kind !== "main" && mainClip && mainEnd?.frame.kind === "main"
        && nativeTick - mainEnd.endNativeTicks < mainClip.afterglowTicks) {
        const last = lightningHdCells({ ...input, phase: "main", frame: mainEnd.frame.globalDrawIndex });
        const tick = mainClip.durationTicks + nativeTick - mainEnd.endNativeTicks;
        shows.push({ clip: mainClip, tick: () => tick, target: () => last.map(point), rate, playing: rate > 0 });
      }
      // the struck units' marker fades under the cleanup, from the last wave frame (`REMAKE-211`, as the battle's
      // lingering show)
      const markerClip = mapActionHdClip(`lightning-${tier}-marker`);
      const waveEnd = timeline.filter(({ frame: timed }) => timed.kind === "wave").at(-1);
      if (frame.frame.kind === "cleanup" && markerClip && waveEnd?.frame.kind === "wave"
        && nativeTick - waveEnd.endNativeTicks < markerClip.afterglowTicks) {
        const last = lightningHdCells({ ...input, phase: "wave", frame: waveEnd.frame.frame })
          .filter(({ clipId }) => clipId === markerClip.clipId);
        const tick = markerClip.durationTicks + nativeTick - waveEnd.endNativeTicks;
        shows.push({ clip: markerClip, tick: () => tick, target: () => last.map(point), rate, playing: rate > 0 });
      }
      for (const { clip, clipFrame, cells: targets } of groups.values()) {
        const start = clip.frameStartTicks[clipFrame] ?? 0;
        const end = clip.frameStartTicks[clipFrame + 1] ?? clip.durationTicks;
        const tick = start + progress * (end - start);
        shows.push({
          clip,
          tick: () => tick,
          target: () => targets.map(point),
          rate: rate * (end - start) / span,
          playing: rate > 0,
          instance: staggered.has(clip.clipId) ? clipFrame : 0,
        });
      }
      return shows;
    }

    /**
     * 把這一幀的高清片段交給畫布層，前面墊上從上一個技能帶過來、還沒播完的餘韻（後畫的蓋在上面）。新技能這一幀用到
     * 同一支視訊（同一片段、同一播放位置）時，那段餘韻讓位，與戰場的規則一樣。
     */
    private applyHdShows(shows: readonly MapActionHdShow[]): void {
      const layer = this.mapActionHd;
      if (!layer) return;
      const keyOf = (clipId: string, instance = 0) => `${clipId}#${instance}`;
      const taken = new Set(shows.map((show) => keyOf(show.clip.clipId, show.instance)));
      const elapsedTicks = pendingClock.timeMs / 10;
      carriedAfterglow = artStyle === "hd"
        ? carriedAfterglow.filter(({ clip, baseTick }) => baseTick + elapsedTicks < mapActionHdClipEnd(clip))
        : [];
      const camera = this.cameras.main;
      const rate = pendingClock.rate;
      layer.setShows([
        ...carriedAfterglow.filter(({ clip }) => !taken.has(keyOf(clip.clipId))).map(({ clip, cells, baseTick }) => {
          const tick = baseTick + elapsedTicks;
          const show: MapActionHdShow = {
            clip,
            tick: () => tick,
            target: () => cells.map(({ x, y }) => ({
              x: x * TILE_WIDTH + TILE_WIDTH / 2 - camera.scrollX,
              y: (y + 1) * TILE_HEIGHT - camera.scrollY,
            })),
            rate,
            playing: rate > 0,
          };
          return show;
        }),
        ...shows,
      ]);
    }

    prepareHdClips(clips: readonly MapActionHdClip[]): void {
      this.mapActionHd?.prepare(clips);
    }

    /** 見 `TechniqueLabSceneHandle.carryAfterglow`：只帶時間軸 `timeMs` 處還在播餘韻的高清片段，格子在這時定下。 */
    carryAfterglow(timeMs: number): void {
      const actionId = artStyle === "hd" ? techniqueLabHdActionId(session.state.actionCode) : undefined;
      const timeline = actionId ? mapActionHdCastTimeline(actionId) : undefined;
      const center = session.effectCenter();
      const ready = Boolean(timeline?.segments.every(({ clip }) =>
        !mapActionHdFailed(clip.clipId) && this.mapActionHd?.ready(clip.clipId)));
      carriedAfterglow = timeline && center && ready
        ? mapActionHdVisibleAt(timeline, timeMs / 10)
          .filter(({ clip, tick }) => tick >= clip.durationTicks && tick < mapActionHdClipEnd(clip))
          .map(({ clip, tick, repeat }) => ({
            clip,
            baseTick: tick,
            cells: this.hdCells(clip.clipId, repeat, center, pendingFrozenUnitIds),
          }))
        : [];
    }

    private lightningTimelines = new Map<string, readonly TimedLightningFrame[]>();

    private lightningTimeline(
      actionCode: string,
      definition: LightningPresentationDefinition,
    ): readonly TimedLightningFrame[] {
      const cached = this.lightningTimelines.get(actionCode);
      if (cached) return cached;
      const timeline = buildLightningTimeline(definition);
      this.lightningTimelines.set(actionCode, timeline);
      return timeline;
    }

    /**
     * 高清片段畫在哪些格上（`REMAKE-206`，與戰場同一套規則）：回復畫在每個未被凍結擋下的受影響單位上，冰雪第
     * `repeat` 次重播畫在範圍值等於那一圈的每一格，其餘畫在效果中心。按片段而不是按這一幀的種類決定：最後一圈的
     * 餘韻（`hd-afterglow` 幀）仍畫在那一圈上，與戰場上留著的那場放映一樣。
     */
    private hdCells(
      clipId: string,
      repeat: number,
      center: { readonly x: number; readonly y: number },
      frozenUnitIds: readonly string[],
    ): readonly { readonly x: number; readonly y: number }[] {
      if (clipId === "recovery") {
        const frozen = new Set(frozenUnitIds);
        return session.affectedUnits().filter(({ id }) => !frozen.has(id)).map(({ x, y }) => ({ x, y }));
      }
      if (clipId === "ice") {
        const ice = TECHNIQUE_LAB_ICE[session.state.actionCode as keyof typeof TECHNIQUE_LAB_ICE];
        const rangeValue = ice?.rangeValueSequence[repeat];
        return session.effectCells().filter(({ value }) => value === rangeValue).map(({ position }) => position);
      }
      return [center];
    }

    private drawState(): void {
      for (const object of this.unitObjects) object.destroy();
      this.unitObjects = [];
      this.overlay.clear();
      this.overlay.lineStyle(1, 0x72582a, .28);
      for (let x = TECHNIQUE_LAB_MAP.origin.x; x <= TECHNIQUE_LAB_MAP.origin.x + TECHNIQUE_LAB_MAP.width; x += 1) {
        this.overlay.lineBetween(
          x * TILE_WIDTH,
          TECHNIQUE_LAB_MAP.origin.y * TILE_HEIGHT,
          x * TILE_WIDTH,
          (TECHNIQUE_LAB_MAP.origin.y + TECHNIQUE_LAB_MAP.height) * TILE_HEIGHT,
        );
      }
      for (let y = TECHNIQUE_LAB_MAP.origin.y; y <= TECHNIQUE_LAB_MAP.origin.y + TECHNIQUE_LAB_MAP.height; y += 1) {
        this.overlay.lineBetween(
          TECHNIQUE_LAB_MAP.origin.x * TILE_WIDTH,
          y * TILE_HEIGHT,
          (TECHNIQUE_LAB_MAP.origin.x + TECHNIQUE_LAB_MAP.width) * TILE_WIDTH,
          y * TILE_HEIGHT,
        );
      }
      this.overlay.fillStyle(0x4a1d74, .2);
      for (const { position } of session.effectCells()) {
        this.overlay.fillRect(position.x * TILE_WIDTH, position.y * TILE_HEIGHT, TILE_WIDTH, TILE_HEIGHT);
      }
      const center = session.effectCenter();
      if (center) {
        this.overlay.lineStyle(2, 0xffe36b, .95);
        this.overlay.strokeRect(
          center.x * TILE_WIDTH + 2,
          center.y * TILE_HEIGHT + 2,
          TILE_WIDTH - 4,
          TILE_HEIGHT - 4,
        );
      }
      const actor = session.actor();
      if (actor) {
        this.overlay.lineStyle(2, 0x7de4ff, 1);
        this.overlay.strokeCircle(
          actor.x * TILE_WIDTH + TILE_WIDTH / 2,
          actor.y * TILE_HEIGHT + TILE_HEIGHT / 2,
          17,
        );
      }
      for (const unit of this.state.units) {
        const sprite = this.add.image(
          unit.x * TILE_WIDTH + TILE_WIDTH / 2,
          unit.y * TILE_HEIGHT + TILE_HEIGHT,
          `technique-lab-${unit.side === 1 ? "ally" : "enemy"}-${unit.classId}`,
        ).setOrigin(.5, 1).setDepth(6).setData("unitId", unit.id);
        const badge = this.add.circle(
          unit.x * TILE_WIDTH + 6,
          unit.y * TILE_HEIGHT + 7,
          4,
          unit.side === 1 ? 0x56c7ee : 0xe76b70,
          .95,
        ).setStrokeStyle(1, 0x12090c, 1).setDepth(7).setData("unitId", unit.id);
        this.unitObjects.push(sprite, badge);
      }
      this.drawFrozenUnits();
      this.drawVisualFrame(pendingFrame);
      this.game.canvas.dataset.unitCount = String(this.state.units.length);
      this.game.canvas.dataset.actorId = this.state.actorId ?? "";
      this.game.canvas.dataset.target = center ? `${center.x},${center.y}` : "";
    }

    drawFrozenUnits(): void {
      for (const object of this.frozenObjects) object.destroy();
      this.frozenObjects = [];
      if (!this.state) return;
      const frozenIds = new Set(pendingFrozenUnitIds);
      for (const unit of this.state.units) {
        if (!frozenIds.has(unit.id)) continue;
        this.frozenObjects.push(addMapActionImageFromSource(this,
          unit.x * TILE_WIDTH + TILE_WIDTH / 2,
          unit.y * TILE_HEIGHT + TILE_HEIGHT / 2,
          STAGE1_ACTION_PRESENTATION_ASSETS.ice1.expansion[5],
          mapTechniqueTextureKey("MAGIC/22", 5),
        ).setOrigin(.5).setDepth(9));
      }
      this.game.canvas.dataset.frozenUnitCount = String(this.frozenObjects.length);
      this.game.canvas.dataset.frozenUnitIds = this.state.units
        .filter(({ id }) => frozenIds.has(id))
        .map(({ id }) => id)
        .join(",");
    }

    /**
     * 凍結單位的冰殼（`REMAKE-213`，與戰場同一套規則）：高清風格且圖已解碼時，原版冰殼換成高清畫布上疊在全部片段之上的
     * 靜態圖，在 Phaser 每次繪製前決定，兩塊畫布同一幀更新。實驗室裡冰殼是最上層，沒有要擦除的物件。
     */
    private syncHdIceShells(): void {
      const layer = this.mapActionHd;
      const shell = artStyle === "hd" ? mapActionHdClip(MAP_ACTION_HD_ICE_SHELL) : undefined;
      if (layer && shell) layer.prepare([shell]);
      const hd = Boolean(layer && shell && !mapActionHdFailed(shell.clipId) && layer.ready(shell.clipId));
      const camera = this.cameras.main;
      const points = this.frozenObjects.flatMap((object) => {
        object.setVisible(!hd);
        if (!hd) return [];
        // the still's origin is the original shell picture's top-left
        const corner = object.getTopLeft();
        return [{ x: corner.x - camera.scrollX, y: corner.y - camera.scrollY }];
      });
      layer?.setOverlays(shell && points.length > 0 ? [{ clip: shell, points }] : []);
      this.game.canvas.dataset.frozenShellStyle = hd ? "hd" : "original";
    }

    private updateCanvasDataset(
      frame: TechniqueLabVisualFrame,
      count: number,
      mapAnchorOffset?: { readonly x: number; readonly y: number },
    ): void {
      const canvas = this.game.canvas;
      canvas.dataset.techniquePhase = frame.kind === "lightning"
        ? frame.frame.kind
        : frame.kind === "stomp"
          ? frame.step.phase
          : frame.kind;
      canvas.dataset.techniqueFrame = frame.kind === "lightning"
        ? frame.frame.kind === "main" ? String(frame.frame.globalDrawIndex) : String(frame.frame.frame)
        : "frame" in frame ? String(frame.frame) : "-1";
      canvas.dataset.effectTileCount = String(count);
      canvas.dataset.artStyle = artStyle;
      canvas.dataset.effectTextureKeys = this.effectObjects.flatMap((object) =>
        object instanceof Phaser.GameObjects.Image ? [mapActionDebugTextureKey(object)] : []).join(",");
      canvas.dataset.effectAtlasFrames = this.effectObjects.flatMap((object) => {
        if (!(object instanceof Phaser.GameObjects.Image)) return [];
        const atlasFrame = mapActionAtlasFrame(object);
        return atlasFrame ? [atlasFrame] : [];
      }).join(",");
      canvas.dataset.constructionTerrainCount = frame.kind === "construction" && frame.completed
        ? String(session.effectCells().length)
        : "0";
      canvas.dataset.constructionCompleted = frame.kind === "construction"
        ? String(frame.completed)
        : "false";
      canvas.dataset.mapCombatAnchorOffset = mapAnchorOffset
        ? `${mapAnchorOffset.x},${mapAnchorOffset.y}`
        : "";
      canvas.dataset.iceRangeValue = frame.kind === "ice" ? String(frame.rangeValue) : "";
      canvas.dataset.iceDistanceFromCenter = frame.kind === "ice"
        ? String(frame.distanceFromCenter)
        : "";
      canvas.dataset.prayerOutcome = frame.kind === "prayer" ? frame.outcome : "";
      canvas.dataset.prayerRolledAmount = frame.kind === "prayer"
        ? String(frame.rolledAmount ?? "")
        : "";
      canvas.dataset.prayerUnitId = frame.kind === "prayer" ? frame.unitId : "";
      canvas.dataset.stompX = frame.kind === "stomp"
        ? String(TECHNIQUE_LAB_STOMPS[
          session.state.actionCode as keyof typeof TECHNIQUE_LAB_STOMPS
        ].action.drawXCoordinate)
        : "";
      canvas.dataset.stompShadowY = frame.kind === "stomp"
        ? String(TECHNIQUE_LAB_STOMPS[
          session.state.actionCode as keyof typeof TECHNIQUE_LAB_STOMPS
        ].action.shadowDrawYCoordinate)
        : "";
      const stompCenter = frame.kind === "stomp" ? session.effectCenter() : undefined;
      const stompTargetScreenX = stompCenter
        ? stompCenter.x * TILE_WIDTH + TILE_WIDTH / 2 - this.cameras.main.scrollX
        : undefined;
      const stompTargetScreenY = stompCenter
        ? stompCenter.y * TILE_HEIGHT + TILE_HEIGHT - this.cameras.main.scrollY
        : undefined;
      canvas.dataset.stompTargetScreenX = String(stompTargetScreenX ?? "");
      canvas.dataset.stompTargetScreenY = String(stompTargetScreenY ?? "");
      canvas.dataset.stompImpactScreenX = String(stompTargetScreenX ?? "");
      canvas.dataset.stompImpactScreenY = String(stompTargetScreenY ?? "");
      canvas.dataset.stompY = frame.kind === "stomp" ? String(frame.step.y) : "";
      canvas.dataset.stompGraphicDraw = frame.kind === "stomp"
        ? String(frame.step.graphicDrawIndex ?? "")
        : "";
      canvas.dataset.stompExplicitTicks = frame.kind === "stomp"
        ? String(frame.step.explicitNativeTicks)
        : "";
    }
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    width: WIDTH,
    height: HEIGHT,
    parent,
    backgroundColor: "#050405",
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    scene: TechniqueLabScene,
    scale: { mode: Phaser.Scale.NONE },
  });
  bindPhaserProgramPause(game);

  return {
    game,
    setVisualFrame(frame, clock): void {
      pendingFrame = frame;
      if (clock) pendingClock = clock;
      sceneInstance?.drawVisualFrame(frame);
    },
    setFrozenUnitIds(unitIds): void {
      pendingFrozenUnitIds = [...unitIds];
      sceneInstance?.drawFrozenUnits();
    },
    setArtStyle(style): void {
      artStyle = style;
      carriedAfterglow = [];
      sceneInstance?.drawVisualFrame(pendingFrame);
    },
    carryAfterglow(timeMs): void {
      sceneInstance?.carryAfterglow(timeMs);
    },
    clearCarriedAfterglow(): void {
      carriedAfterglow = [];
    },
    prepareHd(actionCodes): void {
      preparedHdClips = actionCodes.flatMap(techniqueLabHdClips);
      sceneInstance?.prepareHdClips(preparedHdClips);
    },
  };
}
