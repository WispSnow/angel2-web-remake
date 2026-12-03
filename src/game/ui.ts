import { ASSETS } from "./content/stage0";
import {
  DIALOGUE_PORTRAIT_FRAME_ASSETS,
  DIALOGUE_TEXT_WINDOW_ASSET,
  STORY_BACKDROP_ASSET,
  PORTRAIT_CATALOG,
} from "./content/portrait-catalog.generated";
import { BATTLE_ACTION_DEFINITIONS, isVirtActionId } from "./content/actions";
import {
  STAGE0_FULL_COMBAT_ASSETS,
  STAGE0_FULL_COMBAT_COMMON_EFFECTS,
  STAGE0_FULL_COMBAT_DAMAGE_NUMBER,
} from "./content/stage0-actions.generated";
import {
  classDefinition,
  classIdFromNativeRecord,
  classStatsFor,
  unitDisplayName,
  usesClassIdentity,
} from "./content/classes";
import { allyMapUnitAsset } from "./content/map-unit-assets";
import { mapUnitVisualOffset } from "./content/map-unit-presentation";
import { TECHNIQUE_LAB_UNIT_ASSETS } from "./content/technique-lab.generated";
import { classTraitsFor } from "./content/class-traits";
import { fullCombatBackgroundAsset } from "./content/full-combat-backgrounds";
import {
  FULL_COMBAT_BACKDROP_LAYERS,
  FULL_COMBAT_BATTLE_BUFFER,
  FULL_COMBAT_PRESENT_WINDOW,
  FULL_COMBAT_WINDOW_BOX,
  FULL_COMBAT_WINDOW_FRAME,
} from "./content/full-combat-backgrounds.generated";
import { fullCombatBackdropLayerOffsets } from "./full-combat-backdrop";
import { activeUnitStatusPresentations } from "./content/status-presentations";
import {
  BATTLE_CHROME_COMPOSITE,
  createChromeComposite,
  TACTICAL_PANEL_CHROME_COMPOSITE,
  UNIT_DETAIL_CHROME_COMPOSITE,
} from "./chrome-composite";
import { SETTINGS_PORTRAIT_STYLE_INDEX, type CombatPresentation, type GameController, type UnitCommandId } from "./controller";
import {
  FULL_COMBAT_FRAME_META,
  type FullCombatSpriteState,
} from "./full-combat";
import { applyFullCombatAtlasFrame } from "./full-combat-atlas";
import { fullCombatImageSource } from "./full-combat-image-cache";
import type {
  BattleUnit,
  DialoguePage,
  DialogueWindowState,
  PortraitRecord,
  Position,
  UnitClassId,
  UnitStats,
} from "./types";
import type { TerrainInspection } from "./terrain-inspection";
import type { AudioManager } from "./audio";
import { renderNativeDialogueText } from "./dialogue-text";
import { VOICE_AUTO_ADVANCE_DELAY_MS } from "./content/voice-catalog";
import { dialoguePortraitAfterTicks, dialoguePortraitAfterTyping } from "./dialogue-portrait-cues";
import {
  dialogueWindowOpenAnimation,
  finishDialogueWindowClose,
  finishDialogueWindowOpen,
  isDialogueWindowClosing,
  setDialogueWindowOpen,
  whenDialogueWindowOpened,
} from "./dialogue-window-animation";
import { finishMenuClose, setMenuOpen } from "./menu-animation";
import {
  capsLockEngaged,
  installCapsLockTracker,
  isOriginalDebugFunctionKey,
  onOriginalDebugModeChange,
  originalDebugHotkey,
} from "./original-debug-mode";
import {
  CAMPAIGN_RULE_OPTION_IDS,
  onRuleOptionsChange,
  STANDALONE_BATTLE_RULE_OPTION_IDS,
} from "./rule-options";
import { mountOriginalDebugUi, ORIGINAL_DEBUG_UI_MARKUP } from "./original-debug-ui";
import {
  isKeyboardCancel,
  isKeyboardConfirm,
  keyboardDirection,
} from "./input-bindings";
import {
  type NativeDomTextStyle,
  nativeMenuLabelText,
  paintNativeDomText,
  paintNativeDomTextIn,
} from "./native-dom-text";
import {
  createNativeTextLayer,
  nativeStageLabel,
  type NativeUnitDetailText,
} from "./native-hud-text";
import {
  NATIVE_GAMEPLAY_PALETTE,
  NATIVE_IDENTITY_SEPARATOR,
  NATIVE_TEXT,
} from "./content/native-font.generated";
import {
  NATIVE_OBJECTIVE_PANEL,
  nativeObjectivePanelText,
  objectivePanelCornerPlacements,
} from "./content/objective-panel";
import { NATIVE_CONCEALED_FIELD, nativeNumericField } from "./native-text";
import {
  createMenuPointerGlide,
  NATIVE_GLIDE_FRAME_MS,
  NATIVE_MENU_POINTER_OFFSET,
  type PointerPosition,
} from "./menu-pointer-glide";
import {
  adoptAnimatedPortraits,
  animatedPortraitMarkup,
  beginPortraitSpeech,
  configureAnimatedPortrait,
  endPortraitTyping,
  module29ShowsRedEyes,
  portraitSpeechGlyph,
  prepareAnimatedPortrait,
  refreshAnimatedPortraits,
  startPortraitAnimations,
  stopPortraitSpeech,
} from "./portrait";
import { onPortraitPresentationChange, takePortraitHdFailureNotice } from "./portrait-style";
import { StoryHdLayer } from "./story-hd-player";
import { activeStoryHd, takeStoryHdFailureNotice } from "./story-hd-style";
import { PORTRAIT_HD_AVAILABLE } from "./content/portrait-hd";
import { VOICE_VOLUME_LABELS } from "./preferences";
import {
  configureGameScaling,
  LOGICAL_SCREEN_HEIGHT,
  LOGICAL_SCREEN_WIDTH,
} from "./scaling";
import {
  implementedSidePanelHotspots,
  SIDE_PANEL_TOGGLE_VISUALS,
  type SidePanelToggleVisualId,
} from "./side-panel";
import {
  SAVE_SLOT_PAGE_COUNT,
  SAVE_SLOTS_PER_PAGE,
  saveRecordStageLabel,
  saveSlotPageIndex,
  saveSlotPageStart,
} from "./save";
import {
  mountRecordSaveBackupUi,
  RECORD_SAVE_BACKUP_CONFIRM_MARKUP,
  type SaveBackupUi,
} from "./save-backup-ui";
import { onStagedRenderAssetsChanged, stagedRenderAssetSource } from "./staged-render-asset-cache";
import { applyStagedNativeUiAssets } from "./native-ui-assets";
import { DIFFICULTY_OPTIONS } from "./content/startup";
import { OUTCOME_FEEDBACK_PORTRAIT, OUTCOME_FEEDBACK_TEXT, outcomeFeedbackAttribute } from "./content/outcome-feedback";
import {
  clearProgramTimeout,
  isProgramPaused,
  programNow,
  setProgramTimeout,
  type ProgramTimeout,
} from "./program-clock";

const promotionImageByClass: Readonly<Partial<Record<UnitClassId, string>>> =
  ASSETS.allyPromotionTargets;
// 原生表現資源以 CSS 變數掛在邏輯螢幕上，樣式表只引用變數、不硬寫資產路徑。
const nativePresentationAssetEntries = (): ReadonlyArray<readonly [string, string]> => [
  ["--dialogue-portrait-frame-top", `url('${stagedRenderAssetSource(DIALOGUE_PORTRAIT_FRAME_ASSETS.top)}')`],
  ["--dialogue-portrait-frame-top-source", `'${DIALOGUE_PORTRAIT_FRAME_ASSETS.top}'`],
  ["--dialogue-portrait-frame-nameplate", `url('${stagedRenderAssetSource(DIALOGUE_PORTRAIT_FRAME_ASSETS.nameplate)}')`],
  ["--dialogue-portrait-frame-nameplate-source", `'${DIALOGUE_PORTRAIT_FRAME_ASSETS.nameplate}'`],
  ["--dialogue-portrait-frame-side", `url('${stagedRenderAssetSource(DIALOGUE_PORTRAIT_FRAME_ASSETS.side)}')`],
  ["--dialogue-portrait-frame-side-source", `'${DIALOGUE_PORTRAIT_FRAME_ASSETS.side}'`],
  ["--dialogue-text-window", `url('${stagedRenderAssetSource(DIALOGUE_TEXT_WINDOW_ASSET)}')`],
  ["--dialogue-text-window-source", `'${DIALOGUE_TEXT_WINDOW_ASSET}'`],
  ["--story-backdrop", `url('${stagedRenderAssetSource(STORY_BACKDROP_ASSET)}')`],
  ["--story-backdrop-source", `'${STORY_BACKDROP_ASSET}'`],
];
const nativePresentationAssetStyle = () => nativePresentationAssetEntries()
  .map(([property, value]) => `${property}:${value}`).join(";");
// The outcome and quit feedback windows are module 29 surfaces.
const niaPortraitDisplayName = (PORTRAIT_CATALOG[46].battleDisplayName ?? "妮雅").trim();

export interface CombatPresentationRenderSource {
  battlePresentation: "map" | "full";
  combatPresentation?: CombatPresentation;
  unitStats: (unit: BattleUnit) => UnitStats;
}

export function mountUi(root: HTMLElement, controller: GameController, audio: AudioManager): () => void {
  applyStagedNativeUiAssets(root);
  const stage = controller.battle.stage;
  const stageAssets = controller.currentStageAssets;
  const eventController = new AbortController();
  root.innerHTML = `
    <div class="page-shell">
      <div class="game-stage">
        <div class="game-viewport" id="game-viewport">
          <section class="logical-screen" id="logical-screen" data-testid="game-screen"
            style="${nativePresentationAssetStyle()}" aria-label="天使帝國 II ${stage.name}遊戲畫面">
            <div class="battle-backdrop" aria-hidden="true"></div>
            <div class="battle-chrome" data-testid="battle-chrome" aria-hidden="true">
              <div class="right-panel-backdrop"></div>
            </div>
            <div id="phaser-root"></div>
            <div class="story-background" id="story-background"></div>
            <section class="unit-hud" id="unit-hud" data-testid="unit-hud" aria-live="polite"></section>
            <div class="bottom-location">${nativeStageLabel(stage) ?? ""}</div>
            <div class="bottom-round" id="bottom-round">
              <img src="${stagedRenderAssetSource(ASSETS.sidePanelChrome.round)}" alt="" aria-hidden="true" />
              <span id="bottom-round-text"></span>
            </div>
            ${renderSidePanelHotspots()}
            <div class="side-panel-tooltip" id="side-panel-tooltip" data-testid="side-panel-tooltip"
              role="tooltip" aria-live="polite" hidden></div>
            <section class="system-menu action-menu native-command-menu" id="system-menu" data-testid="system-menu"
              data-kind="system" role="menu" aria-label="戰鬥系統選單" hidden></section>
            <section class="settings-menu native-settings-menu" id="settings-menu" data-testid="settings-menu"
              role="menu" aria-label="子 選 單" hidden></section>
            ${PORTRAIT_HD_AVAILABLE ? `<section class="settings-portrait-style modal-panel" id="settings-portrait-style"
              data-testid="settings-portrait-style" role="radiogroup" aria-labelledby="settings-portrait-style-label" hidden>
              <span class="settings-portrait-style-label" id="settings-portrait-style-label">美術風格</span>
              <button type="button" role="radio" data-action="portrait-style" data-portrait-style="original"
                data-settings-index="${SETTINGS_PORTRAIT_STYLE_INDEX}" data-testid="settings-portrait-style-original">原版</button>
              <button type="button" role="radio" data-action="portrait-style" data-portrait-style="hd"
                data-settings-index="${SETTINGS_PORTRAIT_STYLE_INDEX}" data-testid="settings-portrait-style-hd">高清</button>
            </section>` : ""}
            <section class="sound-settings-menu modal-panel" id="sound-settings-menu"
              data-testid="sound-settings-menu" role="dialog" aria-label="音效開關" hidden>
              <span class="panel-kicker">SOUND</span><h2>音效開關</h2>
              <div class="sound-volume-control">
                <span class="sound-volume-label" id="sound-volume-label">音效音量</span>
                <div class="sound-volume-list" role="radiogroup" aria-labelledby="sound-volume-label">
                  ${["無聲", "1", "2", "3", "最大"].map((label, level) =>
                    `<button role="radio" data-action="sound-effect-volume" data-sound-effect-level="${level}"
                      data-testid="sound-effect-volume-${level}" aria-label="音效音量 ${label}">${label}</button>`).join("")}
                </div>
              </div>
              <div class="sound-settings-grid" role="group" aria-label="音效分類">
                <button data-action="toggle-sound-speech" data-testid="sound-speech-button">說話 開</button>
                <button data-action="toggle-sound-movement" data-testid="sound-movement-button">移動 開</button>
                <button data-action="toggle-sound-combat" data-testid="sound-combat-button">戰鬥 開</button>
                <button data-action="toggle-sound-key" data-testid="sound-key-button">按鍵 開</button>
                <div class="voice-settings-row" role="radiogroup" aria-labelledby="voice-volume-label"
                  data-testid="voice-volume-group">
                  <span class="voice-settings-label" id="voice-volume-label">語音</span>
                  ${Object.values(VOICE_VOLUME_LABELS).map((label, level) =>
                    `<button role="radio" data-action="voice-volume" data-voice-level="${level}"
                      data-testid="voice-volume-${level}" aria-label="語音音量 ${label}">${label}</button>`).join("")}
                </div>
                <div class="voice-settings-row voice-auto-advance-row" role="radiogroup"
                  aria-labelledby="voice-auto-advance-label" data-testid="voice-auto-advance-group">
                  <span class="voice-settings-label" id="voice-auto-advance-label">自動翻頁</span>
                  <button role="radio" data-action="voice-auto-advance" data-voice-auto-advance="false"
                    data-testid="voice-auto-advance-off">關</button>
                  <button role="radio" data-action="voice-auto-advance" data-voice-auto-advance="true"
                    data-testid="voice-auto-advance-on">開</button>
                </div>
                <button class="sound-settings-close" data-action="close-sound-settings"
                  data-testid="close-sound-settings">返回</button>
              </div>
            </section>
            <section class="music-settings-menu modal-panel" id="music-settings-menu"
              data-testid="music-settings-menu" role="dialog" aria-label="音樂開關" hidden>
              <span class="panel-kicker">MUSIC</span><h2>音樂開關</h2>
              <div class="music-settings-list">
                <div class="music-volume-group" role="radiogroup" aria-label="音樂音量">
                  ${["無聲", "1", "2", "3", "最大"].map((label, level) =>
                    `<button role="radio" data-action="music-volume" data-music-level="${level}"
                      data-testid="music-volume-${level}">${label}</button>`).join("")}
                </div>
                <div class="music-style-group" role="radiogroup" aria-labelledby="music-style-label">
                  <span class="music-style-label" id="music-style-label">音樂風格</span>
                  <button role="radio" data-action="music-style" data-music-style="original"
                    data-testid="music-style-original">原版</button>
                  <button role="radio" data-action="music-style" data-music-style="orchestral"
                    data-testid="music-style-orchestral">交響</button>
                </div>
                <div class="music-settings-footer">
                  <button data-debug-action="open-music-box" data-testid="open-music-box">音樂盒</button>
                  <button data-action="close-music-settings" data-testid="close-music-settings">返回</button>
                </div>
              </div>
            </section>
            <section class="record-menu record-panel" id="record-menu" data-testid="record-menu" role="menu" aria-label="戰役記錄" hidden></section>
            ${RECORD_SAVE_BACKUP_CONFIRM_MARKUP}
            <section class="quit-confirm native-feedback-confirm" id="quit-confirm" data-testid="quit-confirm" role="dialog" aria-label="離開遊戲確認" hidden>
              ${animatedPortraitMarkup(46, {
                alt: "妮雅肖像",
                channel: "quit-feedback",
                className: "feedback-portrait",
              })}
              <b class="feedback-portrait-name" data-testid="feedback-portrait-name"
                data-native-text>${niaPortraitDisplayName}</b>
              <div class="dialogue-copy native-feedback-copy"><p data-testid="quit-feedback-text" data-full-text="${outcomeFeedbackAttribute("quit")}">${OUTCOME_FEEDBACK_TEXT.quit}</p></div>
              <div class="button-row action-menu native-command-menu native-confirm-menu"
                data-testid="quit-confirm-menu" data-kind="confirmation" role="menu" aria-label="離開遊戲選擇">
                <button type="button" role="menuitem" data-action="quit-confirm" data-quit-index="0"><span class="native-command-label">確 定</span></button>
                <button type="button" role="menuitem" data-action="quit-cancel" data-quit-index="1"><span class="native-command-label">取 消</span></button>
              </div>
            </section>
            <section class="group-command-menu action-menu native-command-menu" id="group-command-menu" data-testid="group-command-menu" role="menu" aria-label="集體命令" hidden></section>
            ${ORIGINAL_DEBUG_UI_MARKUP}
            <section class="retreat-confirm native-feedback-confirm" id="retreat-confirm" data-testid="retreat-confirm" role="dialog" aria-label="全面撤退確認" hidden>
              ${animatedPortraitMarkup(46, {
                alt: "妮雅肖像",
                channel: "retreat-feedback",
                className: "feedback-portrait",
              })}
              <b class="feedback-portrait-name" data-testid="feedback-portrait-name"
                data-native-text>${niaPortraitDisplayName}</b>
              <div class="dialogue-copy native-feedback-copy"><p data-testid="retreat-feedback-text" data-full-text="${outcomeFeedbackAttribute("retreat")}">${OUTCOME_FEEDBACK_TEXT.retreat}</p></div>
              <div class="button-row action-menu native-command-menu native-confirm-menu"
                data-testid="retreat-confirm-menu" data-kind="confirmation" role="menu" aria-label="全面撤退選擇">
                <button type="button" role="menuitem" data-action="retreat-confirm" data-retreat-index="0"><span class="native-command-label">確 定</span></button>
                <button type="button" role="menuitem" data-action="retreat-cancel" data-retreat-index="1"><span class="native-command-label">取 消</span></button>
              </div>
            </section>
            <div class="action-menu native-command-menu" id="action-menu" data-testid="action-menu" role="menu" aria-label="單位行動" hidden></div>
            <span class="command-menu-pointer" id="command-menu-pointer"
              data-testid="command-menu-pointer" aria-hidden="true" hidden></span>
            <div class="status-strip" id="status-strip" data-testid="status-strip" aria-live="polite"></div>
            <section class="combat-presentation" id="combat-presentation" data-testid="combat-presentation" hidden></section>
            <section class="promotion-layer" id="promotion-layer" data-testid="promotion-layer"
              role="dialog" aria-modal="true" aria-label="選擇轉職" hidden></section>
            <section class="dialogue-layer" id="dialogue-layer" data-testid="dialogue-layer" hidden>
              <div class="dialogue-box upper" id="dialogue-box-upper" data-testid="dialogue-window-upper" hidden>
                <span class="animated-portrait dialogue-portrait" id="dialogue-portrait-upper"
                  data-portrait-channel="dialogue-upper" data-blink-frame="1" data-blink-count="0" hidden></span>
                <b class="dialogue-portrait-name" id="dialogue-portrait-name-upper"
                  aria-hidden="true" hidden></b>
                <div class="dialogue-copy" id="dialogue-copy-upper">
                  <b class="dialogue-speaker" id="dialogue-speaker-upper"></b>
                  <p id="dialogue-text-upper"></p>
                </div>
              </div>
              <div class="dialogue-box lower" id="dialogue-box-lower" data-testid="dialogue-window-lower" hidden>
                <span class="animated-portrait dialogue-portrait" id="dialogue-portrait-lower"
                  data-portrait-channel="dialogue-lower" data-blink-frame="1" data-blink-count="0" hidden></span>
                <b class="dialogue-portrait-name" id="dialogue-portrait-name-lower"
                  aria-hidden="true" hidden></b>
                <div class="dialogue-copy" id="dialogue-copy-lower">
                  <b class="dialogue-speaker" id="dialogue-speaker-lower"></b>
                  <p id="dialogue-text-lower"></p>
                </div>
              </div>
              <section class="dialogue-skip-confirm" id="dialogue-skip-confirm"
                data-testid="dialogue-skip-confirm" role="dialog" aria-modal="true"
                aria-labelledby="dialogue-skip-question" hidden>
                <p class="dialogue-skip-question" id="dialogue-skip-question">是否跳過劇情對話？</p>
                <div class="action-menu native-command-menu dialogue-skip-menu"
                  role="menu" aria-label="跳過劇情對話選擇">
                  <button type="button" role="menuitem" data-action="dialogue-skip-confirm"
                    data-dialogue-skip-index="0" data-testid="dialogue-skip-yes"><span class="native-command-label">是</span></button>
                  <button type="button" role="menuitem" data-action="dialogue-skip-cancel"
                    data-dialogue-skip-index="1" data-testid="dialogue-skip-no"><span class="native-command-label">否</span></button>
                </div>
              </section>
            </section>
            <section class="objective-panel" id="objective-panel" role="dialog"
              data-testid="objective-panel" aria-label="勝利條件" hidden>
              <i class="objective-panel-edge top" aria-hidden="true"></i>
              <i class="objective-panel-edge bottom" aria-hidden="true"></i>
              <i class="objective-panel-bevel left" aria-hidden="true"></i>
              <i class="objective-panel-bevel right" aria-hidden="true"></i>
              ${[0, 1, 2, 3].map((index) =>
                `<i class="objective-panel-corner" data-corner="${index}" aria-hidden="true"></i>`).join("")}
              <p class="objective-panel-text" data-testid="objective-panel-text"></p>
              <button type="button" class="objective-panel-dismiss" data-action="close-objectives"
                aria-label="關閉勝利條件"></button>
            </section>
            <section class="result-layer" id="result-layer" data-testid="result-layer" hidden></section>
          </section>
        </div>
      </div>
    </div>`;

  // Every `data-native-text` element in the static markup — the two feedback
  // nameplates and the retreat/quit prompts — is painted once here; the ones
  // that re-render carry their own paint call.
  paintNativeDomTextIn(root);

  const screen = required(root, "#logical-screen");
  // 這串變數只在掛載時寫進 `style`，換包後就指向已回收的物件網址；資源租約換手時
  // 逐項重寫，對話窗與肖像方框下次繪製才不會抓到死掉的 `blob:`。只能逐項覆寫：
  // `scaling.ts` 把 `--game-scale` 與 `--game-offset-x` 寫在同一個元素上，整包換掉
  // `style` 會連縮放一起洗掉。
  const stopNativePresentationAssetRefresh = onStagedRenderAssetsChanged(() => {
    for (const [property, value] of nativePresentationAssetEntries()) {
      screen.style.setProperty(property, value);
    }
  });
  // 邊框圖磚各自合成在一張畫布上，非整數倍縮放時才不會在接縫處裂開；理由與
  // 落點見 `chrome-composite.ts`。右欄兩張由 `render` 重新掛回重建後的容器。
  const battleChrome = createChromeComposite(BATTLE_CHROME_COMPOSITE);
  required(root, ".battle-chrome").append(battleChrome.element);
  const unitDetailChrome = createChromeComposite(UNIT_DETAIL_CHROME_COMPOSITE);
  const tacticalPanelChrome = createChromeComposite(TACTICAL_PANEL_CHROME_COMPOSITE);
  // Appended last so it stacks over the panel chrome at the same z-index while
  // every overlay above z-index 7 still covers it.
  const nativeText = createNativeTextLayer();
  screen.append(nativeText.element);
  const hud = required(root, "#unit-hud");
  const round = required(root, "#bottom-round-text");
  const actionMenu = required(root, "#action-menu");
  const status = required(root, "#status-strip");
  const combatPresentation = required(root, "#combat-presentation");
  const promotionLayer = required(root, "#promotion-layer");
  const dialogueLayer = required(root, "#dialogue-layer");
  const dialogueWindows = {
    upper: {
      box: required(root, "#dialogue-box-upper"),
      copy: required(root, "#dialogue-copy-upper"),
      portrait: required(root, "#dialogue-portrait-upper"),
      portraitName: required(root, "#dialogue-portrait-name-upper"),
      speaker: required(root, "#dialogue-speaker-upper"),
      text: required(root, "#dialogue-text-upper"),
    },
    lower: {
      box: required(root, "#dialogue-box-lower"),
      copy: required(root, "#dialogue-copy-lower"),
      portrait: required(root, "#dialogue-portrait-lower"),
      portraitName: required(root, "#dialogue-portrait-name-lower"),
      speaker: required(root, "#dialogue-speaker-lower"),
      text: required(root, "#dialogue-text-lower"),
    },
  };
  const dialogueSkipConfirm = required(root, "#dialogue-skip-confirm");
  const storyBackground = required(root, "#story-background");
  const defaultStoryBackgroundSource = stageAssets?.storyBackground ?? ASSETS.storyBackground;
  storyBackground.style.setProperty(
    "--story-illustration",
    `url("${stagedRenderAssetSource(defaultStoryBackgroundSource)}")`,
  );
  storyBackground.style.setProperty("--story-illustration-source", defaultStoryBackgroundSource);
  const storyHdLayer = new StoryHdLayer(storyBackground);
  const objectivePanel = required(root, "#objective-panel");
  // `12E7:0008` draws the stage's own SAY record with that stage's font subset,
  // so the panel's whole content is fixed once the stage is known. Surfaces with
  // no native stage — the arena, the class showdown, the labs — have no recorded
  // panel and simply show none.
  // A surface with no native stage never opens the panel (`hasObjectivePanel`),
  // so the frame simply stays empty rather than being torn out of the tree.
  const objectivePanelText = nativeObjectivePanelText(stage.id);
  if (objectivePanelText !== undefined) {
    paintNativeDomText(
      required(objectivePanel, ".objective-panel-text"),
      objectivePanelText,
      { mode: "story" },
      objectivePanelText.replaceAll(NATIVE_TEXT.lineFeed.character, "\n"),
    );
    for (const [side, bevel] of [
      ["left", NATIVE_OBJECTIVE_PANEL.leftBevel],
      ["right", NATIVE_OBJECTIVE_PANEL.rightBevel],
    ] as const) {
      const element = required(objectivePanel, `.objective-panel-bevel.${side}`);
      element.style.width = `${bevel.colors.length}px`;
      element.style.background = `linear-gradient(90deg, ${bevel.colors
        .map((index, column) =>
          `${NATIVE_GAMEPLAY_PALETTE[index]} ${column}px ${column + 1}px`)
        .join(", ")})`;
    }
    // 上下緣是同一格圖磚橫向鋪滿本體寬度，四角則是同一枚裝飾各畫一次；兩者的
    // 落點都是原生絕對座標，這裡一律換算成相對本體左上角的位移。
    const { body, topEdge, bottomEdge, corner } = NATIVE_OBJECTIVE_PANEL;
    for (const [side, edge] of [["top", topEdge], ["bottom", bottomEdge]] as const) {
      const element = required(objectivePanel, `.objective-panel-edge.${side}`);
      element.style.left = `${NATIVE_OBJECTIVE_PANEL.edgeStartX - body.x}px`;
      element.style.top = `${edge.y - body.y}px`;
      element.style.width = `${NATIVE_OBJECTIVE_PANEL.edgeCells * NATIVE_OBJECTIVE_PANEL.edgeStep}px`;
      element.style.height = `${edge.height}px`;
      element.style.backgroundSize = `${edge.width}px ${edge.height}px`;
    }
    // REMAKE-123 只把右側／下方兩對外移 1 px，讓四角都貼齊外框角落；原始落點仍在
    // `NATIVE_OBJECTIVE_PANEL.corner.placements` 逐字保留。
    for (const [index, placement] of objectivePanelCornerPlacements().entries()) {
      const element = required(objectivePanel, `.objective-panel-corner[data-corner="${index}"]`);
      element.style.left = `${placement.x - body.x}px`;
      element.style.top = `${placement.y - body.y}px`;
      element.style.width = `${corner.width}px`;
      element.style.height = `${corner.height}px`;
      element.style.backgroundSize = `${corner.width}px ${corner.height}px`;
    }
  }
  const roundBox = required(root, "#bottom-round");
  const systemMenu = required(root, "#system-menu");
  const settingsMenu = required(root, "#settings-menu");
  const settingsPortraitStyle = root.querySelector<HTMLElement>("#settings-portrait-style");
  const soundSettingsMenu = required(root, "#sound-settings-menu");
  const musicSettingsMenu = required(root, "#music-settings-menu");
  const sidePanelTooltip = required(root, "#side-panel-tooltip");
  const recordMenu = required(root, "#record-menu");
  let recordBackupStatus = "";
  let recordBackupUi: SaveBackupUi;
  const quitConfirm = required(root, "#quit-confirm");
  const groupCommandMenu = required(root, "#group-command-menu");
  const renderOriginalDebug = mountOriginalDebugUi(root, controller, eventController.signal);
  installCapsLockTracker(eventController.signal);
  // `REMAKE-174` Caps Lock+1 範圍讀數只在兩鍵都按住時顯示（`0000:8448` 讀的是原始按鍵狀態）。
  let rangeReadoutDigitHeld = false;
  const releaseRangeReadout = (event?: KeyboardEvent) => {
    if (!event || event.code === "Digit1") rangeReadoutDigitHeld = false;
    controller.setDebugRangeReadoutHeld(
      rangeReadoutDigitHeld && event !== undefined && capsLockEngaged(event),
    );
  };
  window.addEventListener("keyup", (event) => {
    if (event.code === "Digit1" || event.code === "CapsLock" || event.key === "CapsLock") {
      releaseRangeReadout(event);
    }
  }, { signal: eventController.signal });
  window.addEventListener("blur", () => releaseRangeReadout(), { signal: eventController.signal });
  const retreatConfirm = required(root, "#retreat-confirm");
  const resultLayer = required(root, "#result-layer");
  const commandMenuPointer = required(root, "#command-menu-pointer");
  /**
   * 原生開選單前先把指標滑到第一行（`0000:566A` → `0000:57C5`），滑完才畫外框。
   * 瀏覽器不能移動宿主指標；若這次是鼠標／觸控開選單，虛擬手形滑走只會錯誤暗示真實
   * 指標也被移動，因此直接顯示選單。鍵盤／手把開啟且畫面內已有可用指標位置時，才由手形
   * 精靈保留這段原版節奏。
   */
  let commandMenuGliding = false;
  let commandMenuWasOpen = false;
  let lastScreenPointer: PointerPosition | undefined;
  let lastInputSource: "pointer" | "keyboard-or-gamepad" = "keyboard-or-gamepad";
  const menuPointerGlide = createMenuPointerGlide({
    screen,
    sprite: commandMenuPointer,
    frameMs: () => controller.isTestMode
      // 1 ms 會讓一個 60 Hz requestAnimationFrame 同步吞掉十多個原生步進，瀏覽器只合成
      // 最後一格，等同看不見「滑行」。測試模式沿用快轉節奏，但仍保留多個可見位置。
      ? NATIVE_GLIDE_FRAME_MS / 3.2
      : controller.presentationFast
        ? NATIVE_GLIDE_FRAME_MS / 3.2
        : NATIVE_GLIDE_FRAME_MS,
    onSettled: () => {
      commandMenuGliding = false;
      render();
    },
  });
  const trackScreenPointer = (event: PointerEvent) => {
    if (!(event.target as Element | null)?.closest("#logical-screen")) return;
    const bounds = screen.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    lastScreenPointer = {
      x: (event.clientX - bounds.left) * LOGICAL_SCREEN_WIDTH / bounds.width,
      y: (event.clientY - bounds.top) * LOGICAL_SCREEN_HEIGHT / bounds.height,
    };
  };
  /** 玩家在滑行途中操作時直接跳到終點：演出不能擋住輸入。 */
  const settleMenuPointerGlide = () => {
    if (commandMenuGliding) menuPointerGlide.settle();
  };
  const startCommandMenuGlide = (position: PointerPosition): boolean => {
    // 指標啟動時必須保留真實位置；鍵盤或手把啟動若沒有已知起點也直接開選單。
    if (lastInputSource === "pointer" || !lastScreenPointer) return false;
    return menuPointerGlide.start(lastScreenPointer, {
      x: position.x + NATIVE_MENU_POINTER_OFFSET.x,
      y: position.y + NATIVE_MENU_POINTER_OFFSET.y,
    });
  };
  // 收合動畫會讓選單比控制器狀態多留在 DOM 一小段時間；卸載時必須立刻結清，
  // 否則等待中的收尾回呼會作用在已被替換的畫面上。
  const animatedMenus = [
    actionMenu,
    objectivePanel,
    systemMenu,
    settingsMenu,
    soundSettingsMenu,
    musicSettingsMenu,
    recordMenu,
    quitConfirm,
    groupCommandMenu,
    retreatConfirm,
    dialogueSkipConfirm,
  ];
  let dialogueTimer: ProgramTimeout | undefined;
  let dialogueAdvanceTimer: ProgramTimeout | undefined;
  let activeDialogueKey = "";
  let dialogueFullText = "";
  let revealedCharacters = 0;
  let activeDialogueText: HTMLElement | undefined;
  let activeDialoguePortrait: HTMLElement | undefined;
  /** 逐字中途換肖像的那扇窗（SAY/0164 每念一段就 `HD` 一次）；沒有換肖像的頁面為空。 */
  let activeDialogueCueWindow: { slot: "upper" | "lower"; state: DialogueWindowState } | undefined;
  /** 上一次 `HD` 執行時窗內已畫出的字數；`render` 據此重畫同一張臉，不回到頁尾那張。 */
  let dialoguePortraitTyped = 0;
  /** 本頁 `DL` 等待之間換肖像的計時器（SAY/0074 龍王石像變色）；還在跑時本頁不讀輸入。 */
  let dialogueTimedPortraitTimer: ProgramTimeout | undefined;
  /** 本頁已經等過的 `DL` native tick；`render` 據此重畫同一張臉，不回到頁尾那張。 */
  let dialogueTimedPortraitTick = 0;
  /** 當前逐字所在的 `A/18` 面板；主操作要補完逐字時得先把它的展開跳到最後一格。 */
  let activeDialoguePanel: HTMLElement | undefined;
  /** 展開途中按下、待逐字開始才兌現的主操作；等同原版留在 DOS 鍵盤緩衝裡的那一下。 */
  let pendingDialogueFastForward = false;
  /** 本頁逐字是否已經起跑。只有還沒起跑的那一段才把主操作記到緩衝裡。 */
  let dialogueRevealStarted = false;
  /** `REMAKE-188` 本頁開頁時已有語音片段：整頁不提交「說話」逐字聲。 */
  let dialogueVoiced = false;
  /** `REMAKE-188` 自動翻頁：玩家在本頁按過主操作就取消，計時走程式時鐘、隨暫停凍結。 */
  let voiceAutoAdvanceTimer: ProgramTimeout | undefined;
  let voiceAutoAdvanceCancelled = false;
  // 肖像分層還沒解碼完時主操作只能被吃掉：那一段連字都還沒有，補完等於把整頁跳過去。
  // 窗體展開不走這條——展開中的主操作照樣是「補完本頁」，只是要先讓窗體到位。
  let activeDialoguePortraitReady = true;
  let feedbackTimer: ProgramTimeout | undefined;
  let activeFeedbackKey = "";
  let feedbackFullText = "";
  let feedbackRevealedCharacters = 0;
  let activeFeedbackText: HTMLElement | undefined;
  let activeFeedbackPortrait: HTMLElement | undefined;
  let activeFeedbackPortraitReady = true;
  let feedbackVoiced = false;
  let sidePanelHintTimer: ProgramTimeout | undefined;
  let sidePanelHintTarget: HTMLElement | undefined;
  const stopPortraitAnimations = startPortraitAnimations(
    root,
    controller.isTestMode,
    () => isProgramPaused() || controller.phase === "nextStage" || controller.phase === "quit",
    // `REMAKE-192`：有語音的頁面口型跟著語音有聲時段走，不跟逐字。
    () => audio.voice.speechActivity,
  );

  // `REMAKE-192` 說話的口型規則都在 `portrait.ts`；這裡只告訴它本頁是否由語音驅動。
  const stopSpeaking = stopPortraitSpeech;
  const startSpeaking = (portrait: HTMLElement | undefined, typing: boolean, voiced: boolean) =>
    beginPortraitSpeech(portrait, { typing, voiced });
  const drawSpeechGlyph = (portrait: HTMLElement | undefined, character: string, voiced: boolean) =>
    portraitSpeechGlyph(portrait, character, voiced && audio.voice.pageVoiced);
  // 換成高清（或退回原版）時重畫所有肖像；靜態表面由 `render` 重建。
  const stopPortraitPresentationRefresh = onPortraitPresentationChange(() => {
    refreshAnimatedPortraits(root);
    if (takePortraitHdFailureNotice()) controller.reportPortraitHdUnavailable();
    if (takeStoryHdFailureNotice()) controller.reportStoryHdUnavailable();
    render();
  });
  /** 貼上一扇對話窗的肖像與姓名牌；回傳這次是否換了一張臉。 */
  const showDialoguePortrait = (
    slot: "upper" | "lower",
    shown: Pick<DialogueWindowState, "portrait" | "speaker">,
    active: boolean,
  ): boolean => {
    const elements = dialogueWindows[slot];
    if (shown.portrait === undefined) {
      stopSpeaking(elements.portrait);
      elements.portrait.hidden = true;
      elements.portraitName.hidden = true;
      elements.portraitName.textContent = "";
      return false;
    }
    const previous = elements.portrait.dataset.portraitRecord;
    configureAnimatedPortrait(
      elements.portrait,
      shown.portrait,
      `${shown.speaker ?? "角色"}肖像`,
      `dialogue-${slot}`,
      `dialogue-portrait-${slot}`,
      battlePortraitShowsRedEyes(controller, shown.portrait),
    );
    void prepareAnimatedPortrait(elements.portrait).catch(() => undefined);
    elements.portrait.hidden = false;
    elements.portrait.dataset.testid = active
      ? "dialogue-portrait-composite"
      : `dialogue-portrait-composite-${slot}`;
    // Module 25 stories and module 29 battle dialogue each read their own
    // metadata table, and the two disagree on D/51's name.
    const entry = PORTRAIT_CATALOG[shown.portrait];
    const nativeName = controller.phase === "prebattleStory" ? entry.displayName : entry.battleDisplayName;
    paintNativeDomText(elements.portraitName, (
      controller.promotionDialogueActive ? shown.speaker : nativeName ?? shown.speaker
    )?.trim() ?? "");
    elements.portraitName.hidden = false;
    elements.portraitName.dataset.testid = active
      ? "dialogue-portrait-name"
      : `dialogue-portrait-name-${slot}`;
    if (!active) stopSpeaking(elements.portrait);
    return previous !== String(shown.portrait);
  };
  /**
   * 執行逐字途中輪到的 `HD`：換成已畫出 `typed` 個字時該在場的那張臉。換臉會把口型
   * 與發言狀態重設，所以還有字要畫時要重新開口。
   */
  const syncDialoguePortraitCue = (typed: number) => {
    dialoguePortraitTyped = typed;
    const cueWindow = activeDialogueCueWindow;
    if (!cueWindow) return;
    const swapped = showDialoguePortrait(
      cueWindow.slot,
      dialoguePortraitAfterTyping(cueWindow.state, typed),
      true,
    );
    // 有語音的頁面，換上來的臉即使逐字已經打完也要跟著語音說話（SAY/0164 逐詞換臉）。
    if (swapped && (typed < dialogueFullText.length || dialogueVoiced)) {
      startSpeaking(activeDialoguePortrait, typed < dialogueFullText.length, dialogueVoiced && audio.voice.pageVoiced);
    }
  };
  const stopTimedPortraitCues = () => {
    if (dialogueTimedPortraitTimer !== undefined) clearProgramTimeout(dialogueTimedPortraitTimer);
    dialogueTimedPortraitTimer = undefined;
    dialogueTimedPortraitTick = 0;
  };
  /**
   * 重放本頁在 `DL` 等待之間執行的 `HU`／`HD`。`D3B6` 等到計數器滿 n 才清零，每段等待
   * 都從上一段結束時起算，所以換臉落在頁首起算的累計 tick 上，重畫本身不順延下一次。
   * 計時走程式時鐘：全域暫停會停在當下那張臉。
   */
  const playTimedPortraitCues = (page: DialoguePage, key: string) => {
    stopTimedPortraitCues();
    const slots = (["upper", "lower"] as const).filter((slot) => page[slot]?.timedPortraitCues);
    const ticks = [...new Set(slots.flatMap((slot) => (page[slot]?.timedPortraitCues ?? []).map(({ tick }) => tick)))]
      .filter((tick) => tick > 0)
      .sort((left, right) => left - right);
    // 一個 native tick 是 10 ms；動畫加速只縮短等待，和逐字一樣按四分之一。
    const tickMilliseconds = controller.presentationFast ? 2.5 : 10;
    const startedAt = programNow();
    const schedule = (index: number) => {
      if (index >= ticks.length) {
        scheduleVoiceAutoAdvance(key);
        return;
      }
      dialogueTimedPortraitTimer = setProgramTimeout(() => {
        dialogueTimedPortraitTimer = undefined;
        if (activeDialogueKey !== key) return;
        dialogueTimedPortraitTick = ticks[index];
        for (const slot of slots) {
          const state = page[slot];
          if (!state) continue;
          showDialoguePortrait(slot, dialoguePortraitAfterTicks(state, dialogueTimedPortraitTick), page.activeSlot === slot);
        }
        schedule(index + 1);
      }, startedAt + ticks[index] * tickMilliseconds - programNow());
    };
    schedule(0);
  };
  const cancelVoiceAutoAdvance = () => {
    if (voiceAutoAdvanceTimer !== undefined) clearProgramTimeout(voiceAutoAdvanceTimer);
    voiceAutoAdvanceTimer = undefined;
  };
  const documentationOverlayOpen = () => root.ownerDocument.querySelector(".rn-overlay.is-open") !== null;
  /**
   * `REMAKE-188` 自動翻頁的全部前提：有語音頁、片段已播完、逐字已完成、`DL` 等待跑完、
   * 跳過確認框與復刻資料層都沒開，而且玩家沒有在本頁按過主操作。暫停由程式時鐘負責。
   */
  /** 測試模式下標出本頁逐字是否還在跑，讓驗收分辨「補完」與「推進」兩種主操作。 */
  const markDialogueTyping = (state: "pending" | "true" | "false") => {
    if (controller.isTestMode) dialogueLayer.dataset.typing = state;
  };
  const voiceAutoAdvanceReady = (key: string) => controller.voiceAutoAdvance
    && !voiceAutoAdvanceCancelled
    && dialogueVoiced
    && activeDialogueKey === key
    && audio.voice.pageClipEnded
    && dialogueFullText.length > 0
    && revealedCharacters >= dialogueFullText.length
    && dialogueTimedPortraitTimer === undefined
    && !controller.dialogueSkipConfirmOpen;
  const scheduleVoiceAutoAdvance = (key: string) => {
    if (voiceAutoAdvanceTimer !== undefined || !voiceAutoAdvanceReady(key)) return;
    voiceAutoAdvanceTimer = setProgramTimeout(() => {
      voiceAutoAdvanceTimer = undefined;
      if (!voiceAutoAdvanceReady(key)) return;
      // 復刻資料層開著時不翻頁；關上後下一輪檢查才推進。
      if (documentationOverlayOpen()) {
        scheduleVoiceAutoAdvance(key);
        return;
      }
      // 與玩家逐字完成後的主操作相同：推進到下一頁，不新增任何控制器入口。
      controller.advanceDialogue();
    }, VOICE_AUTO_ADVANCE_DELAY_MS);
  };
  const stopDialogueTimer = () => {
    if (dialogueTimer !== undefined) clearProgramTimeout(dialogueTimer);
    if (dialogueAdvanceTimer !== undefined) clearProgramTimeout(dialogueAdvanceTimer);
    dialogueTimer = undefined;
    dialogueAdvanceTimer = undefined;
  };
  const scheduleAutomaticDialogueAdvance = (key: string) => {
    if (!controller.promotionDialogueActive && !controller.groupCommandDialogueActive) return;
    // `REMAKE-189`：有語音的授職、集體命令頁等片段說完才自行推進；片段的結束回呼再排一次。
    if (dialogueVoiced && audio.voice.pageVoiced && !audio.voice.pageClipEnded) return;
    // 玩家補完逐字與逐字自然跑完都會走到這裡，重複排程會讓同一頁被推進兩次。
    if (dialogueAdvanceTimer !== undefined) clearProgramTimeout(dialogueAdvanceTimer);
    const delay = controller.groupCommandDialogueActive && controller.isTestMode
      ? 1_200
      : controller.isTestMode
        ? 100
        : controller.presentationFast
          ? 80
          : 160;
    dialogueAdvanceTimer = setProgramTimeout(() => {
      dialogueAdvanceTimer = undefined;
      if (
        activeDialogueKey === key
        && (controller.promotionDialogueActive || controller.groupCommandDialogueActive)
      ) {
        controller.advanceDialogue();
      }
    }, delay);
  };
  const revealDialogue = (
    fullText: string,
    key: string,
    target: HTMLElement,
    revealStart = 0,
    portrait?: HTMLElement,
    panel?: HTMLElement,
    cueWindow?: { slot: "upper" | "lower"; state: DialogueWindowState },
    voicePage?: DialoguePage,
  ) => {
    stopDialogueTimer();
    stopSpeaking(activeDialoguePortrait);
    // 推進到新的一頁：舊片段立刻淡出，不等新頁的窗體展開或肖像解碼。
    audio.voice.endPage();
    dialogueVoiced = false;
    cancelVoiceAutoAdvance();
    voiceAutoAdvanceCancelled = false;
    markDialogueTyping("pending");
    pendingDialogueFastForward = false;
    dialogueRevealStarted = false;
    activeDialogueKey = key;
    dialogueFullText = fullText;
    activeDialogueText = target;
    activeDialoguePortrait = portrait;
    activeDialoguePanel = panel;
    activeDialogueCueWindow = cueWindow?.state.portraitCues ? cueWindow : undefined;
    revealedCharacters = Math.max(0, Math.min(fullText.length, revealStart));
    dialoguePortraitTyped = revealedCharacters;
    renderNativeDialogueText(target, fullText.slice(0, revealedCharacters), fullText);
    const tick = () => {
      if (activeDialogueKey !== key || activeDialogueText !== target || revealedCharacters >= dialogueFullText.length) {
        // 換頁時 `revealDialogue` 已經把舊臉收聲；只有本頁打完時嘴巴才可能繼續跟著語音。
        if (activeDialogueKey === key) endPortraitTyping(activeDialoguePortrait);
        else stopSpeaking(activeDialoguePortrait);
        dialogueTimer = undefined;
        if (activeDialogueKey === key) {
          markDialogueTyping("false");
          scheduleAutomaticDialogueAdvance(key);
          if (dialogueVoiced) audio.voice.typingFinished();
          scheduleVoiceAutoAdvance(key);
        }
        return;
      }
      const character = dialogueFullText[revealedCharacters];
      syncDialoguePortraitCue(revealedCharacters);
      revealedCharacters += 1;
      renderNativeDialogueText(target, dialogueFullText.slice(0, revealedCharacters), dialogueFullText);
      // 有語音的頁面整頁不提交逐字聲；原版「說話」開關本身的含義不變。
      if (dialogueVoiced) audio.voice.glyphTyped(character);
      else if (/[^\x00-\x7f]/u.test(character)) audio.playSpeechCharacter(character);
      drawSpeechGlyph(activeDialoguePortrait, character, dialogueVoiced);
      const delay = controller.isTestMode ? 12 : controller.presentationFast ? 20 : 80;
      dialogueTimer = setProgramTimeout(tick, delay);
    };
    const begin = () => {
      if (activeDialogueKey !== key || activeDialogueText !== target) return;
      activeDialoguePortraitReady = true;
      dialogueRevealStarted = true;
      // 片段與逐字聲、口型同一時點開始；片段未就緒時這一頁就是無語音頁，不在頁中途補播。
      dialogueVoiced = voicePage !== undefined
        && audio.voice.beginPage(voicePage, () => {
          scheduleVoiceAutoAdvance(key);
          if (activeDialogueKey === key && revealedCharacters >= dialogueFullText.length) {
            scheduleAutomaticDialogueAdvance(key);
          }
        });
      markDialogueTyping("true");
      startSpeaking(activeDialoguePortrait, revealedCharacters < dialogueFullText.length, dialogueVoiced);
      tick();
      // 展開途中按下的主操作在這裡兌現。原版是 DOS 鍵盤緩衝：`WU` 不讀輸入，那一下留
      // 在緩衝區，等第一個字形的 8 tick 等待才被讀走並快進其餘。`tick()` 已經畫完第一
      // 個字，所以這裡補完剩下的就與原版同拍。
      if (pendingDialogueFastForward) {
        pendingDialogueFastForward = false;
        finishDialogueTyping();
      }
    };
    // 肖像解碼與窗體展開是兩道獨立的前置條件，只有肖像會把主操作整個吃掉：肖像沒到位
    // 時連逐字都還不能開始，也沒有「本頁」可以補完。窗體展開則收下那一下、跳完展開後
    // 由 `begin()` 兌現，所以玩家按下去仍然只補完本頁，不會白按一次。
    activeDialoguePortraitReady = portrait === undefined;
    const portraitReady = portrait
      ? prepareAnimatedPortrait(portrait).then(() => {
        if (activeDialogueKey === key && activeDialogueText === target) {
          activeDialoguePortraitReady = true;
        }
      })
      : undefined;
    // `WU`／`WD` 在 SAY 腳本裡是獨立命令，展開的 11 步跑完才輪到下一條 `text`，所以
    // 逐字要等窗體展開；同一個窗接著放下一頁時沒有展開動畫，這裡也就同步開始。
    const opening = panel && dialogueWindowOpenAnimation(panel)
      ? whenDialogueWindowOpened(panel)
      : undefined;
    const prerequisites = [portraitReady, opening].filter((pending) => pending !== undefined);
    if (prerequisites.length === 0) begin();
    else void Promise.all(prerequisites).then(begin).catch(() => {
      if (activeDialogueKey !== key || activeDialogueText !== target) return;
      activeDialoguePortraitReady = true;
      revealedCharacters = dialogueFullText.length;
      syncDialoguePortraitCue(revealedCharacters);
      renderNativeDialogueText(target, dialogueFullText);
      stopSpeaking(activeDialoguePortrait);
      markDialogueTyping("false");
      scheduleAutomaticDialogueAdvance(key);
    });
  };
  const finishDialogueTyping = (): boolean => {
    // `DL` 不讀輸入，其後的 `KY` 一進來就清掉主／次操作旗標：石像變色途中的按鍵既不
    // 縮短等待，也不會留到變色結束後兌現成翻頁。
    if (dialogueTimedPortraitTimer !== undefined) return true;
    if (!activeDialoguePortraitReady && activeDialogueText) return true;
    if (!dialogueFullText || !activeDialogueText || revealedCharacters >= dialogueFullText.length) return false;
    // 窗體還在展開、逐字也還沒起跑時字一個都還沒畫：把展開跳到最後一格，並把這一下記
    // 到 `begin()` 去兌現，而不是在這裡把整頁一次補完——原版的鍵盤緩衝也是等逐字開始
    // 才被讀走，第一個字仍會畫出來（口型因此至少動一次）。逐字已經起跑（含頁面不可見
    // 時由保險絲放行的那條路）就走原本的即時補完，否則這一下會沒人兌現。
    if (!dialogueRevealStarted
      && activeDialoguePanel
      && dialogueWindowOpenAnimation(activeDialoguePanel)) {
      finishDialogueWindowOpen(activeDialoguePanel);
      pendingDialogueFastForward = true;
      return true;
    }
    stopDialogueTimer();
    revealedCharacters = dialogueFullText.length;
    syncDialoguePortraitCue(revealedCharacters);
    renderNativeDialogueText(activeDialogueText, dialogueFullText);
    // 補完本頁不切斷語音，嘴巴也繼續跟著語音說完。
    endPortraitTyping(activeDialoguePortrait);
    if (controller.groupCommandDialogueActive) scheduleAutomaticDialogueAdvance(activeDialogueKey);
    // 補完本頁不切斷語音；還沒輪到 `startGlyph` 的片段此時開始。
    if (dialogueVoiced) audio.voice.typingFinished();
    markDialogueTyping("false");
    return true;
  };
  const stopFeedbackTimer = () => {
    if (feedbackTimer !== undefined) clearProgramTimeout(feedbackTimer);
    feedbackTimer = undefined;
  };
  const revealFeedback = (fullText: string, key: string, target: HTMLElement, portrait?: HTMLElement) => {
    stopFeedbackTimer();
    stopSpeaking(activeFeedbackPortrait);
    if (feedbackVoiced) audio.voice.endPage();
    feedbackVoiced = false;
    activeFeedbackKey = key;
    feedbackFullText = fullText;
    feedbackRevealedCharacters = 0;
    activeFeedbackText = target;
    activeFeedbackPortrait = portrait;
    renderNativeDialogueText(target, "", fullText);
    const tick = () => {
      if (activeFeedbackKey !== key || activeFeedbackText !== target || feedbackRevealedCharacters >= fullText.length) {
        if (activeFeedbackKey === key) endPortraitTyping(activeFeedbackPortrait);
        else stopSpeaking(activeFeedbackPortrait);
        feedbackTimer = undefined;
        return;
      }
      const character = fullText[feedbackRevealedCharacters];
      feedbackRevealedCharacters += 1;
      renderNativeDialogueText(target, fullText.slice(0, feedbackRevealedCharacters), fullText);
      if (!feedbackVoiced && /[^\x00-\x7f]/u.test(character)) audio.playSpeechCharacter(character);
      drawSpeechGlyph(activeFeedbackPortrait, character, feedbackVoiced);
      feedbackTimer = setProgramTimeout(tick, controller.isTestMode ? 12 : controller.presentationFast ? 20 : 80);
    };
    const begin = () => {
      if (activeFeedbackKey !== key || activeFeedbackText !== target) return;
      activeFeedbackPortraitReady = true;
      // `REMAKE-189`：妮雅的結果回饋與系統確認也有語音，與逐字同時開始；有語音就不放逐字聲。
      feedbackVoiced = audio.voice.beginLine(OUTCOME_FEEDBACK_PORTRAIT, fullText);
      startSpeaking(activeFeedbackPortrait, fullText.length > 0, feedbackVoiced);
      tick();
    };
    activeFeedbackPortraitReady = portrait === undefined;
    if (!portrait) begin();
    else void prepareAnimatedPortrait(portrait).then(begin).catch(() => {
      if (activeFeedbackKey !== key || activeFeedbackText !== target) return;
      activeFeedbackPortraitReady = true;
      feedbackRevealedCharacters = fullText.length;
      renderNativeDialogueText(target, fullText);
      stopSpeaking(activeFeedbackPortrait);
    });
  };
  const finishFeedbackTyping = (): boolean => {
    if (!activeFeedbackPortraitReady && activeFeedbackText) return true;
    if (!feedbackFullText || !activeFeedbackText || feedbackRevealedCharacters >= feedbackFullText.length) return false;
    stopFeedbackTimer();
    feedbackRevealedCharacters = feedbackFullText.length;
    renderNativeDialogueText(activeFeedbackText, feedbackFullText);
    endPortraitTyping(activeFeedbackPortrait);
    return true;
  };
  /**
   * 鍵盤確認鍵與手把 `A` 共用的主操作。逐字中的對白／結果文字先補完本頁，肖像解碼、
   * 窗體展開與 `DL` 變色期間的那一下也由這兩個函式吃掉或收下；都沒有可補完的內容才
   * 交給控制器。跳過確認框開著時直接交給控制器選取「是／否」。
   */
  const confirmAtCursor = () => {
    // 玩家先按下的主操作照常生效，並取消本頁的自動翻頁。
    voiceAutoAdvanceCancelled = true;
    cancelVoiceAutoAdvance();
    if (controller.dialogueSkipConfirmOpen
      || (!finishDialogueTyping() && !finishFeedbackTyping())) controller.primaryAtCursor();
  };

  const hideSidePanelHint = () => {
    if (sidePanelHintTimer !== undefined) clearProgramTimeout(sidePanelHintTimer);
    sidePanelHintTimer = undefined;
    sidePanelHintTarget = undefined;
    sidePanelTooltip.hidden = true;
    sidePanelTooltip.textContent = "";
    screen.dataset.sidePanelHint = "hidden";
  };
  const showSidePanelHint = (button: HTMLElement) => {
    if (screen.dataset.sidePanelHotspots !== "active" || button.offsetParent === null) return;
    sidePanelHintTarget = button;
    sidePanelTooltip.textContent = button.getAttribute("aria-label") ?? "";
    sidePanelTooltip.hidden = false;
    screen.dataset.sidePanelHint = "visible";
  };
  const scheduleSidePanelHint = (button: HTMLElement) => {
    hideSidePanelHint();
    sidePanelHintTarget = button;
    sidePanelHintTimer = setProgramTimeout(() => {
      sidePanelHintTimer = undefined;
      if (sidePanelHintTarget === button) showSidePanelHint(button);
    }, 450);
  };

  root.addEventListener("pointerover", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-side-panel-hotspot]");
    if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
    scheduleSidePanelHint(button);
  }, { signal: eventController.signal });
  root.addEventListener("pointerout", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-side-panel-hotspot]");
    if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
    if (sidePanelHintTarget === button) hideSidePanelHint();
  }, { signal: eventController.signal });
  root.addEventListener("focusin", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-side-panel-hotspot]");
    if (button) showSidePanelHint(button);
  }, { signal: eventController.signal });
  root.addEventListener("focusout", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-side-panel-hotspot]");
    if (button && sidePanelHintTarget === button) hideSidePanelHint();
  }, { signal: eventController.signal });

  /**
   * 小地圖指標工作階段。原版 `0000:263B` 只在主鍵按下時檢查指標是否落在小地圖上、
   * `0000:279F` 再把像素換成棋盤格；複刻沿用這條換算，另外加上「按住拖曳」[DD]：
   * 按下就把視口定到指針格，拖動期間視口連續跟隨，放開時才依原版語義把焦點放到
   * 視口中心（`commitMinimapPreview`）。
   *
   * 指標捕獲掛在 `#logical-screen` 而不是小地圖節點：每次 `emit()` 都用 `innerHTML`
   * 重建右欄，捕獲若掛在被換掉的節點上會跟著失效；掛在畫布的祖先上也讓 Phaser 在拖曳
   * 期間收不到指標事件，戰場邊緣捲動與格子懸停都不會被誤觸。
   */
  const MINIMAP_SELECTOR = "[data-testid=tactical-minimap]";
  const findMinimap = () => root.querySelector<HTMLElement>(MINIMAP_SELECTOR);
  const minimapCellAt = (minimap: HTMLElement, event: PointerEvent): Position => {
    const bounds = minimap.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(stage.width - 1, Math.floor((event.clientX - bounds.left) * stage.width / bounds.width))),
      y: Math.max(0, Math.min(stage.height - 1, Math.floor((event.clientY - bounds.top) * stage.height / bounds.height))),
    };
  };
  const syncMinimapPreview = (origin: Position | undefined) => {
    const preview = findMinimap()?.querySelector<HTMLElement>("[data-testid=minimap-preview]");
    if (!preview) return;
    if (!origin) {
      preview.hidden = true;
      return;
    }
    preview.hidden = false;
    preview.style.left = `${origin.x * 3}px`;
    preview.style.top = `${origin.y * 3}px`;
  };
  let minimapDragPointerId: number | undefined;
  const continueMinimapDrag = (event: PointerEvent) => {
    const minimap = findMinimap();
    if (!minimap) return;
    syncMinimapPreview(controller.dragMinimapViewport(minimapCellAt(minimap, event)));
  };
  const endMinimapDrag = (event: PointerEvent, commit: boolean) => {
    if (event.pointerId !== minimapDragPointerId) return;
    minimapDragPointerId = undefined;
    if (screen.hasPointerCapture(event.pointerId)) screen.releasePointerCapture(event.pointerId);
    if (commit) controller.commitMinimapPreview();
    else controller.clearMinimapPreview();
    syncMinimapPreview(undefined);
  };
  root.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || minimapDragPointerId !== undefined) return;
    const minimap = (event.target as Element).closest<HTMLElement>(MINIMAP_SELECTOR);
    if (!minimap) return;
    const origin = controller.dragMinimapViewport(minimapCellAt(minimap, event));
    if (!origin) return;
    minimapDragPointerId = event.pointerId;
    try {
      screen.setPointerCapture(event.pointerId);
    } catch {
      // 合成事件沒有活躍指標可捕獲；工作階段仍由 pointerId 追蹤到放開為止。
    }
    syncMinimapPreview(origin);
    // 沒有這一行，按住小地圖的 `<img>` 拖動會啟動瀏覽器自己的圖片拖放並取消指標事件。
    event.preventDefault();
  }, { signal: eventController.signal });
  window.addEventListener("pointerup", (event) => endMinimapDrag(event, true), { signal: eventController.signal });
  window.addEventListener("pointercancel", (event) => endMinimapDrag(event, false), { signal: eventController.signal });
  screen.addEventListener("lostpointercapture", (event) => endMinimapDrag(event, false), { signal: eventController.signal });

  root.addEventListener("click", (event) => {
    // 小地圖在指標放開時就已提交（見上方的工作階段）；隨後的 click 不得落到動作按鈕上。
    if ((event.target as Element).closest(MINIMAP_SELECTOR)) return;
    const button = (event.target as Element).closest<HTMLElement>("[data-action]");
    if (!button) {
      if ((event.target as Element).closest("#dialogue-layer")) {
        voiceAutoAdvanceCancelled = true;
        cancelVoiceAutoAdvance();
        if (!controller.dialogueSkipConfirmOpen && !finishDialogueTyping()) {
          controller.advanceDialogue();
        }
      } else if ((event.target as Element).closest("#result-layer")) {
        if (!finishFeedbackTyping()) controller.primaryAtCursor();
      }
      return;
    }
    if (recordBackupUi.handleClick(button)) return;
    if (button.matches("[data-side-panel-hotspot]")) hideSidePanelHint();
    if (button.dataset.settingsIndex !== undefined) {
      controller.selectSettingsMenuItem(Number(button.dataset.settingsIndex));
    }
    const action = button.dataset.action;
    if (action === "dialogue-skip-confirm") controller.confirmDialogueSkip();
    else if (action === "dialogue-skip-cancel") controller.cancelDialogueSkip();
    else if (action === "open-system-menu") controller.openSystemMenu();
    else if (action === "close-system-menu") controller.closeSystemMenu();
    else if (action === "system-settings") controller.openSettings();
    else if (action === "system-load") controller.openRecordMenu("load");
    else if (action === "system-save") controller.openRecordMenu("save");
    else if (action === "system-quit") controller.requestQuit();
    else if (action === "open-sound-settings") controller.openSoundSettings();
    else if (action === "close-sound-settings") controller.closeSoundSettings();
    else if (action === "toggle-sound-speech") controller.toggleSpeechSound();
    else if (action === "toggle-sound-movement") controller.toggleMovementSound();
    else if (action === "toggle-sound-combat") controller.toggleCombatSound();
    else if (action === "toggle-sound-key") controller.toggleKeySound();
    else if (action === "sound-effect-volume") {
      controller.setSoundEffectVolume(Number(button.dataset.soundEffectLevel));
    }
    else if (action === "voice-volume") controller.setVoiceVolume(Number(button.dataset.voiceLevel));
    else if (action === "portrait-style") controller.setPortraitStyle(button.dataset.portraitStyle === "hd" ? "hd" : "original");
    else if (action === "voice-auto-advance") {
      controller.setVoiceAutoAdvance(button.dataset.voiceAutoAdvance === "true");
    }
    else if (action === "open-music-settings") controller.openMusicSettings();
    else if (action === "close-music-settings") controller.closeMusicSettings();
    else if (action === "close-terrain-inspection") controller.closeTerrainInspection();
    else if (action === "music-volume") controller.setMusicVolume(Number(button.dataset.musicLevel));
    else if (action === "music-style") controller.setMusicStyle(button.dataset.musicStyle);
    else if (action === "record-slot") {
      controller.selectRecordMenuSlot(Number(button.dataset.recordIndex));
      controller.activateRecordMenuSelection();
    }
    else if (action === "record-page") {
      controller.moveRecordMenuPage(Number(button.dataset.recordPageDelta));
    }
    else if (action === "close-record-menu") controller.closeRecordMenu();
    else if (action === "quit-confirm") {
      if (!finishFeedbackTyping()) controller.confirmQuit();
    }
    else if (action === "quit-cancel") controller.cancelQuit();
    else if (action === "open-group-commands") controller.openGroupCommands();
    else if (action === "close-group-commands") controller.closeGroupCommands();
    else if (action === "all-rest") void controller.allRest();
    else if (action === "follow-leader") void controller.followLeader();
    else if (action === "free-action") void controller.freeAction();
    else if (action === "request-retreat") controller.requestRetreat();
    else if (action === "retreat-confirm") {
      if (!finishFeedbackTyping()) controller.confirmRetreat();
    }
    else if (action === "retreat-cancel") controller.cancelRetreat();
    else if (action === "objectives") controller.openObjectives();
    else if (action === "close-objectives") controller.closeObjectives();
    else if (action === "battle-presentation") controller.toggleBattlePresentation();
    else if (action === "toggle-grid") controller.toggleGrid();
    else if (action === "toggle-edge-scroll") controller.toggleEdgeScroll();
    else if (action === "toggle-portraits") controller.togglePortraits();
    else if (action === "toggle-ai-dialogue") controller.toggleAiDialogue();
    else if (action === "move") controller.chooseMove();
    else if (action === "attack") controller.chooseAttack();
    else if (action === "shoot") controller.chooseShoot();
    else if (action === "technique") controller.chooseTechnique();
    else if (action === "technique-action") {
      controller.selectTechnique(Number(button.dataset.techniqueIndex));
      controller.activateTechniqueSelection();
    }
    else if (action === "rest") controller.chooseRest();
    else if (action === "end-unit") controller.chooseEnd();
    else if (action === "undo-move") controller.chooseUndo();
    else if (action === "confirm-move") controller.confirmMove();
    else if (action === "cancel-move") controller.cancelMove();
    else if (action === "promotion-target") {
      controller.selectPromotionTarget(Number(button.dataset.promotionIndex));
      controller.confirmPromotion();
    }
    else if (action === "retry") {
      if (!finishFeedbackTyping()) controller.retry();
    }
    else if (action === "victory-continue") {
      if (!finishFeedbackTyping()) controller.continueAfterVictory();
    }
    else if (action === "save-yes") controller.showSaveSlots();
    else if (action === "save-no") controller.skipSave();
    else if (action === "save-slot") controller.selectSaveSlot(Number(button.dataset.slot));
    else if (action === "post-save-page") {
      controller.movePostSaveSlotPage(Number(button.dataset.postSavePageDelta));
    }
    else if (action === "overwrite-confirm") controller.confirmOverwrite();
    else if (action === "overwrite-cancel") controller.cancelOverwrite();
    else if (action === "start-stage49-ending") controller.beginStage49Ending();
  }, { signal: eventController.signal });

  root.addEventListener("wheel", (event) => {
    if (controller.actionMode !== "shotRoute" || event.deltaY === 0) return;
    event.preventDefault();
    controller.cycleMagicArcherRoute(event.deltaY > 0 ? 1 : -1);
  }, { signal: eventController.signal, passive: false });

  root.addEventListener("pointermove", (event) => {
    trackScreenPointer(event);
    if (minimapDragPointerId !== undefined) {
      if (event.pointerId === minimapDragPointerId) continueMinimapDrag(event);
      return;
    }
    const recordBackupButton = (event.target as Element).closest<HTMLElement>(
      "[data-action^=record-backup], [data-action^=record-delete]",
    );
    if (recordBackupButton && recordBackupUi.handlePointerOver(recordBackupButton)) return;
    const command = (event.target as Element).closest<HTMLElement>("[data-command-index]");
    if (command) controller.selectCommand(Number(command.dataset.commandIndex));
    const technique = (event.target as Element).closest<HTMLElement>("[data-technique-index]");
    if (technique) controller.selectTechnique(Number(technique.dataset.techniqueIndex));
    const groupCommand = (event.target as Element).closest<HTMLElement>("[data-group-command-index]");
    if (groupCommand) controller.selectGroupCommand(Number(groupCommand.dataset.groupCommandIndex));
    const retreatChoice = (event.target as Element).closest<HTMLElement>("[data-retreat-index]");
    if (retreatChoice) controller.selectRetreatChoice(Number(retreatChoice.dataset.retreatIndex));
    const systemCommand = (event.target as Element).closest<HTMLElement>("[data-system-index]");
    if (systemCommand) controller.selectSystemMenuCommand(Number(systemCommand.dataset.systemIndex));
    const settingsCommand = (event.target as Element).closest<HTMLElement>("[data-settings-index]");
    if (settingsCommand) controller.selectSettingsMenuItem(Number(settingsCommand.dataset.settingsIndex));
    const recordSlot = (event.target as Element).closest<HTMLElement>("[data-record-index]");
    if (recordSlot) controller.selectRecordMenuSlot(Number(recordSlot.dataset.recordIndex));
    const quitChoice = (event.target as Element).closest<HTMLElement>("[data-quit-index]");
    if (quitChoice) controller.selectQuitChoice(Number(quitChoice.dataset.quitIndex));
    const dialogueSkipChoice = (event.target as Element).closest<HTMLElement>("[data-dialogue-skip-index]");
    if (dialogueSkipChoice) {
      controller.selectDialogueSkipChoice(Number(dialogueSkipChoice.dataset.dialogueSkipIndex));
    }
    const savePromptChoice = (event.target as Element).closest<HTMLElement>("[data-save-prompt-index]");
    if (savePromptChoice) {
      controller.selectSavePromptChoice(Number(savePromptChoice.dataset.savePromptIndex));
    }
    const postSaveSlot = (event.target as Element).closest<HTMLElement>("[data-post-save-index]");
    if (postSaveSlot) controller.selectPostSaveSlot(Number(postSaveSlot.dataset.postSaveIndex));
    const promotionTarget = (event.target as Element).closest<HTMLElement>("[data-promotion-index]");
    if (promotionTarget) {
      controller.selectPromotionTarget(Number(promotionTarget.dataset.promotionIndex));
      promotionLayer.dataset.pointerDetails = "true";
    }
    const minimap = (event.target as Element).closest<HTMLElement>(MINIMAP_SELECTOR);
    if (!minimap) {
      if (controller.minimapPreviewOrigin) controller.clearMinimapPreview();
      return;
    }
    const origin = controller.previewMinimapCell(minimapCellAt(minimap, event));
    if (origin) syncMinimapPreview(origin);
  }, { signal: eventController.signal });

  root.addEventListener("pointerout", (event) => {
    // 捕獲切換會對舊目標補一個 pointerout；拖曳中的白框由工作階段自己收尾。
    if (minimapDragPointerId !== undefined) return;
    const minimap = (event.target as Element).closest<HTMLElement>(MINIMAP_SELECTOR);
    if (!minimap || (event.relatedTarget instanceof Node && minimap.contains(event.relatedTarget))) return;
    controller.clearMinimapPreview();
    syncMinimapPreview(undefined);
  }, { signal: eventController.signal });

  /**
   * The battlefield canvas answers its own right press through Phaser's
   * `pointerdown`, so the document-level fallback below must skip it. Testing the
   * canvas against `contextmenu`'s own target is not enough: the press has
   * already run one cancel by then, and if that cancel rendered a menu under the
   * cursor, `contextmenu` reports the fresh button instead of the canvas and the
   * fallback cancels a second level. Latching the target at press time keeps one
   * physical right-click worth exactly one cancel wherever the menu lands.
  */
  let rightPressStartedOnCanvas = false;
  let rightPressHandledByRecordBackup = false;
  root.addEventListener("pointerdown", (event) => {
    trackScreenPointer(event);
    lastInputSource = "pointer";
    settleMenuPointerGlide();
    rightPressHandledByRecordBackup = false;
    if (event.button !== 2) return;
    if (recordBackupUi.cancel()) {
      rightPressHandledByRecordBackup = true;
      rightPressStartedOnCanvas = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    rightPressStartedOnCanvas = event.target instanceof HTMLCanvasElement;
  }, { capture: true, signal: eventController.signal });

  root.addEventListener("contextmenu", (event) => {
    if (!(event.target as Element).closest("#logical-screen")) return;
    event.preventDefault();
    const handledByRecordBackup = rightPressHandledByRecordBackup;
    rightPressHandledByRecordBackup = false;
    if (handledByRecordBackup) return;
    const handledByCanvas = rightPressStartedOnCanvas;
    rightPressStartedOnCanvas = false;
    if (recordBackupUi.cancel()) return;
    if (!handledByCanvas) void controller.rightClickAction();
  }, { signal: eventController.signal });

  window.addEventListener("keydown", (event) => {
    lastInputSource = "keyboard-or-gamepad";
    settleMenuPointerGlide();
    if (recordBackupUi.handleKeyDown(event)) return;
    // `REMAKE-174`：開關開啟且 Caps Lock 開著時，原版Debug熱鍵先於一般鍵位（待機、選格與轉職選擇，
    // 見 `original-debug-hosts.ts`）。其他狀態字母與數字鍵照常走平常的意思，F 鍵只提示
    // （`isOriginalDebugFunctionKey`）。
    const debugKey = controller.originalDebugActive ? originalDebugHotkey(event) : undefined;
    // 按住不放的自動重複不再觸發一次除錯，但 F 鍵仍不能落回集體命令或瀏覽器的 F5。
    if (debugKey && event.repeat && isOriginalDebugFunctionKey(event)) {
      event.preventDefault();
      return;
    }
    const debugHotkey = event.repeat ? undefined : debugKey;
    if (debugHotkey === "rangeReadout" && controller.phase === "player") {
      rangeReadoutDigitHeld = true;
      controller.setDebugRangeReadoutHeld(true);
      event.preventDefault();
      return;
    }
    if (debugHotkey && controller.runOriginalDebugHotkey(debugHotkey)) {
      event.preventDefault();
      return;
    }
    if (debugHotkey && isOriginalDebugFunctionKey(event)) {
      event.preventDefault();
      controller.noteOriginalDebugHotkeyUnavailable();
      return;
    }
    const key = event.key;
    const lower = key.toLowerCase();
    const focusedHotspot = document.activeElement instanceof HTMLButtonElement
      && document.activeElement.matches("[data-side-panel-hotspot]")
      ? document.activeElement
      : undefined;
    if (focusedHotspot && focusedHotspot.offsetParent !== null && (key === "Enter" || key === " ")) {
      event.preventDefault();
      if (!event.repeat) focusedHotspot.click();
      return;
    }
    if (focusedHotspot && key === "Tab") return;
    const delta = keyboardDirection(key);
    const routeCycle = controller.actionMode === "shotRoute"
      && (lower === "q" || lower === "e");
    const handled = Boolean(delta)
      || isKeyboardConfirm(key)
      || isKeyboardCancel(key)
      || ["Tab", "F1", "F2", "F3", "F4"].includes(key)
      || lower === "e"
      || lower === "g"
      || routeCycle
      || lower === "m"
      || lower === "o";
    if (handled) event.preventDefault();
    if (delta) controller.moveCursor(delta);
    else if (event.repeat) return;
    else if (routeCycle) controller.cycleMagicArcherRoute(lower === "q" ? -1 : 1);
    else if (isKeyboardConfirm(key)) confirmAtCursor();
    else if (isKeyboardCancel(key)) {
      const cancelled = controller.secondaryAction();
      if (!cancelled && key === "Escape") controller.systemAction();
    }
    else if (key === "Tab") void controller.focusNextUnactedAlly();
    else if (lower === "g") {
      if (controller.groupCommandOpen) controller.closeGroupCommands();
      else controller.openGroupCommands();
    }
    else if (key === "F1") void controller.allRest();
    else if (key === "F2") void controller.followLeader();
    else if (key === "F3") void controller.freeAction();
    else if (key === "F4") controller.requestRetreat();
    else if (lower === "e") controller.openSoundSettings();
    else if (lower === "m") controller.openMusicSettings();
    else if (lower === "o") controller.objectiveOpen ? controller.closeObjectives() : controller.openObjectives();
  }, { signal: eventController.signal });

  const renderStoryBackground = (page: DialoguePage | undefined) => {
    // Module 29 can invoke the same PP background renderer from an in-battle
    // opening story (stage 12 / SAY 30 uses BK/14). An explicit page background
    // therefore takes precedence over the phase label.
    storyBackground.hidden = controller.phase !== "prebattleStory"
      && page?.source.backgroundId === undefined;
    const source = page?.source.backgroundId === undefined
      ? defaultStoryBackgroundSource
      : stageAssets?.storyBackgrounds?.[page.source.backgroundId] ?? defaultStoryBackgroundSource;
    storyBackground.style.setProperty(
      "--story-illustration",
      `url("${stagedRenderAssetSource(source)}")`,
    );
    storyBackground.style.setProperty("--story-illustration-source", source);
    if (page?.source.backgroundId === undefined) delete storyBackground.dataset.backgroundId;
    else storyBackground.dataset.backgroundId = String(page.source.backgroundId);
    // `REMAKE-196`：選了高清而這張插圖有高清版時，改成鋪滿整個畫面的待機循環；底紋與
    // `(160,80)` 的原版插圖都被它蓋住。插圖不顯示時連同視訊一起拆掉。
    storyHdLayer.show(storyBackground.hidden ? undefined : activeStoryHd(source));
  };

  /**
   * 一扇 `A/18` 窗體收完後的收尾。
   *
   * 刻意不重跑整個 `render()`：那會連側欄一起重建，把小地圖預覽這類由指標事件直接
   * 寫進 DOM 的狀態一起洗掉，而收合結束的時點與玩家的指標動作無關。
   */
  const settleDialogueSlot = (slot: "upper" | "lower") => {
    const page = controller.currentDialogue;
    // 腳本沒再給這個槽內容就連肖像方框一起收起——原版是 `CU` 收完窗體才輪到 `PU`。
    if (page?.[slot] === undefined) dialogueWindows[slot].box.hidden = true;
    if (page !== undefined) return;
    if (isDialogueWindowClosing(dialogueWindows.upper.copy)
      || isDialogueWindowClosing(dialogueWindows.lower.copy)) return;
    // 整段對話結束、最後一扇窗也收完了：原版要到這時才由 `ED` 還原畫面。
    delete dialogueLayer.dataset.dialogueClosing;
    dialogueLayer.classList.remove("promotion-dialogue");
    dialogueLayer.classList.remove("group-command-dialogue");
    dialogueLayer.classList.remove("ai-technique-dialogue");
    delete dialogueLayer.dataset.actionId;
    delete dialogueLayer.dataset.effectCenter;
    dialogueLayer.hidden = true;
    renderStoryBackground(undefined);
  };
  const settleDialogueWindow = {
    upper: () => settleDialogueSlot("upper"),
    lower: () => settleDialogueSlot("lower"),
  } as const;

  const render = () => {
    screen.dataset.phase = controller.phase;
    screen.dataset.actionMode = controller.actionMode;
    round.textContent = `第 ${controller.battle.displayRound} 回合`;
    // REMAKE-110: 原版回合框只有三个字符的位置，所以倒数不写进框里，改为整框进入
    // 警告态；具体剩余回合数由信息栏和胜负条件面板承担。
    roundBox.dataset.roundLimitWarning = String(controller.battle.roundLimitWarningActive);
    const selectedUnitContext = renderSelectedUnitContext(controller);
    const selectedRoute = controller.selectedMagicArcherRoute;
    const routeTarget = controller.magicArcherRouteTarget;
    const routePickerVisible = controller.actionMode === "shotRoute"
      && selectedRoute !== undefined
      && routeTarget !== undefined;
    const iceCastPreview = controller.iceCastPreview;
    if (routePickerVisible) {
      const collateralCount = selectedRoute.affectedUnitIds
        .filter((id) => id !== routeTarget.id).length;
      status.dataset.routeIndex = String(controller.magicArcherRouteIndex);
      status.dataset.routeCount = String(controller.magicArcherRouteOptions.length);
      status.innerHTML = skillCastHint("shot-route-summary", [
        // 原版Debug的 VIRT 共用魔弓的路線選擇；它的線上受傷者是目標那一方，不一定是敵軍。
        ...(isVirtActionId(controller.selectedActionId)
          ? [
            `路線 ${controller.magicArcherRouteIndex + 1}/${controller.magicArcherRouteOptions.length}`,
            `沿線同一方 ${collateralCount}`,
            "滾輪切換",
            "點目標施放",
          ]
          : [
            `箭道 ${controller.magicArcherRouteIndex + 1}/${controller.magicArcherRouteOptions.length}`,
            `副目標 ${collateralCount}`,
            "滾輪切換",
            "點目標發射",
          ]),
      ]);
    } else if (iceCastPreview) {
      delete status.dataset.routeIndex;
      delete status.dataset.routeCount;
      status.innerHTML = skillCastHint("ice-cast-summary", [
        BATTLE_ACTION_DEFINITIONS[iceCastPreview.actionId].label,
        `<b class="ice-cast-freeze">藍格冰封</b>`,
        // REMAKE-216 原版冰雪沒有只推不冰的外圈。
        ...(iceCastPreview.displacementRingCells.length > 0
          ? [`<b class="ice-cast-displace">黃圈只推開</b>`]
          : []),
        "點範圍內施展",
        "右鍵取消",
      ], controller.statusMessage);
    } else {
      delete status.dataset.routeIndex;
      delete status.dataset.routeCount;
      if (selectedUnitContext && !controller.originalDebugNoticeShown) status.innerHTML = selectedUnitContext;
      else status.textContent = controller.statusMessage;
    }
    const actionMenuVisible = controller.phase === "player"
      && (controller.actionMode === "actionMenu" || controller.actionMode === "techniqueMenu");
    if (actionMenuVisible && !commandMenuWasOpen) {
      commandMenuGliding = startCommandMenuGlide(controller.commandMenuPosition);
    } else if (!actionMenuVisible && commandMenuGliding) {
      menuPointerGlide.cancel();
      commandMenuGliding = false;
    }
    commandMenuWasOpen = actionMenuVisible;
    if (setMenuOpen(actionMenu, actionMenuVisible && !commandMenuGliding)) {
      const position = controller.commandMenuPosition;
      actionMenu.style.left = `${position.x}px`;
      actionMenu.style.top = `${position.y}px`;
      if (controller.actionMode === "techniqueMenu") {
        actionMenu.dataset.kind = "technique";
        actionMenu.style.height = `${controller.techniqueActions.length * 24 + 28}px`;
        actionMenu.setAttribute(
          "aria-label",
          `選擇${controller.selectedUnit?.className ?? "單位"}技術`,
        );
        actionMenu.innerHTML = controller.techniqueActions.map((actionId, index) => {
          const selected = index === controller.techniqueIndex;
          return `<button type="button" role="menuitem" data-action="technique-action"
            data-technique-index="${index}" data-testid="technique-${actionId}"
            class="${selected ? "is-selected" : ""}" aria-current="${selected ? "true" : "false"}"><span class="native-command-label">${BATTLE_ACTION_DEFINITIONS[actionId].label}</span></button>`;
        }).join("");
        paintNativeCommandLabels(actionMenu);
      } else {
        actionMenu.dataset.kind = controller.commandMenuKind;
        actionMenu.style.height = `${controller.unitCommands.length * 24 + 28}px`;
        actionMenu.setAttribute(
          "aria-label",
          controller.commandMenuKind === "initial"
            ? "選擇單位行動"
            : controller.commandMenuKind === "extraMove"
              ? "選擇飛龍騎士攻擊後移動或放棄"
              : controller.commandMenuKind === "extraMoveConfirm"
                ? "確認飛龍騎士攻擊後移動"
                : controller.commandMenuKind === "moveConfirm"
                  ? "確認移動"
                  : "選擇移動後行動",
        );
        actionMenu.innerHTML = controller.unitCommands.map((command, index) => {
          const action = UNIT_COMMAND_ACTIONS[command.id];
          const selected = index === controller.commandIndex;
          return `<button type="button" role="menuitem" data-action="${action}" data-command-index="${index}" data-testid="unit-command-${command.id}" class="${selected ? "is-selected" : ""}" aria-current="${selected ? "true" : "false"}"><span class="native-command-label">${command.label}</span></button>`;
        }).join("");
        paintNativeCommandLabels(actionMenu);
      }
    }
    const promotionUnit = controller.promotionChoiceVisible ? controller.promotionUnit : undefined;
    promotionLayer.hidden = !promotionUnit;
    promotionLayer.dataset.debugAbove = String(controller.originalDebugAbovePromotion);
    if (promotionUnit) {
      const currentStats = controller.battle.statsFor(promotionUnit);
      const promotionDisplayName = unitDisplayName(promotionUnit);
      const promotionTitle = usesClassIdentity(promotionUnit)
        ? `${promotionUnit.className}轉職`
        : `${promotionDisplayName}・${promotionUnit.className}轉職`;
      const actionLabels = {
        ordinary: "普通攻擊",
        shooting: "普通攻擊／射擊方向",
        technique: "普通攻擊／技術方向",
        special_runtime: "特殊行動",
      } as const;
      const delta = (next: number, current: number) => {
        const change = next - current;
        return change === 0 ? "±0" : change > 0 ? `+${change}` : String(change);
      };
      const options = controller.promotionTargets.map((target, index) => {
        const definition = classDefinition(target.id);
        const stats = classStatsFor({ classId: target.id, experience: 0 });
        const traits = classTraitsFor(target.id);
        const traitLabel = traits
          .map((trait) => `${trait.shortDescription}：${trait.description}`)
          .join("；");
        const selected = index === controller.promotionSelectionIndex;
        const imageUrl = promotionImageByClass[target.id]
          ?? allyMapUnitAsset(target.id)
          ?? TECHNIQUE_LAB_UNIT_ASSETS[target.id].ally;
        const figureOffsetX = mapUnitVisualOffset(target.id, 1);
        const optionLabel = [
          `${index + 1}．${definition.nativeName}`,
          actionLabels[definition.actionCategory],
          ...(traitLabel ? [`特性 ${traitLabel}`] : []),
          `等級 ${stats.level}`,
          `攻擊 ${stats.attack}（${delta(stats.attack, currentStats.attack)}）`,
          `防禦 ${stats.defense}（${delta(stats.defense, currentStats.defense)}）`,
          `生命上限 ${stats.maxLife}（${delta(stats.maxLife, currentStats.maxLife)}）`,
          `移動 ${stats.movement}（${delta(stats.movement, currentStats.movement)}）`,
        ].join("，");
        return `<button type="button" class="promotion-option ${selected ? "is-selected" : ""}"
          data-action="promotion-target" data-promotion-index="${index}"
          data-testid="promotion-target-${target.id}" role="menuitem"
          aria-label="${optionLabel}" aria-current="${selected}">
          ${imageUrl
            ? `<span class="promotion-art-slot" aria-hidden="true"
                style="--map-unit-offset-x:${figureOffsetX}px">
                <img class="promotion-art" src="${stagedRenderAssetSource(imageUrl)}"
                  data-source-url="${imageUrl}" data-source-resource="A/0002"
                  alt="" data-testid="promotion-image-${target.id}" />
              </span>`
            : `<span class="promotion-art-missing" aria-hidden="true">${definition.nativeName}</span>`}
          <span class="promotion-option-details" role="tooltip"
            data-testid="promotion-details-${target.id}">
            <strong>${index + 1}．${definition.nativeName}</strong>
            <span class="promotion-action">${actionLabels[definition.actionCategory]}</span>
            ${traitLabel ? `<span class="promotion-trait">特性　${traitLabel}</span>` : ""}
            <span>目前　等級 ${currentStats.level}　攻 ${currentStats.attack}　防 ${currentStats.defense}　生命 ${promotionUnit.life}/${currentStats.maxLife}　移動 ${currentStats.movement}</span>
            <span>轉職後　等級 ${stats.level}　攻 ${stats.attack}（${delta(stats.attack, currentStats.attack)}）　防 ${stats.defense}（${delta(stats.defense, currentStats.defense)}）</span>
            <span>生命上限 ${stats.maxLife}（${delta(stats.maxLife, currentStats.maxLife)}）　移動 ${stats.movement}（${delta(stats.movement, currentStats.movement)}）</span>
          </span>
        </button>`;
      }).join("");
      const promotionFrameUrl = ASSETS.promotionMenu.frame;
      promotionLayer.innerHTML = `<div class="promotion-native-menu" data-testid="promotion-native-menu"
          data-source-address="0000:0794" data-source-resource="A/0006">
        <img class="promotion-native-frame" src="${stagedRenderAssetSource(promotionFrameUrl)}"
          data-source-url="${promotionFrameUrl}" alt="" aria-hidden="true"
          data-testid="promotion-native-frame" />
        <div class="promotion-options" role="menu" aria-label="${promotionTitle}：${promotionDisplayName}的轉職候選">${options}</div>
      </div>`;
    } else {
      delete promotionLayer.dataset.pointerDetails;
      promotionLayer.replaceChildren();
    }
    setMenuOpen(objectivePanel, controller.objectiveOpen);
    if (setMenuOpen(systemMenu, controller.systemMenuOpen)) {
      systemMenu.innerHTML = controller.systemCommands.map((command, index) => {
        const action = command.id === "settings"
          ? "system-settings"
          : command.id === "objectives"
            ? "objectives"
            : `system-${command.id}`;
        const selected = index === controller.systemMenuIndex;
        return `<button type="button" role="menuitem" data-action="${action}" data-system-index="${index}" data-testid="system-command-${command.id}" class="${selected ? "is-selected" : ""}" aria-current="${selected ? "true" : "false"}"><span class="native-command-label">${command.label}</span></button>`;
      }).join("");
      paintNativeCommandLabels(systemMenu);
    }
    if (setMenuOpen(settingsMenu, controller.settingsOpen)) {
      const settings = [
        {
          label: "人物圖像",
          enabled: controller.portraitsEnabled,
          action: "toggle-portraits",
          testId: "portraits-button",
        },
        {
          label: "戰鬥動畫",
          enabled: controller.battlePresentation === "full",
          action: "battle-presentation",
          testId: "presentation-button",
        },
        {
          label: "地圖方格",
          enabled: controller.gridEnabled,
          action: "toggle-grid",
          testId: "grid-button",
        },
        {
          label: "地圖捲動",
          enabled: controller.edgeScrollEnabled,
          action: "toggle-edge-scroll",
          testId: "edge-scroll-button",
        },
        {
          label: "ＡＩ對話",
          enabled: controller.aiDialogueEnabled,
          action: "toggle-ai-dialogue",
          testId: "ai-dialogue-button",
        },
      ] as const;
      settingsMenu.innerHTML = `
        <h2 data-native-text>子 選 單</h2>
        <div class="native-settings-list">
          ${settings.map((setting, index) => {
            const selected = index === controller.settingsMenuIndex;
            return `<button type="button" role="menuitemcheckbox" data-action="${setting.action}"
              data-settings-index="${index}" data-testid="${setting.testId}"
              class="${selected ? "is-selected" : ""}" aria-current="${selected ? "true" : "false"}"
              aria-checked="${setting.enabled}"><span class="native-settings-label"
                data-native-text>${setting.label}</span><span
                class="native-settings-state" data-native-text>${setting.enabled ? "ON" : "OFF"}</span></button>`;
          }).join("")}
        </div>`;
      paintNativeDomTextIn(settingsMenu);
    }
    // `REMAKE-193`：子選單本身維持原版五項；「肖像風格」是貼在它下方的復刻列，隨它開闔。
    if (settingsPortraitStyle && setMenuOpen(settingsPortraitStyle, controller.settingsOpen)) {
      for (const button of settingsPortraitStyle.querySelectorAll<HTMLButtonElement>("[data-portrait-style]")) {
        button.setAttribute("aria-checked", String(button.dataset.portraitStyle === controller.portraitStyle));
      }
      settingsPortraitStyle.classList.toggle(
        "is-selected",
        controller.settingsMenuIndex === SETTINGS_PORTRAIT_STYLE_INDEX,
      );
    }
    setMenuOpen(soundSettingsMenu, controller.soundSettingsOpen);
    setMenuOpen(musicSettingsMenu, controller.musicSettingsOpen);
    if (setMenuOpen(recordMenu, controller.recordMenuMode !== undefined)) {
      const mode = controller.recordMenuMode;
      recordMenu.innerHTML = renderRecordPanel(controller, {
        title: mode === "save" ? "儲存遊戲進度" : "讀取遊戲進度",
        selectedIndex: controller.recordMenuIndex,
        slotAction: "record-slot",
        pageAction: "record-page",
        pageDeltaAttribute: "data-record-page-delta",
        slotTestIdPrefix: "record-slot",
        pageTestIdPrefix: "record",
        slotAttributes: (index) => `data-record-index="${index}"`,
        disableEmptySlots: mode === "load",
        cancelAction: "close-record-menu",
        showBackupTools: true,
        status: controller.recordSaveNotice || recordBackupStatus,
      });
    }
    if (setMenuOpen(quitConfirm, controller.quitConfirmOpen)) {
      paintNativeCommandLabels(quitConfirm);
      for (const button of quitConfirm.querySelectorAll<HTMLButtonElement>("[data-quit-index]")) {
        const selected = Number(button.dataset.quitIndex) === controller.quitConfirmIndex;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-current", String(selected));
      }
    }
    renderOriginalDebug();
    if (setMenuOpen(groupCommandMenu, controller.groupCommandOpen)) {
      groupCommandMenu.innerHTML = controller.groupCommands.map((command, index) => {
        const action = command.id === "allRest"
          ? "all-rest"
          : command.id === "followLeader"
            ? "follow-leader"
            : command.id === "freeAction"
              ? "free-action"
              : "request-retreat";
        const selected = index === controller.groupCommandIndex;
        const disabled = command.id === "followLeader" && !controller.followLeaderAvailable;
        return `<button type="button" role="menuitem" data-action="${action}" data-group-command-index="${index}" data-testid="group-command-${command.id}" class="${selected ? "is-selected" : ""}" aria-current="${selected ? "true" : "false"}" ${disabled ? "disabled" : ""}><span class="native-command-label">${command.label}</span></button>`;
      }).join("");
      paintNativeCommandLabels(groupCommandMenu);
    }
    if (setMenuOpen(retreatConfirm, controller.retreatConfirmOpen)) {
      paintNativeCommandLabels(retreatConfirm);
      for (const button of retreatConfirm.querySelectorAll<HTMLButtonElement>("[data-retreat-index]")) {
        const selected = Number(button.dataset.retreatIndex) === controller.retreatConfirmIndex;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-current", String(selected));
      }
    }
    if (setMenuOpen(dialogueSkipConfirm, controller.dialogueSkipConfirmOpen)) {
      paintNativeCommandLabels(dialogueSkipConfirm);
      for (const button of dialogueSkipConfirm.querySelectorAll<HTMLButtonElement>(
        "[data-dialogue-skip-index]",
      )) {
        const selected = Number(button.dataset.dialogueSkipIndex)
          === controller.dialogueSkipConfirmIndex;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-current", String(selected));
      }
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-music-level]")) {
      const selected = Number(button.dataset.musicLevel) === controller.musicVolume;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-music-style]")) {
      const selected = button.dataset.musicStyle === controller.musicStyle;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-voice-level]")) {
      const selected = Number(button.dataset.voiceLevel) === controller.voiceVolume;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-voice-auto-advance]")) {
      const selected = (button.dataset.voiceAutoAdvance === "true") === controller.voiceAutoAdvance;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
      // 語音為「關」時自動翻頁沒有作用，整列置灰；偏好本身保留。
      button.disabled = controller.voiceVolume === 0;
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-sound-effect-level]")) {
      const selected = Number(button.dataset.soundEffectLevel) === controller.soundEffectVolume;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
    }
    const soundButtons = [
      ["sound-speech-button", "說話", controller.speechEnabled],
      ["sound-movement-button", "移動", controller.movementSoundEnabled],
      ["sound-combat-button", "戰鬥", controller.combatSoundEnabled],
      ["sound-key-button", "按鍵", controller.keySoundEnabled],
    ] as const;
    for (const [testId, label, enabled] of soundButtons) {
      const button = root.querySelector<HTMLButtonElement>(`[data-testid=${testId}]`);
      if (!button) continue;
      button.textContent = `${label} ${enabled ? "開" : "關"}`;
      button.setAttribute("aria-pressed", String(enabled));
    }
    for (const action of ["objectives", "open-group-commands", "battle-presentation", "all-rest"]) {
      const button = root.querySelector<HTMLButtonElement>(`[data-action=${action}]`);
      if (button) button.disabled = controller.inputLocked;
    }

    const focus = controller.portraitsEnabled ? controller.describeFocus() : undefined;
    const terrain = focus ? undefined : controller.terrainInspection;
    screen.dataset.hudMode = focus ? "unit" : terrain ? "terrain" : "tactical";
    screen.dataset.portraitsEnabled = String(controller.portraitsEnabled);
    const sidePanelHotspotsActive = controller.phase === "player"
      && controller.actionMode === "idle"
      && !controller.hasBlockingOverlay
      && !controller.inputLocked
      && !focus
      && !terrain;
    screen.dataset.sidePanelHotspots = sidePanelHotspotsActive ? "active" : "inactive";
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-side-panel-hotspot]")) {
      button.tabIndex = sidePanelHotspotsActive ? 0 : -1;
      const id = button.dataset.sidePanelHotspot;
      const pressed = id === "grid"
        ? controller.gridEnabled
        : id === "edgeScroll"
          ? controller.edgeScrollEnabled
          : id === "portraits"
            ? controller.portraitsEnabled
            : id === "battleAnimation"
              ? controller.battlePresentation === "full"
              : undefined;
      if (pressed === undefined) button.removeAttribute("aria-pressed");
      else button.setAttribute("aria-pressed", String(pressed));
    }
    if (!sidePanelHotspotsActive) hideSidePanelHint();
    const previousHudPortraits = [...hud.querySelectorAll<HTMLElement>("[data-portrait-channel]")];
    hud.innerHTML = `${renderTactical(controller, Boolean(focus))}${
      focus
        ? renderHud(controller, focus.unit, focus.stats)
        : terrain
          ? renderTerrainInspection(terrain)
          : ""
    }`;
    // `REMAKE-192`：同一個單位的肖像節點搬回去，高清視訊不會每移一次游標就從頭重播。
    adoptAnimatedPortraits(hud, previousHudPortraits);
    // `innerHTML` 丟掉了上一輪的容器，但畫布本身還被持有著，內容也還在——重新
    // 掛回去即可，不必再合成一次。
    hud.querySelector(".hud-tactical")?.append(tacticalPanelChrome.element);
    hud.querySelector(".unit-detail")?.append(unitDetailChrome.element);
    // 開場劇情把整條右欄和底部收起來，所以文字層跟著同一個條件清空。
    const battleChromeVisible = controller.phase !== "prebattleStory";
    nativeText.render({
      unitDetail: focus && battleChromeVisible
        ? nativeUnitDetailText(controller, focus.unit, focus.stats)
        : undefined,
      round: battleChromeVisible ? controller.battle.displayRound : undefined,
      roundLimitWarning: controller.battle.roundLimitWarningActive,
      stageLabel: battleChromeVisible ? nativeStageLabel(stage) : undefined,
    });

    const page = controller.currentDialogue;
    // Native CU/CD collapse the A/18 panel over 12 steps before the script ends,
    // and 92 of the 93 command scripts close every window they opened before ED.
    // The layer therefore has to outlive `currentDialogue` by that collapse.
    for (const slot of ["upper", "lower"] as const) {
      setDialogueWindowOpen(
        dialogueWindows[slot].copy,
        page?.[slot]?.text !== undefined,
        settleDialogueWindow[slot],
      );
    }
    const dialogueClosing = isDialogueWindowClosing(dialogueWindows.upper.copy)
      || isDialogueWindowClosing(dialogueWindows.lower.copy);
    const dialogueVisible = page !== undefined || dialogueClosing;
    dialogueLayer.hidden = !dialogueVisible;
    // 收合中的殘影不再是有效的對話：既不該吃掉點擊，其他消費者也要能分辨「還在對話」
    // 與「窗體正在收回」。窗口在腳本中途關閉時對話仍在進行，所以只看整段結束。
    if (page === undefined && dialogueClosing) dialogueLayer.dataset.dialogueClosing = "true";
    else delete dialogueLayer.dataset.dialogueClosing;
    // While the last panel is still collapsing the native script has only run
    // CU: ED has not restored the map yet, so the story background stays too.
    if (page !== undefined || !dialogueClosing) renderStoryBackground(page);
    if (page) {
      const pageKey = controller.aiTechniqueDialogue
        ? `ai-technique:${controller.aiTechniqueDialogue.actor.id}:${controller.aiTechniqueDialogue.actionId}`
        : controller.contextualLineDialogue
        ? `contextual-line:${controller.contextualLineDialogue.line}:${controller.contextualLineDialogue.actor.id}`
        : controller.groupCommandDialogueId
        ? `group-command:${controller.groupCommandDialogueId}`
          : controller.promotionDialogueActive
          ? `promotion:${controller.promotionUnit?.id}:${controller.promotionDialogueIndex}`
          : `${controller.phase}:${controller.dialogueIndex}:${page.source.record}:${page.source.wait}:${page.source.address ?? ""}`;
      const pageChanged = activeDialogueKey !== pageKey;
      dialogueLayer.dataset.sourceRecord = String(page.source.record);
      dialogueLayer.dataset.sourceWait = String(page.source.wait);
      if (page.source.address) dialogueLayer.dataset.sourceAddress = page.source.address;
      else delete dialogueLayer.dataset.sourceAddress;
      dialogueLayer.dataset.activeSlot = page.activeSlot ?? "none";
      dialogueLayer.dataset.revealStart = String(page.revealStart ?? 0);
      if (controller.aiTechniqueDialogue) {
        dialogueLayer.dataset.actionId = controller.aiTechniqueDialogue.actionId;
        dialogueLayer.dataset.effectCenter =
          `${controller.aiTechniqueDialogue.center.x},${controller.aiTechniqueDialogue.center.y}`;
      } else {
        delete dialogueLayer.dataset.actionId;
        delete dialogueLayer.dataset.effectCenter;
      }
      dialogueLayer.classList.toggle("prebattle", controller.phase === "prebattleStory");
      dialogueLayer.classList.toggle("promotion-dialogue", controller.promotionDialogueActive);
      dialogueLayer.classList.toggle("group-command-dialogue", controller.groupCommandDialogueActive);
      // The DS:84BB contextual lines reuse the same battle window as the AI
      // technique notices, so they share that layout, not the story layout.
      dialogueLayer.classList.toggle(
        "ai-technique-dialogue",
        controller.aiTechniqueDialogueActive || controller.contextualLineDialogueActive,
      );
      for (const slot of ["upper", "lower"] as const) {
        const elements = dialogueWindows[slot];
        const state = page[slot];
        const active = page.activeSlot === slot;
        const closing = isDialogueWindowClosing(elements.copy);
        // A slot whose panel is still collapsing keeps its portrait and
        // nameplate: native PU only erases the face once CU has finished.
        elements.box.hidden = state === undefined && !closing;
        elements.box.classList.toggle("is-active", active);
        elements.box.dataset.openSteps = "11";
        elements.box.dataset.closeSteps = "12";
        elements.text.removeAttribute("id");
        elements.portrait.removeAttribute("data-testid");
        elements.portraitName.removeAttribute("data-testid");
        if (!state) {
          stopSpeaking(elements.portrait);
          if (!closing) {
            elements.portraitName.hidden = true;
            elements.portraitName.textContent = "";
          }
          continue;
        }
        // The typing window of a page with mid-reveal `HD`s shows the face of
        // the phrase being typed, and a page with `DL`-timed redraws the face
        // of the wait it has reached; a new page starts from its opening face.
        const shown = state.timedPortraitCues
          ? dialoguePortraitAfterTicks(state, pageChanged ? 0 : dialogueTimedPortraitTick)
          : active && state.portraitCues
            ? dialoguePortraitAfterTyping(state, pageChanged ? page.revealStart ?? 0 : dialoguePortraitTyped)
            : state;
        elements.speaker.textContent = shown.speaker ?? "";
        // A slot with no text is a portrait the script left on screen after
        // closing its window; only .dialogue-copy carries the A/18 text panel,
        // so collapsing it leaves the framed portrait and nameplate alone.
        // `setDialogueWindowOpen` above owns that panel's `hidden`.
        elements.box.setAttribute(
          "aria-label",
          state.text === undefined
            ? `${shown.speaker ?? "角色"}在場`
            : shown.speaker ? `${shown.speaker}對話` : "旁白",
        );
        if (state.text !== undefined && (!active || pageChanged)) {
          renderNativeDialogueText(elements.text, state.text);
        }
        if (state.textInset) {
          elements.copy.style.setProperty("--dialogue-text-inset-x", `${state.textInset.x}px`);
          elements.copy.style.setProperty("--dialogue-text-inset-y", `${state.textInset.y}px`);
        } else {
          elements.copy.style.removeProperty("--dialogue-text-inset-x");
          elements.copy.style.removeProperty("--dialogue-text-inset-y");
        }
        showDialoguePortrait(slot, shown, active);
      }
      const activeState = page.activeSlot ? page[page.activeSlot] : undefined;
      if (page.activeSlot && activeState?.text !== undefined) {
        const target = dialogueWindows[page.activeSlot].text;
        const portrait = activeState.portrait !== undefined
          ? dialogueWindows[page.activeSlot].portrait
          : undefined;
        target.id = "dialogue-text";
        if (pageChanged) {
          revealDialogue(
            activeState.text,
            pageKey,
            target,
            page.revealStart,
            portrait,
            dialogueWindows[page.activeSlot].copy,
            { slot: page.activeSlot, state: activeState },
            page,
          );
        }
      } else if (pageChanged) {
        stopDialogueTimer();
        stopSpeaking(activeDialoguePortrait);
        audio.voice.endPage();
        dialogueVoiced = false;
        cancelVoiceAutoAdvance();
        activeDialogueKey = pageKey;
        activeDialogueText = undefined;
        activeDialoguePortrait = undefined;
        activeDialogueCueWindow = undefined;
        activeDialoguePanel = undefined;
        activeDialoguePortraitReady = true;
        pendingDialogueFastForward = false;
        dialogueRevealStarted = false;
        dialogueFullText = "";
        revealedCharacters = 0;
      }
      if (pageChanged) playTimedPortraitCues(page, pageKey);
      // 跳過確認框取消、`DL` 等待跑完等狀態變化之後，重新檢查本頁能否自動翻頁。
      else scheduleVoiceAutoAdvance(pageKey);
    } else {
      // These variants change the panel's layout and colours, so they can only
      // be dropped once the collapse they are still styling has finished.
      if (!dialogueClosing) {
        dialogueLayer.classList.remove("promotion-dialogue");
        dialogueLayer.classList.remove("group-command-dialogue");
        dialogueLayer.classList.remove("ai-technique-dialogue");
        delete dialogueLayer.dataset.actionId;
        delete dialogueLayer.dataset.effectCenter;
      }
      stopDialogueTimer();
      stopTimedPortraitCues();
      stopSpeaking(activeDialoguePortrait);
      // 對白結束或確認跳過整段：片段淡出。只在剛離開一頁對白時切斷，否則每次重繪都會
      // 打斷結果回饋窗自己的語音。
      if (activeDialogueKey !== "") audio.voice.endPage();
      dialogueVoiced = false;
      cancelVoiceAutoAdvance();
      activeDialogueKey = "";
      activeDialogueText = undefined;
      activeDialoguePortrait = undefined;
      activeDialogueCueWindow = undefined;
      activeDialoguePanel = undefined;
      activeDialoguePortraitReady = true;
      pendingDialogueFastForward = false;
      dialogueRevealStarted = false;
      dialogueFullText = "";
      revealedCharacters = 0;
    }

    renderResult(resultLayer, controller);
    const resultFeedbackText = resultLayer.querySelector<HTMLElement>("[data-testid=feedback-text]");
    const modalFeedbackText = !quitConfirm.hidden
      ? quitConfirm.querySelector<HTMLElement>("[data-testid=quit-feedback-text]")
      : !retreatConfirm.hidden
        ? retreatConfirm.querySelector<HTMLElement>("[data-testid=retreat-feedback-text]")
        : undefined;
    const feedbackText = resultFeedbackText ?? modalFeedbackText;
    const feedbackPortrait = feedbackText
      ?.closest<HTMLElement>(".native-feedback, .native-feedback-confirm")
      ?.querySelector<HTMLElement>(".animated-portrait") ?? undefined;
    const feedbackKey = controller.phase === "defeat"
      ? "defeat"
      : controller.phase === "victoryFeedback" || controller.phase === "savePrompt"
        ? "victory"
        : controller.quitConfirmOpen
          ? "quit-confirm"
          : controller.retreatConfirmOpen
            ? "retreat-confirm"
            : "";
    if (feedbackText && feedbackKey) {
      const fullText = feedbackText.dataset.fullText ?? "";
      if (controller.phase === "savePrompt") {
        stopFeedbackTimer();
        stopSpeaking(activeFeedbackPortrait);
        activeFeedbackKey = feedbackKey;
        feedbackFullText = fullText;
        feedbackRevealedCharacters = fullText.length;
        activeFeedbackText = feedbackText;
        activeFeedbackPortrait = feedbackPortrait;
        activeFeedbackPortraitReady = true;
        renderNativeDialogueText(feedbackText, fullText);
      } else if (activeFeedbackKey !== feedbackKey || activeFeedbackText !== feedbackText) {
        revealFeedback(fullText, feedbackKey, feedbackText, feedbackPortrait);
      }
    } else {
      stopFeedbackTimer();
      stopSpeaking(activeFeedbackPortrait);
      // 結果回饋窗收起（重試、繼續、取消確認）：它的語音淡出。
      if (feedbackVoiced) audio.voice.endPage();
      feedbackVoiced = false;
      activeFeedbackKey = "";
      feedbackFullText = "";
      feedbackRevealedCharacters = 0;
      activeFeedbackText = undefined;
      activeFeedbackPortrait = undefined;
      activeFeedbackPortraitReady = true;
    }
    renderCombat(combatPresentation, controller, (portrait) => battlePortraitShowsRedEyes(controller, portrait));
  };
  recordBackupUi = mountRecordSaveBackupUi(root, {
    storage: localStorage,
    selectedSlot: () => controller.recordMenuIndex + 1,
    onRecordsRestored: () => render(),
    onRecordDeleted: () => render(),
    onStatus: (message) => {
      recordBackupStatus = message;
      controller.dismissRecordSaveNotice();
      const status = recordMenu.querySelector<HTMLElement>("[data-testid=record-panel-status]");
      if (status) status.textContent = message;
    },
  });
  const unsubscribe = controller.onChange(render);
  render();
  const stopScaling = configureGameScaling(required(root, "#game-viewport"), screen, {
    originalDebugToggle: controller.isCampaignPersistenceEnabled,
    // REMAKE-222: standalone lab battles list only 原版冰雪; retry growth needs a campaign stage.
    ruleOptionToggles: controller.isCampaignPersistenceEnabled
      ? CAMPAIGN_RULE_OPTION_IDS
      : STANDALONE_BATTLE_RULE_OPTION_IDS,
  });
  // 開關是宿主偏好，不經控制器；切換時重畫一次，讓第 37 關的顯形與熱鍵狀態立即生效。
  const stopOriginalDebugSubscription = onOriginalDebugModeChange(() => controller.emit());
  // REMAKE-216：懷舊規則選項同樣在宿主選單切換，戰鬥物件要立刻拿到新規則（REMAKE-222 起含獨立戰鬥）。
  const stopRuleOptionsSubscription = onRuleOptionsChange(() => controller.syncRuleOptions());
  const stopGamepad = bindGamepad(controller, {
    onInput: () => {
      lastInputSource = "keyboard-or-gamepad";
      settleMenuPointerGlide();
    },
    confirm: confirmAtCursor,
  });
  return () => {
    eventController.abort();
    unsubscribe();
    stopNativePresentationAssetRefresh();
    stopPortraitPresentationRefresh();
    storyHdLayer.destroy();
    stopScaling();
    stopOriginalDebugSubscription();
    stopRuleOptionsSubscription();
    stopGamepad();
    recordBackupUi.dispose();
    battleChrome.dispose();
    unitDetailChrome.dispose();
    tacticalPanelChrome.dispose();
    nativeText.dispose();
    stopPortraitAnimations();
    stopDialogueTimer();
    cancelVoiceAutoAdvance();
    audio.voice.endPage();
    stopFeedbackTimer();
    hideSidePanelHint();
    for (const menu of animatedMenus) finishMenuClose(menu);
    for (const slot of ["upper", "lower"] as const) {
      finishDialogueWindowClose(dialogueWindows[slot].copy);
    }
    menuPointerGlide.dispose();
  };
}

function fullSpriteAsset(sprite: FullCombatSpriteState): {
  frameName: string;
  meta: { w: number; anchor: number; h?: number; yOffset?: number };
} {
  const classId = classIdFromNativeRecord(sprite.classId);
  if (!classId) {
    throw new Error(`No ordinary full-combat assets for native class ${sprite.classId}`);
  }
  const sideAssets = STAGE0_FULL_COMBAT_ASSETS[sprite.side];
  if (!(classId in sideAssets)) {
    // 记录 36–38 只在 side 2 编队出现，原版没有 `M_00/86..88`；出现在这里说明
    // 调用方把它们摆到了左侧，属于不可达构图，不能用占位图凑合。
    throw new Error(
      `Native class ${sprite.classId} has no ${sprite.side}-side full-combat assets`,
    );
  }
  const assetClassId = classId as keyof typeof sideAssets;
  const frames = sideAssets[assetClassId][sprite.set];
  if (frames.length === 0) {
    throw new Error(`Native class ${sprite.classId} has no ${sprite.side} ${sprite.set} frames`);
  }
  if (!Number.isInteger(sprite.frame) || sprite.frame < 0 || sprite.frame >= frames.length) {
    throw new Error(
      `Native class ${sprite.classId} ${sprite.side} ${sprite.set} frame ${sprite.frame} is outside 0..${frames.length - 1}`,
    );
  }
  const meta = FULL_COMBAT_FRAME_META[sprite.side][sprite.classId][sprite.set][sprite.frame];
  if (!meta) {
    throw new Error(
      `Missing frame metadata for native class ${sprite.classId} ${sprite.side} ${sprite.set} frame ${sprite.frame}`,
    );
  }
  return { frameName: frames[sprite.frame], meta };
}

/**
 * `9B73` fills the window frame once at entry; its outer 8-pixel columns sit
 * on the buffer columns `F2CC` never presents.
 */
function fullCombatWindowFrameMarkup(): string {
  return FULL_COMBAT_WINDOW_FRAME.map(({ descriptor, x, y, width, height, color }) =>
    `<i class="full-combat-window-rect" data-descriptor="${descriptor}" style="left:${
      x - FULL_COMBAT_WINDOW_BOX.x}px;top:${y - FULL_COMBAT_WINDOW_BOX.y}px;width:${
      width}px;height:${height}px;background:${NATIVE_GAMEPLAY_PALETTE[color]}"></i>`).join("");
}

/**
 * One clipped band per `AF8A` layer. The head image carries the layer's own
 * rows from its offset; the tail fills the columns past the row end, from the
 * same rows for the row-cyclic far layer and from the next source rows for a
 * linear layer. Source rows the record does not have stay transparent over
 * the scene's palette-0 ground.
 */
function fullCombatBackdropMarkup(
  imageSource: string,
  asset: string,
  record: number,
): string {
  return FULL_COMBAT_BACKDROP_LAYERS.map(({ layer, firstRow, rows, copy }) => {
    const nextRow = copy === "row-cyclic" ? firstRow : firstRow + 1;
    const image = (part: "head" | "tail") => {
      const identity = layer === 0 && part === "head"
        ? ` data-testid="full-combat-background" data-record="${record}" data-image-ready="${imageSource !== asset}"`
        : "";
      return `<img class="${part}" src="${imageSource}" data-source-url="${asset}" alt=""${identity} />`;
    };
    return `<div class="full-combat-backdrop-layer" data-layer="${layer}" data-copy="${copy}"
      style="top:${firstRow}px;height:${rows}px;--row:${firstRow}px;--next-row:${nextRow}px">${
      image("head")}${image("tail")}</div>`;
  }).join("");
}

function buildFullCombatSkeleton(
  layer: HTMLElement,
  presentation: CombatPresentation,
  source: CombatPresentationRenderSource,
  backgroundRecord: number,
  portraitRedEyes: (portrait: PortraitRecord) => boolean,
): void {
  const { attacker, defender } = presentation;
  const backgroundAsset = fullCombatBackgroundAsset(backgroundRecord);
  const background = fullCombatImageSource(backgroundAsset);
  const leftUnit = attacker.side === 1 ? attacker : defender;
  const rightUnit = attacker.side === 2 ? attacker : defender;
  const statusPanel = (side: "left" | "right", unit: typeof attacker) => {
    const stats = source.unitStats(unit);
    const life = unit.id === attacker.id ? presentation.displayedAttackerLife : presentation.displayedDefenderLife;
    // `REMAKE-194`：原版的狀態框只在入場時畫一次，原版風格維持靜止主圖；高清風格播待機循環
    // （閉嘴，不說話）。被操控的角色在高清風格下播紅眼版（`REMAKE-195`），與單位詳情一致。
    const portrait = animatedPortraitMarkup(unit.portrait, {
      alt: `${unit.name}肖像`,
      channel: `full-combat-${side}`,
      className: "full-status-portrait",
      wrapperTestId: `full-${side}-portrait`,
      redEyes: portraitRedEyes(unit.portrait),
      originalStill: true,
    });
    return `
      <div class="full-status ${side}" data-testid="full-${side}-status" hidden>
        ${portrait}
        <dl>
          <div><dt data-native-text>經驗</dt><dd data-native-text>${unit.experience}</dd></div>
          <div><dt data-native-text>生命</dt><dd data-native-text>${life}</dd></div>
          <div><dt data-native-text>攻擊</dt><dd data-native-text>${stats.attack}</dd></div>
          <div><dt data-native-text>防禦</dt><dd data-native-text>${stats.defense}</dd></div>
        </dl>
        <strong data-native-text>${unit.className}${NATIVE_IDENTITY_SEPARATOR}${unit.name}</strong>
      </div>`;
  };
  layer.innerHTML = `
    ${statusPanel("left", leftUnit)}
    ${statusPanel("right", rightUnit)}
    <div class="full-combat-window" data-testid="full-combat-window" hidden
      style="left:${FULL_COMBAT_WINDOW_BOX.x}px;top:${FULL_COMBAT_WINDOW_BOX.y}px;width:${
      FULL_COMBAT_WINDOW_BOX.width}px;height:${FULL_COMBAT_WINDOW_BOX.height}px">
      ${fullCombatWindowFrameMarkup()}
      <div class="full-combat-strip" aria-hidden="true">
        <div class="full-life-gauge left" data-testid="full-left-life-gauge">
          <i class="base"></i><i class="fill"></i><i class="shine"></i>
        </div>
        <div class="full-life-gauge right" data-testid="full-right-life-gauge">
          <i class="base"></i><i class="fill"></i><i class="shine"></i>
        </div>
      </div>
      <div class="full-combat-present" data-testid="full-combat-present"
        style="left:${FULL_COMBAT_BATTLE_BUFFER.screenX + FULL_COMBAT_PRESENT_WINDOW.bufferX
          - FULL_COMBAT_WINDOW_BOX.x}px;top:${FULL_COMBAT_BATTLE_BUFFER.screenY
          + FULL_COMBAT_PRESENT_WINDOW.bufferY - FULL_COMBAT_WINDOW_BOX.y}px;width:${
          FULL_COMBAT_PRESENT_WINDOW.width}px;height:${FULL_COMBAT_PRESENT_WINDOW.height}px">
      <div class="full-combat-viewport-content" data-testid="full-combat-viewport-content"
        style="left:${-FULL_COMBAT_PRESENT_WINDOW.bufferX}px;top:${-FULL_COMBAT_PRESENT_WINDOW.bufferY}px">
        <div class="full-combat-scene" data-testid="full-combat-scene" hidden
          style="height:${FULL_COMBAT_PRESENT_WINDOW.displacedBufferY + FULL_COMBAT_PRESENT_WINDOW.height}px">
          <div class="full-combat-backdrop" data-testid="full-combat-backdrop">
            ${fullCombatBackdropMarkup(background, backgroundAsset, backgroundRecord)}
          </div>
          <div class="full-combat-particles" aria-hidden="true"></div>
          <div class="full-combat-shadow" data-channel="victim" data-testid="full-victim-shadow" aria-hidden="true" hidden></div>
          <div class="full-combat-shadow" data-channel="actor" data-testid="full-actor-shadow" aria-hidden="true" hidden></div>
          <div class="full-combat-channels" data-testid="full-combat-channels">
            <i class="full-combat-frame full-combat-lance" aria-hidden="true" hidden></i>
            <i class="full-combat-frame full-combat-projectile" data-testid="full-combat-projectile" aria-hidden="true" hidden></i>
            <div class="full-combat-sprite slot-victim" hidden><i class="full-combat-frame" aria-hidden="true" data-testid="full-victim-sprite"></i></div>
            <div class="full-combat-sprite slot-actor" hidden><i class="full-combat-frame" aria-hidden="true" data-testid="full-actor-sprite"></i></div>
            <div class="full-combat-sprite slot-effect-G1" hidden><i class="full-combat-frame" aria-hidden="true" data-testid="full-effect-G1-sprite"></i></div>
            <div class="full-combat-sprite slot-effect-G2" hidden><i class="full-combat-frame" aria-hidden="true" data-testid="full-effect-G2-sprite"></i></div>
            <div class="full-combat-sprite slot-effect-G3" hidden><i class="full-combat-frame" aria-hidden="true" data-testid="full-effect-G3-sprite"></i></div>
            <div class="full-combat-sprite slot-effect-G4" hidden><i class="full-combat-frame" aria-hidden="true" data-testid="full-effect-G4-sprite"></i></div>
            <div class="full-combat-sprite slot-effect-G5" hidden><i class="full-combat-frame" aria-hidden="true" data-testid="full-effect-G5-sprite"></i></div>
          </div>
          <b class="full-damage-number" data-testid="full-damage-number" hidden></b>
        </div>
      </div>
      </div>
    </div>`;
  paintNativeDomTextIn(layer);
}

const FULL_COMBAT_PALETTE: Readonly<Record<number, string>> = {
  0: "#000000",
  6: "#f79e9e",
  7: "#baaa9a",
  9: "#4d8aff",
  11: "#ef2024",
  13: "#aee728",
};

export function renderCombat(
  layer: HTMLElement,
  source: CombatPresentationRenderSource,
  /** 模組 29 此刻是否要把這張臉畫成紅眼；實驗室沒有關卡，一律否。 */
  portraitRedEyes: (portrait: PortraitRecord) => boolean = () => false,
): void {
  const presentation = source.combatPresentation;
  layer.hidden = !presentation;
  if (!presentation) {
    if (layer.dataset.fullBattleKey) {
      delete layer.dataset.fullBattleKey;
      layer.innerHTML = "";
      layer.className = "combat-presentation";
    }
    return;
  }
  const { attacker, defender } = presentation;
  if (source.battlePresentation === "map" || !presentation.fullScene) {
    // Native map hit/death frames are rendered inside the Phaser world so
    // they obey the battle camera, clipping and board-erase boundary.
    layer.hidden = true;
    layer.innerHTML = "";
    delete layer.dataset.fullBattleKey;
    return;
  }
  const scene = presentation.fullScene;
  const battleKey = String(scene.battleKey);
  if (layer.dataset.fullBattleKey !== battleKey) {
    layer.className = "combat-presentation full-combat";
    layer.removeAttribute("style");
    buildFullCombatSkeleton(layer, presentation, source, scene.backgroundRecord, portraitRedEyes);
    layer.dataset.fullBattleKey = battleKey;
  }
  layer.dataset.fullCombatPhase = presentation.phase;
  const actorUnit = ["fullCounterWindup", "fullCounterCharge", "fullCounterImpact", "fullCounterHold", "fullAttackerDeath"]
    .includes(presentation.phase) ? defender : attacker;
  const leftUnit = attacker.side === 1 ? attacker : defender;
  const rightUnit = attacker.side === 2 ? attacker : defender;
  layer.dataset.fullLeftRecord = `M_00/${classDefinition(leftUnit.classId).nativeRecord + (leftUnit.id === actorUnit.id ? 50 : 0)}`;
  layer.dataset.fullRightRecord = `Y_00/${classDefinition(rightUnit.classId).nativeRecord + (rightUnit.id === actorUnit.id ? 50 : 0)}`;

  const query = <T extends HTMLElement>(selector: string): T => layer.querySelector(selector) as T;
  query<HTMLElement>(".full-status.left").hidden = !scene.showLeftPanel;
  query<HTMLElement>(".full-status.right").hidden = !scene.showRightPanel;
  const windowElement = query<HTMLElement>(".full-combat-window");
  windowElement.hidden = !scene.showWindow;
  const sceneElement = query<HTMLElement>(".full-combat-scene");
  sceneElement.hidden = !scene.showScene;
  for (const side of ["left", "right"] as const) {
    const gauge = scene.lifeGauges[side];
    const element = query<HTMLElement>(`.full-life-gauge.${side}`);
    const base = element.querySelector<HTMLElement>(".base");
    const fill = element.querySelector<HTMLElement>(".fill");
    if (!base || !fill) throw new Error(`Missing native ${side} life-gauge layers`);
    element.dataset.life = String(gauge.life);
    element.dataset.baseColor = String(gauge.baseColorIndex);
    element.dataset.fillColor = String(gauge.fillColorIndex);
    element.dataset.fillWidth = String(gauge.fillWidth);
    base.style.backgroundColor = FULL_COMBAT_PALETTE[gauge.baseColorIndex];
    fill.style.backgroundColor = FULL_COMBAT_PALETTE[gauge.fillColorIndex];
    fill.style.width = `${gauge.fillWidth}px`;
  }
  if (!scene.showScene) return;
  const viewportContent = query<HTMLElement>(".full-combat-viewport-content");
  viewportContent.style.transform = `translateY(${scene.viewportYOffset}px)`;
  viewportContent.dataset.yOffset = String(scene.viewportYOffset);

  const backdrop = query<HTMLElement>(".full-combat-backdrop");
  const phases = scene.backdropPhases.join(",");
  if (backdrop.dataset.phases !== phases) {
    backdrop.dataset.phases = phases;
    const offsets = fullCombatBackdropLayerOffsets(scene.backdropPhases);
    backdrop.querySelectorAll<HTMLElement>(".full-combat-backdrop-layer").forEach((band, index) => {
      band.style.setProperty("--offset", `${offsets[index]}px`);
    });
  }

  const slots: Array<{ selector: string; sprite?: FullCombatSpriteState }> = [
    {
      selector: ".full-combat-sprite.slot-victim",
      sprite: scene.sprites.find((entry) => entry.channel === "victim")
        ?? scene.sprites.find((entry) => entry.set === "direct"),
    },
    {
      selector: ".full-combat-sprite.slot-actor",
      sprite: scene.sprites.find((entry) => entry.channel === "actor")
        ?? scene.sprites.find((entry) => entry.set === "plus50" && !entry.channel),
    },
    ...(["G1", "G2", "G3", "G4", "G5"] as const).map((channel) => ({
      selector: `.full-combat-sprite.slot-effect-${channel}`,
      sprite: scene.sprites.find((entry) => entry.channel === channel),
    })),
  ];
  for (const { selector, sprite } of slots) {
    const holder = query<HTMLElement>(selector);
    const image = holder.querySelector<HTMLElement>(".full-combat-frame");
    if (!image) throw new Error(`Missing atlas frame element for ${selector}`);
    if (!sprite) {
      holder.hidden = true;
      continue;
    }
    const { frameName, meta } = fullSpriteAsset(sprite);
    holder.hidden = false;
    image.dataset.side = sprite.side;
    image.dataset.set = sprite.set;
    image.dataset.frame = String(sprite.frame);
    image.dataset.lift = String(sprite.lift);
    image.dataset.x = String(Math.round(sprite.x));
    image.dataset.yOffset = String(meta.yOffset ?? 0);
    if (sprite.channel) image.dataset.channel = sprite.channel;
    else delete image.dataset.channel;
    if (sprite.reaction) image.dataset.reaction = sprite.reaction;
    else delete image.dataset.reaction;
    applyFullCombatAtlasFrame(image, frameName);
    const anchor = sprite.mirror ? meta.w - meta.anchor : meta.anchor;
    // Holders stand on the ground line; `.full-combat-channels` ends there,
    // so a positive offset hides the bitmap's bottom rows like module 29.
    const topOffset = -sprite.lift + (meta.yOffset ?? 0);
    image.dataset.projectedYOffset = String(Math.round(topOffset));
    const clippedRows = Math.max(0, Math.round(topOffset));
    image.dataset.groundClippedRows = String(
      meta.h === undefined ? clippedRows : Math.min(meta.h, clippedRows),
    );
    holder.style.transform = `translate(${Math.round(sprite.x - anchor)}px, ${Math.round(topOffset)}px)`;
    holder.style.opacity = String(sprite.opacity);
    image.style.transform = sprite.mirror ? "scaleX(-1)" : "";
  }

  for (const channel of ["victim", "actor"] as const) {
    const element = query<HTMLElement>(`.full-combat-shadow[data-channel="${channel}"]`);
    const shadow = scene.shadows.find((entry) => entry.channel === channel);
    if (!shadow) {
      element.hidden = true;
      continue;
    }
    element.hidden = false;
    element.dataset.side = shadow.side;
    while (element.children.length < shadow.bands.length) {
      element.appendChild(document.createElement("i"));
    }
    for (let index = 0; index < element.children.length; index += 1) {
      const bandElement = element.children[index] as HTMLElement;
      const band = shadow.bands[index];
      bandElement.hidden = !band;
      if (!band) continue;
      bandElement.dataset.dither = band.darkParity.join("");
      bandElement.dataset.x = String(band.x);
      bandElement.dataset.y = String(band.y);
      bandElement.dataset.width = String(band.width);
      bandElement.style.transform = `translate(${band.x}px, ${band.y}px)`;
      bandElement.style.width = `${band.width}px`;
      bandElement.style.height = `${band.height}px`;
      // The native byte masks are aligned to scene x = 0, not to the band.
      bandElement.style.backgroundPosition = `${-band.x}px 0`;
    }
  }

  const lance = query<HTMLElement>(".full-combat-lance");
  if (scene.lance) {
    const frames = STAGE0_FULL_COMBAT_ASSETS[scene.lance.side].cavalry.plus50;
    const frame = scene.lance.frame;
    if (!Number.isInteger(frame) || frame < 6 || frame > 8 || frame >= frames.length) {
      throw new Error(`Cavalry lance frame ${frame} is outside the native 6..8 range`);
    }
    const meta = FULL_COMBAT_FRAME_META[scene.lance.side][22].plus50[frame];
    const frameName = frames[frame];
    lance.hidden = false;
    applyFullCombatAtlasFrame(lance, frameName);
    // G1 uses the same native bottom-anchor projection as the archer arrow:
    // subtract the current bitmap height, then apply its y-offset. A fixed
    // eight-pixel adjustment puts the 42/43 px diagonal lance frames far
    // below the cavalry rider's hand.
    const top = scene.lance.y - (meta.h ?? 0) + (meta.yOffset ?? 0);
    lance.style.transform = `translate(${Math.round(scene.lance.x - meta.anchor)}px, ${Math.round(top)}px)`;
    lance.dataset.frame = String(frame);
    lance.dataset.top = String(Math.round(top));
    lance.dataset.x = String(Math.round(scene.lance.x));
    lance.dataset.y = String(Math.round(scene.lance.y));
  } else {
    lance.hidden = true;
    lance.removeAttribute("data-frame");
    lance.removeAttribute("data-top");
    lance.removeAttribute("data-x");
    lance.removeAttribute("data-y");
  }

  const projectile = query<HTMLElement>(".full-combat-projectile");
  if (scene.projectile) {
    const frames = STAGE0_FULL_COMBAT_ASSETS[scene.projectile.side].archer.plus50;
    const frame = scene.projectile.frame;
    if (!Number.isInteger(frame) || frame < 5 || frame > 8 || frame >= frames.length) {
      throw new Error(`Archer projectile frame ${frame} is outside the native 5..8 range`);
    }
    const meta = FULL_COMBAT_FRAME_META[scene.projectile.side][20].plus50[frame];
    const frameName = frames[frame];
    projectile.hidden = false;
    applyFullCombatAtlasFrame(projectile, frameName);
    // Module 29's full-screen renderer treats y as the bitmap's bottom
    // anchor (B0FF/B29B): subtract height, then add the per-frame y offset.
    const top = scene.projectile.y - (meta.h ?? 0) + (meta.yOffset ?? 0);
    projectile.style.transform = `translate(${Math.round(scene.projectile.x - meta.anchor)}px, ${Math.round(top)}px)`;
    projectile.dataset.frame = String(frame);
    projectile.dataset.top = String(Math.round(top));
  } else {
    projectile.hidden = true;
    projectile.removeAttribute("data-frame");
    projectile.removeAttribute("data-top");
  }

  const particleLayer = query<HTMLElement>(".full-combat-particles");
  const needed = scene.particles.length;
  while (particleLayer.children.length < needed) {
    const particle = document.createElement("i");
    particle.className = "full-combat-frame";
    particle.setAttribute("aria-hidden", "true");
    particleLayer.appendChild(particle);
  }
  for (let index = 0; index < particleLayer.children.length; index += 1) {
    const particle = particleLayer.children[index] as HTMLElement;
    const data = scene.particles[index];
    if (!data) {
      particle.hidden = true;
      continue;
    }
    const frameName = STAGE0_FULL_COMBAT_COMMON_EFFECTS.trail[data.frame];
    if (!frameName) throw new Error(`Native common trail frame ${data.frame} is outside 0..5`);
    particle.hidden = false;
    applyFullCombatAtlasFrame(particle, frameName);
    particle.dataset.frame = String(data.frame);
    const x = Math.round(data.x);
    const y = Math.round(data.y);
    particle.dataset.x = String(x);
    particle.dataset.y = String(y);
    particle.style.transform = `translate(${x}px, ${y}px)`;
  }

  const damage = query<HTMLElement>(".full-damage-number");
  if (scene.damage) {
    damage.hidden = false;
    // 全景傷害數字是原版自己畫進戰鬥緩衝區的：`F3C6` 以 BIOS 半形字模（每列加倍）
    // 逐字先蓋三道 `DS:F93E` 黑影、再蓋 `DS:F93C` 墨色，游標連空格一律前進 8。
    // 欄位前導空格決定數字落點，所以整串照畫，元素左上角就是 `DS:7C35/7C37`。
    paintNativeDomText(
      damage,
      scene.damage.text,
      fullDamageNumberStyle(scene.damage.inkColorIndex),
      `-${scene.damage.amount}`,
    );
    damage.style.transform = `translate(${scene.damage.x}px, ${scene.damage.y}px)`;
    damage.dataset.x = String(scene.damage.x);
    damage.dataset.y = String(scene.damage.y);
    damage.dataset.draw = String(scene.damage.draw);
    damage.dataset.ink = String(scene.damage.inkColorIndex);
    damage.dataset.text = scene.damage.text;
  } else {
    damage.hidden = true;
  }
}

function renderSidePanelHotspots(): string {
  return implementedSidePanelHotspots().map((hotspot) => {
    const { minX, maxX, minY, maxY } = hotspot.bounds;
    const popup = ["save", "load", "groupCommands", "systemMenu"].includes(hotspot.id)
      ? "menu"
      : ["sound", "music", "objectives"].includes(hotspot.id)
        ? "dialog"
        : undefined;
    return `<button
      class="side-panel-hotspot"
      style="--hotspot-left:${minX}px;--hotspot-top:${minY}px;--hotspot-width:${maxX - minX + 1}px;--hotspot-height:${maxY - minY + 1}px"
      data-side-panel-hotspot="${hotspot.id}"
      data-action="${hotspot.action}"
      data-testid="${hotspot.testId}"
      aria-label="${hotspot.label}"
      aria-describedby="side-panel-tooltip"
      ${popup ? `aria-haspopup="${popup}"` : ""}
    ></button>`;
  }).join("");
}

interface UnitContextPresentation {
  controlSummary: string;
  visibleControlSummary?: string;
  tacticLabel?: string;
  tacticPrefix: string;
  traitSummary?: string;
  traitDescription?: string;
  routePulseSafety?: "safe" | "danger";
  routePulseSafetyLabel?: string;
}

function unitContextPresentation(
  controller: GameController,
  unit: BattleUnit,
): UnitContextPresentation {
  const playerControlled = unit.side === 1 && controller.battle.isPlayerControllableAlly(unit.id);
  const affiliationLabel = unit.side === 2 ? "敵軍" : playerControlled ? "我方" : "友軍";
  const controlLabel = unit.side === 2 ? "AI" : playerControlled ? "玩家" : "自動";
  const actionLabel = unit.actionDisabled ? "冰封中" : unit.acted ? "已行動" : "可行動";
  const intent = unit.side === 2 ? controller.battle.enemyAiIntentFor(unit.id) : undefined;
  const intentLabel = intent ? {
    route: "撤離",
    sentry: "守衛",
    alert: "警戒",
    pursuit: "追擊",
  }[intent] : undefined;
  const force = controller.battle.forceForUnit(unit.id);
  const tacticLabel = intentLabel
    ?? force?.tacticLabel
    ?? (unit.side === 2 ? "主動進攻" : !playerControlled ? "自主作戰" : undefined);
  const routePulseSafety = controller.battle.routePulseSafetyForUnit(unit.id);
  const classTraits = classTraitsFor(unit.classId);
  return {
    controlSummary: playerControlled
      ? `${affiliationLabel}・${controlLabel}・${actionLabel}`
      : affiliationLabel,
    visibleControlSummary: playerControlled ? `${controlLabel}・${actionLabel}` : undefined,
    tacticLabel,
    tacticPrefix: unit.side === 1 && !playerControlled ? `${affiliationLabel}・` : "",
    traitSummary: classTraits.length > 0
      ? classTraits.map(({ shortDescription }) => shortDescription).join("／")
      : undefined,
    traitDescription: classTraits.length > 0
      ? classTraits.map(({ description }) => description).join("；")
      : undefined,
    routePulseSafety,
    routePulseSafetyLabel: routePulseSafety === "safe"
      ? "安全"
      : routePulseSafety === "danger"
        ? "危險"
        : undefined,
  };
}

function renderSelectedUnitContext(controller: GameController): string | undefined {
  if (!["actionMenu", "enemyPreview", "allyPreview"].includes(controller.actionMode)) return undefined;
  const unit = controller.selectedUnit;
  if (!unit) return undefined;
  const context = unitContextPresentation(controller, unit);
  const items = [
    context.visibleControlSummary
      ? `<span class="selected-unit-control" data-testid="unit-control-summary">${context.visibleControlSummary}</span>`
      : undefined,
    context.tacticLabel
      ? `<span class="selected-unit-tactic" data-testid="unit-tactic">${context.tacticPrefix
        ? `<span class="selected-unit-affiliation">${context.tacticPrefix}</span>`
        : ""}<span class="selected-unit-tactic-pair"><b data-testid="unit-tactic-label">戰術</b><span
          data-testid="unit-tactic-value">${context.tacticLabel}</span></span></span>`
      : undefined,
    context.traitSummary && context.traitDescription
      ? `<span class="selected-unit-traits" data-testid="unit-traits"
          title="${context.traitDescription}" aria-label="職業特性：${context.traitDescription}"><b>特性</b><span>${context.traitSummary}</span></span>`
      : undefined,
    context.routePulseSafetyLabel
      ? `<span class="selected-unit-safety" data-testid="route-pulse-safety"
          data-safety="${context.routePulseSafety}">力場${context.routePulseSafetyLabel}</span>`
      : undefined,
  ].filter((item): item is string => item !== undefined);
  return `<span class="selected-unit-context" data-testid="selected-unit-context">${items.join(
    '<i class="selected-unit-separator" aria-hidden="true">・</i>',
  )}</span>`;
}

/**
 * Skill overlays that need the player to read something before they commit —
 * the ice footprint, the magic-arrow line — write into the same status strip as
 * every other readout, so they render as plain outlined text rather than a
 * plated widget with its own buttons. Each input they mention is reachable from
 * the map or the keyboard, so naming them here costs no on-screen control.
 */
function skillCastHint(
  testId: string,
  items: readonly string[],
  fullText?: string,
): string {
  const describedBy = fullText
    ? ` title="${fullText}" aria-label="${fullText}"`
    : "";
  return `<span class="skill-cast-hint" data-testid="${testId}"${describedBy}>${items
    .map((item) => `<span>${item}</span>`)
    .join('<i class="selected-unit-separator" aria-hidden="true">・</i>')}</span>`;
}

/**
 * The same snapshot `renderHud` puts in the DOM, formatted the way module 29
 * formats it before drawing: every number is a five-character field whose
 * leading zeroes became spaces, and the identity halves are padded into the two
 * eight-byte buffers rather than centred.
 */
function nativeUnitDetailText(
  controller: GameController,
  unit: BattleUnit,
  stats: UnitStats,
): NativeUnitDetailText {
  const baseStats = controller.battle.statsFor(unit);
  // `0000:8BD6`：原版Debug模式打開時跳過第 37 關的 `?????` 隱藏（`REMAKE-174`）。
  const concealed = controller.battle.stage.id === "stage-37" && unit.side === 2
    && !controller.originalDebugActive;
  const field = (value: number) => concealed ? NATIVE_CONCEALED_FIELD : nativeNumericField(value);
  return {
    occupation: unit.className,
    name: unitDisplayName(unit),
    statFields: {
      life: [field(unit.life), field(stats.maxLife)],
      attack: [field(stats.attack), field(baseStats.attack)],
      defense: [field(stats.defense), field(baseStats.defense)],
      levelGrowthRow: [field(stats.level)],
      experience: [field(unit.experience), field(controller.battle.nextExperienceThresholdFor(unit))],
    },
    statusCounters: activeUnitStatusPresentations(unit.statuses)
      .map(({ remainingRounds }) => remainingRounds),
  };
}

/**
 * The native red-eye check lives in module 29, which owns the battle HUD and every
 * battle-time dialogue. The prebattle story (module 25) and the deployment surface
 * (module 27) never reach it.
 */
function battlePortraitShowsRedEyes(controller: GameController, portrait: PortraitRecord): boolean {
  return controller.phase !== "prebattleStory"
    && controller.phase !== "deployment"
    && module29ShowsRedEyes(portrait, controller.battle.stage.nativeStage, controller.stageProgress);
}

function renderHud(
  controller: GameController,
  unit: NonNullable<GameController["focusedUnit"]>,
  stats: UnitStats,
): string {
  const baseStats = controller.battle.statsFor(unit);
  const concealedBossStats = controller.battle.stage.id === "stage-37" && unit.side === 2
    && !controller.originalDebugActive;
  const hpPercent = Math.max(0, Math.min(100, Math.floor(unit.life / stats.maxLife * 100)));
  const nextExperience = controller.battle.nextExperienceThresholdFor(unit);
  const expPercent = Math.max(0, Math.min(100, Math.floor(unit.experience * 100 / Math.max(1, nextExperience))));
  const context = unitContextPresentation(controller, unit);
  const displayName = unitDisplayName(unit);
  // Native HUD always draws both fields at fixed positions, including the
  // generic-identity case where profession and unit name are identical.
  const identity = `${unit.className}／${displayName}`;
  const identityLength = [...identity].length;
  const identityClass = identityLength >= 11
    ? "hud-identity-name is-tight"
    : identityLength >= 9
      ? "hud-identity-name is-compact"
      : "hud-identity-name";
  const statusIcons = activeUnitStatusPresentations(unit.statuses);
  // The native HUD only drew the icon and its low-order counter, so the hover
  // plate is a browser reading aid. It lives inside its own `<li>` and opens on
  // `:hover`, which keeps it correct across HUD re-renders without a second
  // source of hint state; `--status-column` lets every column anchor its right
  // edge to the panel's left edge instead of to its own icon.
  const statusMarkup = statusIcons.length === 0 ? "" : `
    <ul class="hud-status-list" data-testid="unit-status-list" aria-label="目前狀態">
      ${statusIcons.map(({ key, label, description, source, remainingRounds }, index) => `
        <li class="hud-status-item" data-testid="status-icon-${key}"
          style="--status-column:${index % 4}"
          data-status-key="${key}" data-remaining-rounds="${remainingRounds}"
          aria-label="${label}，剩餘 ${remainingRounds} 回合"
          aria-describedby="status-tooltip-${key}">
          <img src="${stagedRenderAssetSource(source)}" alt="" aria-hidden="true" />
          <span aria-hidden="true">${remainingRounds}</span>
          <div class="hud-status-tooltip" id="status-tooltip-${key}" role="tooltip"
            data-testid="status-tooltip-${key}">
            <b>${label}</b><i>剩餘 ${remainingRounds} 回合</i><em>${description}</em>
          </div>
        </li>`).join("")}
    </ul>`;
  return `
    <div class="unit-detail" data-testid="unit-detail" data-concealed-stats="${concealedBossStats}" aria-label="${context.controlSummary}，${unit.className}${displayName}${context.tacticLabel ? `，戰術${context.tacticLabel}` : ""}${context.traitDescription ? `，職業特性${context.traitDescription}` : ""}${context.routePulseSafetyLabel ? `，力場${context.routePulseSafetyLabel}` : ""}${concealedBossStats ? "，數值隱藏" : ""}">
      <div class="unit-detail-shade" aria-hidden="true"></div>
      ${animatedPortraitMarkup(unit.portrait, {
        alt: `${displayName}肖像`,
        channel: "hud",
        className: "hud-portrait",
        wrapperTestId: "unit-portrait-composite",
        baseTestId: "unit-portrait",
        redEyes: battlePortraitShowsRedEyes(controller, unit.portrait),
      })}
      <div class="hud-identity" data-testid="hud-identity">
        <b class="${identityClass}" title="${identity}">${identity}</b>
      </div>
      <div class="meter-bar hp-bar" data-testid="hp-bar" aria-label="${concealedBossStats ? "生命數值隱藏" : `生命 ${unit.life}／${stats.maxLife}`}"><i style="height:${hpPercent}%"></i></div>
      <div class="meter-bar exp-bar" data-testid="exp-bar" aria-label="${concealedBossStats ? "經驗數值隱藏" : `經驗 ${unit.experience}／${nextExperience}`}"><i style="height:${expPercent}%"></i></div>
      <dl class="stat-list">
        <div class="unit-core-stat"><dt>生命</dt><dd>${concealedBossStats ? "?????／?????" : `${unit.life}／${stats.maxLife}`}</dd></div>
        <div class="unit-core-stat" data-testid="unit-attack-stat"><dt>攻擊</dt><dd>${concealedBossStats ? "?????／?????" : `${stats.attack}／${baseStats.attack}`}</dd></div>
        <div class="unit-core-stat" data-testid="unit-defense-stat"><dt>防禦</dt><dd>${concealedBossStats ? "?????／?????" : `${stats.defense}／${baseStats.defense}`}</dd></div>
        <div class="unit-core-stat" data-testid="unit-level-stat"><dt>等級</dt><dd>${concealedBossStats ? "?????" : stats.level}</dd></div>
        <div class="unit-core-stat"><dt>經驗</dt><dd>${concealedBossStats ? "?????／?????" : `${unit.experience}／${nextExperience}`}</dd></div>
      </dl>
      ${statusMarkup}
    </div>`;
}

function renderTerrainInspection(inspection: TerrainInspection): string {
  const reference = inspection.referenceUnit;
  const movement = reference
    ? inspection.traversable
      ? String(inspection.movementCost)
      : "不可進入"
    : "依職業";
  const defense = reference
    ? inspection.traversable
      ? `+${inspection.defenseBonusPercent}%（+${inspection.defenseBonusPoints}）`
      : "—"
    : "依職業";
  const aria = [
    `地形 ${inspection.terrainName}`,
    `座標 ${inspection.position.x},${inspection.position.y}`,
    reference ? `參照 ${reference.name} ${reference.className}` : "尚無參照單位",
    `移動損耗 ${movement}`,
    "攻擊加成 無",
    `防禦加成 ${defense}`,
  ].join("，");
  return `
    <section class="terrain-detail" data-testid="terrain-detail" data-terrain-slot="${inspection.terrainSlot}"
      role="status" aria-label="${aria}">
      <header><span>地形特性</span></header>
      <p class="terrain-headline">
        <b data-testid="terrain-name">${inspection.terrainName}</b><span
          class="terrain-position" data-testid="terrain-position">格 ${inspection.position.x}，${inspection.position.y}</span>
      </p>
      <dl>
        <div class="terrain-reference-row"><dt>參照</dt><dd data-testid="terrain-reference">${reference ? `${reference.name}・${reference.className}` : "未選擇單位"}</dd></div>
        <div><dt>移動損耗</dt><dd data-testid="terrain-movement-cost">${movement}</dd></div>
        <div><dt>攻擊加成</dt><dd data-testid="terrain-attack-bonus">無</dd></div>
        <div><dt>防禦加成</dt><dd data-testid="terrain-defense-bonus">${defense}</dd></div>
      </dl>
      <p class="terrain-note">移動與防禦依參照職業計算</p>
      <button type="button" class="terrain-detail-close" data-action="close-terrain-inspection"
        data-testid="close-terrain-detail" aria-label="關閉地形特性">×</button>
    </section>`;
}

interface RecordPanelConfig {
  /** 面板标题原文，例如「讀取遊戲進度」。 */
  readonly title: string;
  readonly selectedIndex: number;
  /** 槽位与翻页按钮的 `data-action`；两个表面各自路由到不同的控制器方法。 */
  readonly slotAction: string;
  readonly pageAction: string;
  readonly pageDeltaAttribute: string;
  readonly slotTestIdPrefix: string;
  readonly pageTestIdPrefix: string;
  /** 每个槽位按钮的附加属性，承载各自的索引契约。 */
  readonly slotAttributes: (index: number, slot: number) => string;
  /** 读取模式下空槽不可确认；储存模式允许覆盖。 */
  readonly disableEmptySlots: boolean;
  readonly cancelAction?: string;
  /**
   * 戰中記錄面板可直接備份全部二十槽，也可刪除游標所在的單一記錄；戰後單次存檔面板
   * 不顯示這組宿主工具。
   */
  readonly showBackupTools?: boolean;
  /**
   * 标题列右侧的现代字体状态：备份结果或写入失败提示。战中面板总有这一栏；战后面板
   * 只在有提示时才出现，平时的构图不变。
   */
  readonly status?: string;
}

// 战中「儲存記錄／讀取記錄」与战后「儲存遊戲進度」共用同一张面板：原版这两处是
// 弹出式资料面板而不是通用选单外框，列出逐槽元数据而不是单行摘要。原版五列
// 「職業/等級/經驗值/儲存次數/難度」的前三列取自保存器的工作单位快照，对复刻版
// 玩家没有辨识价值，因此按产品决定换成「關卡名／回合數」，保留后两列。
//
// 这两列取自原版存档头的 `1Ah`（DS:`2E77` 当前关卡）与 `1Ch`（DS:`2F83` 回合号，
// 即时胜利 999 写文件时序列化为 1000），两者永远描述同一关，所以「完」必须配刚打完
// 的那一关关卡名；关卡名的反查见 `saveRecordStageLabel`。
function renderRecordPanel(controller: GameController, config: RecordPanelConfig): string {
  const page = saveSlotPageIndex(config.selectedIndex);
  const start = saveSlotPageStart(config.selectedIndex);
  const rows = Array.from({ length: SAVE_SLOTS_PER_PAGE }, (_, localIndex) => {
    const index = start + localIndex;
    const slot = index + 1;
    const save = controller.readSave(slot);
    const selected = index === config.selectedIndex;
    const disabled = config.disableEmptySlots && !save;
    const cells = save
      ? `<span class="record-cell-name">${saveRecordStageLabel(save)}</span><span
          class="record-cell-round">${save.kind === "battle" ? save.battle?.round ?? 1 : "完"}</span><span
          class="record-cell-count">${save.saveCount}</span><span
          class="record-cell-difficulty">${DIFFICULTY_OPTIONS[save.difficulty].label}</span>`
      : `<span class="record-cell-empty">此處沒有記錄</span>`;
    return `<button type="button" role="menuitem" class="record-slot ${selected ? "is-selected" : ""}"
      data-action="${config.slotAction}" ${config.slotAttributes(index, slot)}
      data-testid="${config.slotTestIdPrefix}-${slot}" aria-current="${selected ? "true" : "false"}"
      ${disabled ? "disabled" : ""}><span class="record-cell-index">${slot}</span><span
        class="record-slot-bar">${cells}</span></button>`;
  }).join("");
  const cancel = config.cancelAction
    ? `<button type="button" class="record-panel-cancel" data-action="${config.cancelAction}">取 消</button>`
    : "";
  const status = config.showBackupTools || config.status
    ? `<span class="record-panel-status" data-testid="record-panel-status"
        aria-live="polite">${config.status ?? ""}</span>`
    : "";
  const backupTools = config.showBackupTools
    ? `<div class="record-panel-tools" role="group" aria-label="記錄工具">
        <button type="button" data-action="record-backup-export"
          data-testid="record-backup-export">匯 出</button>
        <button type="button" data-action="record-backup-import"
          data-testid="record-backup-import">匯 入</button>
        <button type="button" data-action="record-delete"
          data-testid="record-backup-delete" aria-label="刪除目前選取的記錄">刪 除</button>
      </div>`
    : "";
  return `<div class="record-panel-title"><strong>${config.title}</strong>${status}</div>
    <div class="record-panel-header" aria-hidden="true"><span class="record-cell-index">槽</span><span
      class="record-slot-bar"><span class="record-cell-name">關卡名</span><span
        class="record-cell-round">回合數</span><span class="record-cell-count">儲存次數</span><span
        class="record-cell-difficulty">難度</span></span></div>
    <div class="record-panel-slots">${rows}</div>
    <div class="record-panel-foot">
      ${backupTools}
      <div class="record-panel-pagination">
        <button type="button" data-action="${config.pageAction}" ${config.pageDeltaAttribute}="-1"
          data-testid="${config.pageTestIdPrefix}-previous-page" aria-label="上一頁">◀</button>
        <span data-testid="${config.pageTestIdPrefix}-page">第 ${page + 1}／${SAVE_SLOT_PAGE_COUNT} 頁</span>
        <button type="button" data-action="${config.pageAction}" ${config.pageDeltaAttribute}="1"
          data-testid="${config.pageTestIdPrefix}-next-page" aria-label="下一頁">▶</button>
      </div>
      ${cancel}
    </div>`;
}

function renderTactical(controller: GameController, underUnit = false): string {
  const markers = underUnit ? "" : controller.battle.units.map((unit) =>
    `<i class="minimap-unit side-${unit.side}" style="left:${unit.x * 3}px;top:${unit.y * 3}px" aria-hidden="true"></i>`,
  ).join("");
  const viewport = controller.cameraOrigin;
  const minimap = controller.currentStageAssets?.minimap ?? ASSETS.minimap;
  const toggleState: Record<SidePanelToggleVisualId, boolean> = {
    battleAnimation: controller.battlePresentation === "full",
    grid: controller.gridEnabled,
    edgeScroll: controller.edgeScrollEnabled,
    portraits: controller.portraitsEnabled,
  };
  const statePatches = SIDE_PANEL_TOGGLE_VISUALS.map((visual) => {
    const state = toggleState[visual.id] ? "on" : "off";
    const frame = visual.nativeFrames[state];
    return `<img
      class="tactical-panel-state"
      src="${stagedRenderAssetSource(ASSETS.tacticalPanel.states[visual.id][state])}"
      style="left:${visual.origin.x}px;top:${visual.origin.y}px;width:${visual.size.width}px;height:${visual.size.height}px"
      data-testid="tactical-panel-${visual.id}-state"
      data-state="${state}"
      data-native-frame="${frame}"
      alt=""
      aria-hidden="true"
    />`;
  }).join("");
  return `
    <div class="hud-tactical${underUnit ? " under-unit" : ""}" data-testid="tactical-hud" aria-label="戰術輔助與即時小地圖">
      ${statePatches}
      <div class="tactical-minimap" data-testid="tactical-minimap" aria-label="${controller.battle.stage.name}即時小地圖">
        <img src="${stagedRenderAssetSource(minimap)}" alt="" draggable="false" />
        ${underUnit ? "" : `<span class="minimap-viewport" style="left:${viewport.x * 3}px;top:${viewport.y * 3}px" aria-hidden="true"></span>`}
        ${underUnit ? "" : `<span class="minimap-preview" data-testid="minimap-preview" aria-hidden="true" hidden></span>`}
        ${markers}
      </div>
    </div>`;
}

function renderResult(layer: HTMLElement, controller: GameController): void {
  const phase = controller.phase;
  layer.hidden = !["defeat", "victoryFeedback", "savePrompt", "saveSlots", "quit", "nextStage"].includes(phase);
  if (layer.hidden) {
    delete layer.dataset.resultPhase;
    return;
  }
  if (phase === "savePrompt" && layer.dataset.resultPhase === "savePrompt") {
    // 選單本體已經在畫面上，這次重繪只是確定／取消的選取索引變了：原地切換
    // `is-selected`，不要整段換新節點，否則方框會被當成剛掛上的元素，
    // 讓 `native-menu-zoom-in` 的彈出動畫每次切換都重播一次。
    for (const button of layer.querySelectorAll<HTMLButtonElement>("[data-save-prompt-index]")) {
      const selected = Number(button.dataset.savePromptIndex) === controller.savePromptIndex;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-current", String(selected));
    }
    return;
  }
  layer.dataset.resultPhase = phase;
  if (phase === "defeat") {
    const text = OUTCOME_FEEDBACK_TEXT.defeat;
    layer.innerHTML = nativeFeedbackMarkup(text, "retry", "retry-button");
  } else if (phase === "victoryFeedback") {
    const text = controller.isCampaignPersistenceEnabled
      ? OUTCOME_FEEDBACK_TEXT.victory
      : "競技場測試已結束。\n可使用上方工具列返回編成，或以相同陣容重開。";
    layer.innerHTML = nativeFeedbackMarkup(text, "victory-continue", "victory-continue");
  } else if (phase === "savePrompt") {
    const text = OUTCOME_FEEDBACK_TEXT.victory;
    layer.innerHTML = `${nativeFeedbackMarkup(text)}
      <div class="native-confirm-menu action-menu native-command-menu" data-testid="save-confirm-menu"
        data-kind="confirmation" role="menu" aria-label="是否儲存">
        <button type="button" role="menuitem" data-action="save-yes" data-save-prompt-index="0" data-testid="save-yes"
          class="${controller.savePromptIndex === 0 ? "is-selected" : ""}" aria-current="${controller.savePromptIndex === 0}"><span class="native-command-label">確 定</span></button>
        <button type="button" role="menuitem" data-action="save-no" data-save-prompt-index="1" data-testid="save-no"
          class="${controller.savePromptIndex === 1 ? "is-selected" : ""}" aria-current="${controller.savePromptIndex === 1}"><span class="native-command-label">取 消</span></button>
      </div>`;
    paintNativeCommandLabels(layer);
  } else if (phase === "saveSlots") {
    layer.innerHTML = `<div class="record-panel post-save-panel" role="menu" aria-label="儲存遊戲進度">${
      renderRecordPanel(controller, {
        title: "儲存遊戲進度",
        selectedIndex: controller.postSaveSlotIndex,
        slotAction: "save-slot",
        pageAction: "post-save-page",
        pageDeltaAttribute: "data-post-save-page-delta",
        slotTestIdPrefix: "save-slot",
        pageTestIdPrefix: "post-save",
        slotAttributes: (index, slot) => `data-slot="${slot}" data-post-save-index="${index}"`,
        disableEmptySlots: false,
        status: controller.recordSaveNotice,
      })
    }</div>`;
  } else if (phase === "quit") {
    // 原版按下 `離開遊戲` 就寫 `DS:2E72='Q'` 直接回 DOS，沒有結束畫面（`input-ui.json`
    // 的 `menus.system.quitConfirmed`）。這張卡是複刻補的收尾，但它站在原版流程的
    // 終點上，所以用原版點陣字而不是宿主字體。
    layer.innerHTML = `<div class="quit-screen" data-testid="quit-screen"><h2
      data-native-text>天使帝國Ⅱ</h2><p data-native-text>已離開遊戲</p></div>`;
  } else if (phase === "nextStage") {
    if (!controller.isCampaignPersistenceEnabled) {
      layer.innerHTML = `<div class="modal-panel result-card next-card" data-testid="arena-complete-card"><span class="panel-kicker">ARENA COMPLETE</span><h2>競技場測試完成</h2><p>本次結果只存在記憶體中；請使用上方工具列返回編成或重開相同陣容。</p><div class="completion-seal">測試完成</div></div>`;
      return;
    }
    const progress = controller.currentStageProgressMetadata;
    const destinationOrdinal = progress.completedOrdinal + 1;
    const stageCode = String(destinationOrdinal).padStart(2, "0");
    if (progress.destinationId === "stage-49") {
      layer.innerHTML = `<div class="modal-panel result-card next-card" data-testid="stage49-ending-ready"><span class="panel-kicker">MAIN ENDING</span><h2>第 ${progress.completedOrdinal} 關已完成</h2><p>主線結局已接入：戰後道別、戰績回顧與條件尾聲將依序播放。</p><button type="button" class="primary-cta" data-action="start-stage49-ending" data-testid="start-stage49-ending">觀看主線結局</button><div class="completion-seal">究極女神 完成</div></div>`;
      return;
    }
    layer.innerHTML = `<div class="modal-panel result-card next-card"><span class="panel-kicker">STAGE ${stageCode}</span><h2>第 ${progress.completedOrdinal} 關已完成</h2><p>戰役進度已寫入「${progress.destinationLabel}」（${progress.destinationId}）入口；該關仍在設計凍結範圍內，尚未接入可玩流程。</p><div class="completion-seal">第 ${progress.completedOrdinal} 關完成</div></div>`;
  }
  paintNativeDomTextIn(layer);
}

function nativeFeedbackMarkup(text: string, action?: string, testId?: string): string {
  const escapedText = text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return `<div class="native-feedback" data-testid="native-feedback">
    ${animatedPortraitMarkup(46, {
      alt: "妮雅肖像",
      channel: "outcome-feedback",
      className: "feedback-portrait",
      wrapperTestId: "feedback-portrait",
    })}
    <b class="feedback-portrait-name" data-testid="feedback-portrait-name"
      data-native-text>${niaPortraitDisplayName}</b>
    <div class="dialogue-copy native-feedback-copy"><p data-testid="feedback-text" data-full-text="${escapedText}"></p></div>
    ${action ? `<button class="feedback-primary" data-action="${action}" ${testId ? `data-testid="${testId}"` : ""} aria-label="繼續"></button>` : ""}
  </div>`;
}

/** `data-action` of each unit command row, as the click dispatcher reads it. */
const UNIT_COMMAND_ACTIONS: Readonly<Record<UnitCommandId, string>> = {
  move: "move",
  attack: "attack",
  shoot: "shoot",
  technique: "technique",
  rest: "rest",
  end: "end-unit",
  undo: "undo-move",
  confirm: "confirm-move",
  cancel: "cancel-move",
};

/** `.group-command-menu button:disabled`, kept in one place so both agree. */
const DISABLED_COMMAND_INK = "#81766d";

const fullDamageNumberStyles = new Map<number, NativeDomTextStyle>();

/**
 * One stable style per ink, since the painter compares drop shadows by
 * reference: `A1E8` inks the number with palette 11 until `A237` resets
 * `DS:F93C` to 15, and every glyph gets the palette-0 `DS:F93E` shadow.
 */
function fullDamageNumberStyle(inkColorIndex: number): NativeDomTextStyle {
  const cached = fullDamageNumberStyles.get(inkColorIndex);
  if (cached) return cached;
  const ink = NATIVE_GAMEPLAY_PALETTE[inkColorIndex];
  if (!ink) throw new Error(`Damage-number ink ${inkColorIndex} is outside the gameplay palette`);
  const { glyph, shadowColorIndex } = STAGE0_FULL_COMBAT_DAMAGE_NUMBER;
  const style: NativeDomTextStyle = {
    dropShadow: {
      ink,
      shadow: NATIVE_GAMEPLAY_PALETTE[shadowColorIndex],
      shadowPasses: glyph.shadowPasses,
      inkPass: glyph.inkPass,
      advance: glyph.advance,
    },
  };
  fullDamageNumberStyles.set(inkColorIndex, style);
  return style;
}

/**
 * Repaints every command row under `menu` with the original bitmap font and the
 * original row spacing. Disabled rows keep their own ink so the greyed-out
 * 跟隨主將 still reads as unavailable without a host-font fallback.
 */
function paintNativeCommandLabels(menu: ParentNode): void {
  for (const label of menu.querySelectorAll<HTMLElement>(".native-command-label")) {
    const button = label.closest("button");
    const text = label.textContent ?? "";
    paintNativeDomText(label, nativeMenuLabelText(text), {
      ink: button?.disabled ? DISABLED_COMMAND_INK : undefined,
    }, text);
  }
}

function required<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`missing UI element ${selector}`);
  return element;
}

function bindGamepad(
  controller: GameController,
  { onInput, confirm }: { onInput: () => void; confirm: () => void },
): () => void {
  let priorButtons: boolean[] = [];
  let lastNavigation = 0;
  let animationFrame = 0;
  const poll = (time: number) => {
    const pad = navigator.getGamepads?.()[0];
    if (pad) {
      const pressed = pad.buttons.map((button) => button.pressed);
      if (isProgramPaused()) {
        priorButtons = pressed;
        animationFrame = requestAnimationFrame(poll);
        return;
      }
      const newlyPressed = (button: number) => pressed[button] && !priorButtons[button];
      if (newlyPressed(0)) { onInput(); confirm(); }
      if (newlyPressed(1)) { onInput(); controller.secondaryAction(); }
      if (controller.actionMode === "shotRoute") {
        if (newlyPressed(4)) { onInput(); controller.cycleMagicArcherRoute(-1); }
        if (newlyPressed(5)) { onInput(); controller.cycleMagicArcherRoute(1); }
      } else if (newlyPressed(5)) {
        onInput();
        void controller.focusNextUnactedAlly();
      }
      if (newlyPressed(3)) {
        onInput();
        if (controller.groupCommandOpen) controller.closeGroupCommands();
        else controller.openGroupCommands();
      }
      if (controller.actionMode !== "shotRoute" && (newlyPressed(4) || newlyPressed(8))) {
        onInput();
        if (controller.objectiveOpen) controller.closeObjectives();
        else controller.openObjectives();
      }
      if (newlyPressed(9)) {
        onInput();
        if (!controller.secondaryAction()) controller.systemAction();
      }
      const axisX = pad.axes[0] ?? 0;
      const axisY = pad.axes[1] ?? 0;
      const x = pressed[14] ? -1 : pressed[15] ? 1 : axisX;
      const y = pressed[12] ? -1 : pressed[13] ? 1 : axisY;
      if (time - lastNavigation > 150) {
        if (x < -0.6) { onInput(); controller.moveCursor({ x: -1, y: 0 }); lastNavigation = time; }
        else if (x > 0.6) { onInput(); controller.moveCursor({ x: 1, y: 0 }); lastNavigation = time; }
        else if (y < -0.6) { onInput(); controller.moveCursor({ x: 0, y: -1 }); lastNavigation = time; }
        else if (y > 0.6) { onInput(); controller.moveCursor({ x: 0, y: 1 }); lastNavigation = time; }
      }
      priorButtons = pressed;
    }
    animationFrame = requestAnimationFrame(poll);
  };
  animationFrame = requestAnimationFrame(poll);
  return () => cancelAnimationFrame(animationFrame);
}
