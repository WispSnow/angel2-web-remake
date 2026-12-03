import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  SAVE_BACKUP_FORMAT,
  SAVE_BACKUP_VERSION,
  SAVE_CONTENT_VERSION,
  SAVE_SLOT_COUNT,
  SAVE_VERSION,
} from "../../src/game/save";
import {
  DIAGONAL_EDGE_SCROLL_CURSOR_ART,
  NATIVE_POINTER_SPRITES,
  type BattlePointerCursor,
  type DiagonalEdgeScrollCursor,
} from "../../src/game/edge-scroll-cursors";
import {
  drawnFrame,
  drawnFrames,
  MAP_COMBAT_FRAME_KEYS,
  recordCanvasFrames,
} from "./canvas-frame-recorder";
import { attackOnlyAdjacentEnemy, chooseUnitCommand, enterAttackTargeting } from "./command-controls";
import { activeDialogueRecord, skipStoryDialogue } from "./dialogue-controls";
import { expectMenuOpen, settleMenuAnimation } from "./menu-controls";
import { pinNativeLineCoin, setNativeLineCoin } from "./native-line-coin";
import { readHardwarePointer } from "./pointer-controls";
import { decodeScreenshot } from "./screenshot-pixels";
import { skipOpeningToTitle } from "./startup-controls";
import { captureVisualAudit } from "./visual-audit";

// These specs assert native line windows, which REMAKE-161 opens on a
// six-in-ten coin; pin it open so each asserted window appears.
test.beforeEach(async ({ page }) => pinNativeLineCoin(page));

const EDGE_PAN_SETTLE_MS = 180;

interface DebugState {
  phase: string;
  stageId: string;
  focusId?: string;
  campaignRoute?: "stage-01" | "stage-02" | "stage-03";
  activeStoryId?: string;
  consumedEventIds: string[];
  dialogueIndex: number;
  statusMessage: string;
  actionMode: string;
  selectedId?: string;
  commandMenuKind: "initial" | "postMove";
  commandIndex: number;
  commands: Array<{ id: string; label: string }>;
  systemMenuOpen: boolean;
  systemMenuIndex: number;
  systemCommands: Array<{ id: string; label: string }>;
  settingsOpen: boolean;
  soundSettingsOpen: boolean;
  soundSettingsReturn?: "battle" | "settings";
  musicSettingsOpen: boolean;
  musicSettingsReturn?: "battle" | "settings";
  recordMenuMode?: "load" | "save";
  recordMenuReturn?: "battle" | "system";
  recordMenuIndex: number;
  dialogueSkipConfirmOpen: boolean;
  dialogueSkipConfirmIndex: number;
  quitConfirmOpen: boolean;
  quitConfirmIndex: number;
  groupCommandOpen: boolean;
  groupCommandIndex: number;
  groupCommandDialogueId?: "allRest" | "followLeader" | "freeAction";
  groupCommands: Array<{ id: string; label: string }>;
  groupLeaderId?: string;
  retreatConfirmOpen: boolean;
  retreatConfirmIndex: number;
  musicVolume: 0 | 1 | 2 | 3 | 4;
  soundEffectVolume: 0 | 1 | 2 | 3 | 4;
  speechEnabled: boolean;
  movementSoundEnabled: boolean;
  combatSoundEnabled: boolean;
  keySoundEnabled: boolean;
  audioCueLog: Array<{ sequence: number; record: number; reason: string }>;
  rngState: number;
  terrainInspection?: {
    position: { x: number; y: number };
    terrainSlot: number;
    terrainName: string;
    referenceUnit?: { id: string; name: string; classId: string; className: string };
    movementRule?: number;
    movementCost?: number;
    traversable?: boolean;
    attackBonusPercent: 0;
    defenseBonusPercent?: number;
    defenseBonusPoints?: number;
  };
  minimapPreviewOrigin?: { x: number; y: number };
  round: number;
  cursor: { x: number; y: number };
  cameraOrigin: { x: number; y: number };
  battlePresentation: "map" | "full";
  gridEnabled: boolean;
  edgeScrollEnabled: boolean;
  portraitsEnabled: boolean;
  aiDialogueEnabled: boolean;
  aiTechniqueDialogue?: {
    actionId: string;
    center: { x: number; y: number };
  };
  lastSpecialAction?: {
    actorId: string;
    actionId: string;
    target: { x: number; y: number };
    healing: number;
  };
  lastCombat?: {
    attackerId: string;
    defenderId: string;
    damage: number;
    counterDamage: number;
    counterOccurred: boolean;
    defenderDied: boolean;
    attackerDied: boolean;
  };
  combatPresentation?: {
    phase:
      | "primaryHit"
      | "primaryDamage"
      | "defenderDeath"
      | "counterHit"
      | "counterDamage"
      | "attackerDeath"
      | "fullOpen"
      | "fullWindup"
      | "fullCharge"
      | "fullImpact"
      | "fullHold"
      | "fullDefenderDeath"
      | "fullCounterWindup"
      | "fullCounterCharge"
      | "fullCounterImpact"
      | "fullCounterHold"
      | "fullAttackerDeath";
    frame: number;
    displayedAttackerLife: number;
    displayedDefenderLife: number;
    fullScene?: {
      battleKey: number;
      t: number;
      showLeftPanel: boolean;
      showRightPanel: boolean;
      showWindow: boolean;
      showScene: boolean;
      camera: number;
      sprites: Array<{
        side: "left" | "right";
        classId: number;
        set: "direct" | "plus50";
        frame: number;
        reaction?: "guard" | "hurt" | "death";
        x: number;
        lift: number;
        mirror: boolean;
        opacity: number;
      }>;
      lance?: { x: number; y: number; frame: number; side: "left" | "right" };
      particles: Array<{ x: number; y: number; frame: number }>;
      damage?: {
        amount: number;
        text: string;
        x: number;
        y: number;
        draw: number;
        inkColorIndex: number;
      };
    };
  };
  combatPresentationTrace: Array<{
    phase: NonNullable<DebugState["combatPresentation"]>["phase"];
    frame: number;
    displayedAttackerLife: number;
    displayedDefenderLife: number;
    fullScene?: NonNullable<DebugState["combatPresentation"]>["fullScene"];
  }>;
  turnTransitionPresentation?: {
    side: "player" | "enemy";
    phase: "hold" | "motion";
    frame: number;
    x?: number;
    y?: number;
    nativeTicks: number;
  };
  turnTransitionPresentationTrace: Array<{
    side: "player" | "enemy";
    phase: "hold" | "motion";
    frame: number;
    x?: number;
    y?: number;
    nativeTicks: number;
  }>;
  movementPresentation?: {
    unitId: string;
    kind: "scripted" | "player" | "allyAuto" | "enemy" | "rollback";
    path: Array<{ x: number; y: number }>;
    stepIndex: number;
  };
  reachable: Array<{ x: number; y: number }>;
  moveRangeDisplay: Array<{ x: number; y: number }>;
  targets: Array<{ x: number; y: number }>;
  promotionUnitIds: string[];
  promotionDialogueIndex?: number;
  promotionSelectionIndex: number;
  promotionTargets: Array<{ id: string; optionIndex: number }>;
  units: Array<{ id: string; side: number; classId: string; className: string; x: number; y: number; life: number; experience: number; name: string; portrait: number; acted: boolean }>;
}

const debugState = (page: Page) => page.evaluate(() => window.__ANGEL2__?.getState() as DebugState);
// A movement presentation only lives while the unit walks. Waiting for it and
// then reading `getState()` again can land after the walk ended under suite
// load, so the snapshot is serialized in the same poll that matched.
const waitForMovementState = async (
  page: Page,
  kind: NonNullable<DebugState["movementPresentation"]>["kind"],
  unitId: string | null = null,
): Promise<DebugState & { movementPresentation: NonNullable<DebugState["movementPresentation"]> }> => {
  const snapshot = await page.waitForFunction(([expectedKind, expectedUnitId]) => {
    const state = window.__ANGEL2__?.getState() as DebugState | undefined;
    const movement = state?.movementPresentation;
    if (movement?.kind !== expectedKind) return false;
    if (expectedUnitId !== null && movement.unitId !== expectedUnitId) return false;
    return JSON.stringify(state);
  }, [kind, unitId] as const);
  return JSON.parse(await snapshot.jsonValue() as string);
};
const waitForPhase = (page: Page, phase: string) => page.waitForFunction((expected) => window.__ANGEL2__?.getState().phase === expected, phase);
const clickCanvas = (page: Page, x: number, y: number) => page.getByTestId("battle-canvas").click({ position: { x, y } });
const expectNativeDialogueGeometry = async (page: Page, slot: "upper" | "lower") => {
  const placement = (selector: string) => page.locator(selector).evaluate((element) => {
    const node = element as HTMLElement;
    const parent = node.offsetParent as HTMLElement | null;
    return {
      x: node.offsetLeft + (parent?.offsetLeft ?? 0),
      y: node.offsetTop + (parent?.offsetTop ?? 0),
      width: node.offsetWidth,
      height: node.offsetHeight,
    };
  });
  const prebattle = await page.getByTestId("dialogue-layer").evaluate((layer) =>
    layer.classList.contains("prebattle"));
  const [copy, portrait] = await Promise.all([
    placement(`#dialogue-copy-${slot}`),
    placement(`#dialogue-portrait-${slot}`),
  ]);
  const expected = prebattle
    ? slot === "upper"
      ? { copy: { x: 153, y: 2 }, portrait: { x: 8, y: 18 } }
      : { copy: { x: 97, y: 260 }, portrait: { x: 512, y: 210 } }
    : slot === "upper"
      ? { copy: { x: 153, y: 10 }, portrait: { x: 32, y: 26 } }
      : { copy: { x: 97, y: 250 }, portrait: { x: 504, y: 200 } };
  expect(copy).toEqual({ ...expected.copy, width: 400, height: 86 });
  expect(portrait).toEqual({ ...expected.portrait, width: 112, height: 112 });
  if (slot === "upper") {
    expect(copy.x - (portrait.x + 115)).toBe(prebattle ? 30 : 6);
  } else {
    expect(portrait.x - (copy.x + copy.width)).toBe(prebattle ? 15 : 7);
  }
};
const finishGroupCommandDialogue = async (page: Page) => {
  const layer = page.getByTestId("dialogue-layer");
  await expect(layer).toBeVisible();
  await expect(layer).toHaveAttribute("data-source-record", "battle-command");
  const command = (await debugState(page)).groupCommandDialogueId;
  await page.getByTestId("dialogue-layer").click();
  if ((await debugState(page)).groupCommandDialogueId === command) {
    await page.getByTestId("dialogue-layer").click();
  }
  await expect.poll(async () => (await debugState(page)).groupCommandDialogueId).toBeUndefined();
};
const finishPromotionDialogue = async (page: Page) => {
  const layer = page.getByTestId("dialogue-layer");
  while (await activeDialogueRecord(page) === "promotion") {
    const before = await layer.getAttribute("data-source-wait");
    await page.getByTestId("dialogue-layer").click();
    if (
      await activeDialogueRecord(page) === "promotion"
      && await layer.getAttribute("data-source-wait") === before
    ) {
      await page.getByTestId("dialogue-layer").click();
    }
    await expect.poll(async () =>
      await activeDialogueRecord(page) === null
      || await layer.getAttribute("data-source-wait") !== before,
    ).toBe(true);
  }
  await expect(layer).toBeHidden();
  await expect(page.getByTestId("promotion-layer")).toBeVisible();
};
const confirmPromotion = async (page: Page, classId = "cavalry") => {
  if (await activeDialogueRecord(page) === "promotion") {
    await finishPromotionDialogue(page);
  }
  await expect(page.getByTestId("promotion-layer")).toBeVisible();
  await page.getByTestId(`promotion-target-${classId}`).click();
  await expect(page.getByTestId("promotion-layer")).toBeHidden();
};
const openSystemMenu = async (page: Page) => {
  const menu = page.getByTestId("system-menu");
  for (let attempt = 0; attempt < 2 && !(await debugState(page)).systemMenuOpen; attempt += 1) {
    await page.keyboard.press("Escape");
  }
  await expect.poll(async () => (await debugState(page)).systemMenuOpen).toBe(true);
  await expectMenuOpen(menu);
  await settleMenuAnimation(menu);
};
const expectNativeMenuChrome = async (menu: Locator, expectedHeight: number) => {
  await expect(menu).toHaveClass(/native-command-menu/);
  // 開闔縮放動畫期間量到的是中途尺寸；原生外框尺寸只在動畫落地後成立。
  await settleMenuAnimation(menu);
  const presentation = await menu.evaluate((element) => {
    const selected = element.querySelector<HTMLElement>("button.is-selected");
    const label = selected?.querySelector<HTMLElement>(".native-command-label");
    return {
      width: (element as HTMLElement).offsetWidth,
      height: (element as HTMLElement).offsetHeight,
      chrome: getComputedStyle(element).backgroundImage,
      selection: selected ? getComputedStyle(selected, "::before").backgroundImage : "",
      // The in-screen pointer hides the host cursor while the mouse is over the
      // screen, so read the host rule it stands in for rather than `cursor`.
      pointer: selected ? getComputedStyle(selected).getPropertyValue("--native-cursor-hand") : "",
      chromeSources: ["top", "side", "bottom"].map((part) =>
        getComputedStyle(element).getPropertyValue(`--native-command-menu-${part}-source`)),
      selectionSource: getComputedStyle(element)
        .getPropertyValue("--native-command-menu-selection-source"),
      pointerSource: getComputedStyle(element).getPropertyValue("--native-cursor-hand-source"),
      // `0000:5A97` writes the drawer's own cursor: `DS:F8BA = 選單左緣 + 0x38 - 8`
      // and `DS:F8BC = 選單上緣 + 0x14 + 0x18n`.
      labelLeftOffset: selected && label
        ? label.getBoundingClientRect().left - element.getBoundingClientRect().left
        : Number.NaN,
      // The row spacing is inside the original Big5 string (`移    動`), so the
      // label box has to be exactly as wide as the bitmap run that carries it.
      labelIsBitmap: Boolean(label?.querySelector("canvas.native-text")),
      labelWidth: label ? Math.round(label.getBoundingClientRect().width) : Number.NaN,
      labelCanvasWidth: label?.querySelector<HTMLCanvasElement>("canvas.native-text")?.width
        ?? Number.NaN,
    };
  });
  expect(presentation).toMatchObject({ width: 144, height: expectedHeight });
  expect(presentation.chrome).toContain("blob:");
  expect(presentation.selection).toContain("blob:");
  expect(presentation.pointer).toContain("blob:");
  expect(presentation.chromeSources).toEqual([
    expect.stringContaining("command-menu-top.png"),
    expect.stringContaining("command-menu-side.png"),
    expect.stringContaining("command-menu-bottom.png"),
  ]);
  expect(presentation.selectionSource).toContain("command-menu-selection.png");
  expect(presentation.pointerSource).toContain("command-menu-pointer.png");
  expect(presentation.labelIsBitmap).toBe(true);
  // The cursor origin is fixed, so every row starts here whatever it says; a
  // shorter label such as 確 定 simply ends further left than a four-cell one.
  expect(presentation.labelLeftOffset).toBe(48);
  expect(presentation.labelWidth).toBe(presentation.labelCanvasWidth);
};
const openSettingsMenu = async (page: Page) => {
  await openSystemMenu(page);
  await page.getByTestId("system-command-settings").click();
  await expect(page.getByTestId("settings-menu")).toBeVisible();
};
const closeSettingsMenu = async (page: Page) => {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("settings-menu")).toBeHidden();
  await expect(page.getByTestId("system-menu")).toBeHidden();
};
const setBattlePresentation = async (page: Page, desired: "map" | "full") => {
  if ((await debugState(page)).battlePresentation !== desired) {
    await openSettingsMenu(page);
    await page.getByTestId("presentation-button").click();
    await closeSettingsMenu(page);
  }
  expect((await debugState(page)).battlePresentation).toBe(desired);
};
const sampleTrackedUnitPosition = (page: Page) => page.evaluate(async () => {
  const canvas = document.querySelector<HTMLCanvasElement>("[data-testid=battle-canvas]");
  const samples: Array<{ x: number; y: number; cursorX: number; cursorY: number }> = [];
  const movingUnitId = window.__ANGEL2__?.getState().movementPresentation?.unitId;
  if (!movingUnitId) return samples;
  while (window.__ANGEL2__?.getState().movementPresentation?.unitId === movingUnitId) {
    const state = window.__ANGEL2__?.getState() as DebugState;
    // The movement can finish between the loop guard and this semantic-state
    // read under full-suite contention. Do not pair a stale canvas anchor with
    // the next story state's cursor after that transition.
    if (state.movementPresentation?.unitId !== movingUnitId) break;
    const x = Number(canvas?.dataset.movingUnitScreenX);
    const y = Number(canvas?.dataset.movingUnitScreenY);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      samples.push({ x, y, cursorX: state.cursor.x, cursorY: state.cursor.y });
    }
    await new Promise((resolve) => window.setTimeout(resolve, 8));
  }
  return samples;
});
const expectStableTracking = (samples: Array<{ x: number; y: number }>) => {
  // A short compressed test-mode route can expose only one browser sample
  // under full-suite CPU contention. The semantic path assertion still proves
  // movement occurred; every render that was observable must keep its anchor.
  expect(samples.length).toBeGreaterThanOrEqual(1);
  const xs = samples.map(({ x }) => x);
  const ys = samples.map(({ y }) => y);
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1.5);
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1.5);
};
const expectCursorLocked = (
  samples: Array<{ cursorX: number; cursorY: number }>,
  destination: { x: number; y: number },
) => {
  expect(samples.every(({ cursorX, cursorY }) => cursorX === destination.x && cursorY === destination.y)).toBe(true);
};

test("S00-A through S00-D: complete playable, defeat/retry, victory and save loop", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => window.__ANGEL2__?.clearSaves());
  // 畫框的 11 塊圖磚合成在同一張畫布上，非整數倍縮放才不會在接縫處裂開（見
  // `chrome-composite.ts` 與 `display-scaling.spec.ts` 的接縫回歸）。這裡確認
  // 畫框本體與原本單獨一層的雕像前景都真的畫進了這一層。
  const chromeFrame = page.getByTestId("battle-chrome-frame");
  await expect(chromeFrame).toHaveJSProperty("width", 480);
  await expect(chromeFrame).toHaveJSProperty("height", 350);
  await expect.poll(() => chromeFrame.evaluate((canvas) => {
    const context = (canvas as HTMLCanvasElement).getContext("2d");
    if (!context) return undefined;
    const opaquePixels = (x: number, y: number, width: number, height: number) => {
      const { data } = context.getImageData(x, y, width, height);
      let opaque = 0;
      for (let index = 3; index < data.length; index += 4) if (data[index] === 255) opaque += 1;
      return opaque;
    };
    return {
      // 左欄邊框在 y=200 整列不透明。
      frameColumnOpaque: opaquePixels(0, 200, 40, 1) === 40,
      // 雕像伸出戰場的那半邊有 2614 個不透明像素，其餘透空讓戰場透出。
      statueOverhangOpaque: opaquePixels(40, 140, 32, 191) > 2000,
    };
  })).toEqual({ frameColumnOpaque: true, statueOverhangOpaque: true });
  expect((await debugState(page))).toMatchObject({
    phase: "prebattleStory",
    activeStoryId: "stage-00-prebattle-story",
    consumedEventIds: ["stage-00-prebattle-story"],
  });
  const dialogueLayer = page.getByTestId("dialogue-layer");
  await expect(dialogueLayer).toBeVisible();
  await expect(dialogueLayer.getByRole("button")).toHaveCount(0);
  await dialogueLayer.click({ button: "right" });
  const skipConfirm = page.getByTestId("dialogue-skip-confirm");
  await expect(skipConfirm).toBeVisible();
  await expect(skipConfirm).toContainText("是否跳過劇情對話？");
  await expect(page.getByTestId("dialogue-skip-no")).toHaveAttribute("aria-current", "true");
  expect((await debugState(page))).toMatchObject({
    dialogueIndex: 0,
    dialogueSkipConfirmOpen: true,
    dialogueSkipConfirmIndex: 1,
  });
  await page.locator("#dialogue-skip-question").click();
  expect((await debugState(page))).toMatchObject({
    dialogueIndex: 0,
    dialogueSkipConfirmOpen: true,
  });
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("dialogue-skip-yes")).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("dialogue-skip-no")).toHaveAttribute("aria-current", "true");
  // 「是」「否」是複刻自己加的兩項：沒有原版四格 Big5 字串可抄，照著原版的
  // 「列內 44 px 起筆」畫單字會偏左 24 px。它們改成在同一個 66 px 字格框裡置中，
  // 視覺中心因此與所有原版選單列一樣落在選單中線右側 9 px。
  const skipLabels = await skipConfirm.locator(".dialogue-skip-menu").evaluate((menu) => {
    const menuBounds = menu.getBoundingClientRect();
    return [...menu.querySelectorAll<HTMLElement>(".native-command-label")].map((label) => {
      const canvas = label.querySelector<HTMLCanvasElement>("canvas.native-text");
      if (!canvas) throw new Error("跳過確認選單的標籤沒有點陣字畫布");
      return Math.round(
        canvas.getBoundingClientRect().left - menuBounds.left
        + canvas.width / 2 - menuBounds.width / 2,
      );
    });
  });
  expect(skipLabels).toEqual([9, 9]);
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-dialogue-skip-confirm.png",
  });
  await page.keyboard.press("Escape");
  await expect(skipConfirm).toBeHidden();
  await dialogueLayer.click({ button: "right" });
  await expect(skipConfirm).toBeVisible();
  await page.getByTestId("dialogue-skip-no").click();
  await expect(skipConfirm).toBeHidden();
  expect((await debugState(page))).toMatchObject({
    dialogueIndex: 0,
    dialogueSkipConfirmOpen: false,
  });
  for (let action = 0; action < 4; action += 1) await page.getByTestId("dialogue-layer").click();
  expect((await debugState(page)).dialogueIndex).toBe(2);
  await page.waitForTimeout(130);
  await expectNativeDialogueGeometry(page, "upper");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-dialogue-buttonless-upper.png",
  });
  const dialoguePortrait = page.getByTestId("dialogue-portrait-composite");
  await expect(dialoguePortrait).toBeVisible();
  const dialoguePortraitName = page.getByTestId("dialogue-portrait-name");
  await expect(dialoguePortraitName).toBeVisible();
  expect(await dialoguePortraitName.textContent()).toBe("妮  雅");
  const [portraitBounds, portraitNameBounds] = await Promise.all([
    dialoguePortrait.boundingBox(),
    dialoguePortraitName.boundingBox(),
  ]);
  expect(portraitBounds).not.toBeNull();
  expect(portraitNameBounds).not.toBeNull();
  expect(portraitNameBounds!.x).toBeCloseTo(portraitBounds!.x, 4);
  expect(portraitNameBounds!.width).toBeCloseTo(portraitBounds!.width, 4);
  expect(portraitNameBounds!.x + portraitNameBounds!.width / 2)
    .toBeCloseTo(portraitBounds!.x + portraitBounds!.width / 2, 4);
  expect(portraitNameBounds!.y).toBeCloseTo(portraitBounds!.y + 111, 4);
  const frameBackgrounds = await dialoguePortrait.evaluate((portrait) => ({
    horizontal: getComputedStyle(portrait, "::before").backgroundImage,
    sides: getComputedStyle(portrait, "::after").backgroundImage,
    topSource: getComputedStyle(portrait).getPropertyValue("--dialogue-portrait-frame-top-source"),
    nameplateSource: getComputedStyle(portrait)
      .getPropertyValue("--dialogue-portrait-frame-nameplate-source"),
    sideSource: getComputedStyle(portrait).getPropertyValue("--dialogue-portrait-frame-side-source"),
  }));
  expect(frameBackgrounds.horizontal).toContain("blob:");
  expect(frameBackgrounds.sides).toContain("blob:");
  expect(frameBackgrounds.topSource).toContain("/assets/original/dialogue/portrait-top.png");
  expect(frameBackgrounds.nameplateSource)
    .toContain("/assets/original/dialogue/portrait-nameplate.png");
  expect(frameBackgrounds.sideSource).toContain("/assets/original/dialogue/portrait-side.png");
  await expect(page.locator("#dialogue-copy-upper")).toHaveCSS(
    "background-image",
    /blob:/u,
  );
  await expect(page.locator("#dialogue-copy-upper")).toHaveCSS(
    "--dialogue-text-window-source",
    /\/assets\/original\/dialogue\/text-window\.png/u,
  );
  const dialogueFrameSizes = await dialoguePortrait.evaluate(async (portrait) => {
    const style = getComputedStyle(portrait);
    const sourceFor = (property: string) => style.getPropertyValue(property).trim()
      .replace(/^url\(["']?/u, "").replace(/["']?\)$/u, "");
    const sources = [
      "--dialogue-portrait-frame-top",
      "--dialogue-portrait-frame-nameplate",
      "--dialogue-portrait-frame-side",
      "--dialogue-text-window",
    ].map(sourceFor);
    return Promise.all(sources.map((source) => new Promise<[number, number]>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve([image.naturalWidth, image.naturalHeight]);
      image.onerror = () => reject(new Error(`failed to load ${source}`));
      image.src = source;
    })));
  });
  expect(dialogueFrameSizes).toEqual([[112, 17], [112, 23], [8, 8], [400, 86]]);
  await expect(dialoguePortrait.locator(".portrait-eye")).toHaveCount(3);
  await expect(dialoguePortrait.locator(".portrait-mouth")).toHaveCount(3);
  await expect.poll(() => dialoguePortrait.locator(".portrait-mouth").evaluateAll((images) =>
    images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0),
  )).toBe(true);
  await expect.poll(async () => Number(await dialoguePortrait.getAttribute("data-talk-count"))).toBeGreaterThan(0);
  await expect(dialoguePortrait).toHaveAttribute("data-mouth-frame", /^[12]$/);
  await dialoguePortrait.evaluate((portrait) => { portrait.setAttribute("data-force-mouth-frame", "2"); });
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-dialogue-portrait-talk.png" });
  await captureVisualAudit(dialoguePortrait, { path: "artifacts/playwright/stage0-dialogue-portrait-talk-detail.png" });
  if (await dialoguePortrait.getAttribute("data-speaking") === "true") {
    await page.getByTestId("dialogue-layer").click();
  }
  await expect(dialoguePortrait).toHaveAttribute("data-speaking", "false");
  await dialoguePortrait.evaluate((portrait) => { portrait.removeAttribute("data-force-mouth-frame"); });
  await expect(dialoguePortrait).toHaveAttribute("data-mouth-frame", "1");
  // 在页面内按 rAF 采样，把每个眨眼世代的 count 与 delay 成对取出。眨眼间隔至少
  // 220 ms，远大于一帧，所以不会漏世代。不能用两次独立的 getAttribute 分别读
  // count 和 delay：机器一忙就可能在两次读之间跨过一个世代，把同一个 delay 读两
  // 遍；而 `idleDelay` 只保证相邻世代不同，非相邻世代本就可能相等。
  const blinkGenerations = await dialoguePortrait.evaluate((portrait) =>
    new Promise<[number, number][]>((resolve) => {
      const samples = new Map<number, number>();
      // 采样器必须用 setInterval 而不是 requestAnimationFrame：整套并行时页面可能
      // 被 Chromium 判为不可见并把 rAF 节流到近乎停止，rAF 驱动的采样会连同它自己
      // 的超时检查一起挂死，把失败变成一次无信息的整测超时。
      const record = () => {
        samples.set(Number(portrait.dataset.blinkCount), Number(portrait.dataset.blinkDelayMs));
      };
      const finish = () => {
        clearInterval(interval);
        clearTimeout(guard);
        resolve([...samples].sort(([left], [right]) => left - right));
      };
      record();
      const interval = setInterval(() => {
        record();
        if (samples.size >= 3) finish();
      }, 40);
      const guard = setTimeout(finish, 10_000);
    }));
  // 采样窗口内没看到足够世代，说明眨眼时钟本身没推进；直接报出观察到的世代，
  // 不要退化成一次没有信息的超时。
  expect(blinkGenerations.length,
    `blink clock did not advance; sampled generations ${JSON.stringify(blinkGenerations)}`)
    .toBeGreaterThanOrEqual(3);
  for (const [, delayMs] of blinkGenerations) {
    expect(delayMs).toBeGreaterThanOrEqual(220);
    expect(delayMs).toBeLessThanOrEqual(520);
  }
  for (let index = 1; index < blinkGenerations.length; index += 1) {
    const [priorGeneration, priorDelay] = blinkGenerations[index - 1];
    const [generation, delayMs] = blinkGenerations[index];
    // 世代必须连号，否则下面的“相邻世代延迟不同”就不成立。
    expect(generation).toBe(priorGeneration + 1);
    expect(delayMs).not.toBe(priorDelay);
  }
  await dialoguePortrait.evaluate((portrait) => { portrait.setAttribute("data-force-blink-frame", "3"); });
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-dialogue-portrait-blink.png" });
  await dialoguePortrait.evaluate((portrait) => { portrait.removeAttribute("data-force-blink-frame"); });

  await skipStoryDialogue(page);
  const openingMovementState = await waitForMovementState(page, "scripted");
  const openingMovement = openingMovementState.movementPresentation;
  expect(openingMovementState.consumedEventIds).toEqual([
    "stage-00-prebattle-story",
    "stage-00-opening-move",
  ]);
  expect(openingMovement.path.length).toBeGreaterThan(2);
  expect(openingMovement.stepIndex).toBeLessThan(openingMovement.path.length - 1);
  for (let index = 1; index < openingMovement.path.length; index += 1) {
    const prior = openingMovement.path[index - 1];
    const current = openingMovement.path[index];
    expect(Math.abs(prior.x - current.x) + Math.abs(prior.y - current.y)).toBe(1);
  }
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-path-movement.png" });
  const openingSamples = await sampleTrackedUnitPosition(page);
  expectStableTracking(openingSamples);
  expectCursorLocked(openingSamples, openingMovement.path.at(-1)!);
  await waitForPhase(page, "openingStory");
  let state = await debugState(page);
  expect(state.cameraOrigin).toEqual({ x: 25, y: 23 });
  expect(state.units.filter((unit) => unit.side === 1)).toHaveLength(6);
  expect(state.units.filter((unit) => unit.side === 2)).toHaveLength(10);
  expect(state.units.find((unit) => unit.id === "1:0")).toMatchObject({ x: 29, y: 26 });
  expect(state).toMatchObject({
    activeStoryId: "stage-00-opening-story",
    consumedEventIds: [
      "stage-00-prebattle-story",
      "stage-00-opening-move",
      "stage-00-opening-story",
    ],
  });

  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  // Empty terrain keeps the live minimap and adds the remake terrain card in
  // the upper side-panel surface.
  await clickCanvas(page, 420, 45);
  await expect(page.getByTestId("tactical-hud")).toBeVisible();
  await expect(page.getByTestId("terrain-detail")).toBeVisible();
  await expect(page.locator(".minimap-unit")).toHaveCount(16);
  await expect.poll(() => page.getByTestId("battle-canvas").getAttribute("data-unit-life-label-count")).toBe("16");
  await expect.poll(() => page.getByTestId("battle-canvas").getAttribute("data-acted-badge-count")).toBe("0");
  await expect(page.getByTestId("unit-portrait")).toHaveCount(0);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-player.png" });

  // Native mouse habit: entering a battle-frame edge pans immediately and
  // staying there repeats, while the logical cursor and simulation stay put.
  const battleCanvas = page.getByTestId("battle-canvas");
  await battleCanvas.hover({ position: { x: 220, y: 177 } });
  const edgePanBaseline = await debugState(page);
  expect(edgePanBaseline).toMatchObject({
    actionMode: "idle",
    cursor: { x: 29, y: 26 },
    cameraOrigin: { x: 25, y: 23 },
  });
  const canvasBounds = await battleCanvas.boundingBox();
  expect(canvasBounds).not.toBeNull();

  // The complete visible location banner is part of the native lower-edge
  // hotspot, rather than leaving only its uncovered border pixels usable.
  await battleCanvas.hover({ position: { x: 240, y: 340 } });
  await expect(battleCanvas).toHaveAttribute("data-edge-pan-direction", "0,1");
  await expect.poll(async () => (await debugState(page)).cameraOrigin.y).toBeGreaterThan(edgePanBaseline.cameraOrigin.y);
  const bottomPanned = await debugState(page);
  expect(bottomPanned.cameraOrigin.x).toBe(edgePanBaseline.cameraOrigin.x);
  expect(bottomPanned.cursor).toEqual(edgePanBaseline.cursor);
  expect(bottomPanned.selectedId).toBe(edgePanBaseline.selectedId);
  expect(bottomPanned.actionMode).toBe(edgePanBaseline.actionMode);
  expect(bottomPanned.units).toEqual(edgePanBaseline.units);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-bottom-banner-edge-pan.png" });

  await page.mouse.move(canvasBounds!.x + canvasBounds!.width + 8, canvasBounds!.y + 40);
  await expect(battleCanvas).toHaveAttribute("data-edge-pan-direction", "0,0");
  const cameraAfterLeavingEdge = (await debugState(page)).cameraOrigin;
  await page.waitForTimeout(EDGE_PAN_SETTLE_MS);
  expect((await debugState(page)).cameraOrigin).toEqual(cameraAfterLeavingEdge);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  expect((await debugState(page))).toMatchObject({
    cursor: edgePanBaseline.cursor,
    cameraOrigin: edgePanBaseline.cameraOrigin,
  });

  await battleCanvas.hover({ position: { x: 5, y: 177 } });
  await expect(battleCanvas).toHaveAttribute("data-edge-pan-direction", "-1,0");
  await expect.poll(async () => (await debugState(page)).cameraOrigin.x).toBeLessThanOrEqual(23);
  const edgePanned = await debugState(page);
  expect(edgePanned.cursor).toEqual(edgePanBaseline.cursor);
  expect(edgePanned.cameraOrigin.y).toBe(edgePanBaseline.cameraOrigin.y);
  expect(edgePanned.selectedId).toBe(edgePanBaseline.selectedId);
  expect(edgePanned.actionMode).toBe(edgePanBaseline.actionMode);
  expect(edgePanned.units).toEqual(edgePanBaseline.units);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-mouse-edge-pan.png" });

  await page.mouse.move(canvasBounds!.x + canvasBounds!.width + 8, canvasBounds!.y + 40);
  await expect(battleCanvas).toHaveAttribute("data-edge-pan-direction", "0,0");
  await page.waitForTimeout(EDGE_PAN_SETTLE_MS);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  expect((await debugState(page))).toMatchObject({
    cursor: edgePanBaseline.cursor,
    cameraOrigin: edgePanBaseline.cameraOrigin,
  });

  // Hover alone replaces the live markers with the dimmed, overlaid unit detail.
  await page.getByTestId("battle-canvas").hover({ position: { x: 220, y: 177 } });
  await expect(page.getByTestId("unit-portrait")).toBeVisible();
  await expect(page.getByTestId("tactical-hud")).toHaveClass(/under-unit/);
  await expect(page.locator(".minimap-unit")).toHaveCount(0);
  const hudPortrait = page.getByTestId("unit-portrait-composite");
  await expect(hudPortrait.locator(".portrait-eye")).toHaveCount(3);
  await expect(hudPortrait.locator(".portrait-mouth")).toHaveCount(3);
  await expect(hudPortrait).toHaveAttribute("data-speaking", "false");
  await expect.poll(async () => Number(await hudPortrait.getAttribute("data-blink-count"))).toBeGreaterThan(0);
  await hudPortrait.evaluate((portrait) => { portrait.setAttribute("data-force-blink-frame", "3"); });
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-portrait-blink.png" });
  await hudPortrait.evaluate((portrait) => { portrait.removeAttribute("data-force-blink-frame"); });
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await expect(page.getByTestId("unit-portrait")).toHaveCount(0);
  await expect(page.locator(".minimap-unit")).toHaveCount(16);

  // Remake information assist: clicking an enemy previews the movement range
  // used by its current stage behavior without opening a command menu.
  await clickCanvas(page, 140, 177);
  const enemyPreview = await debugState(page);
  expect(enemyPreview).toMatchObject({ actionMode: "enemyPreview", selectedId: "2:45" });
  expect(enemyPreview.reachable.length).toBeGreaterThan(1);
  await expect(page.getByTestId("action-menu")).toBeHidden();
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-range-mode", "enemyPreview");
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-range-cell-count", String(enemyPreview.reachable.length));
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-native-dither-cell-count", "0");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-enemy-movement-preview.png" });
  await page.getByTestId("battle-canvas").click({ button: "right", position: { x: 420, y: 45 } });
  expect((await debugState(page))).toMatchObject({
    actionMode: "idle",
    selectedId: undefined,
    cursor: enemyPreview.cursor,
    reachable: [],
  });

  // Persistent text buttons are replaced by the native-style callable menu surface.
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await page.getByTestId("system-menu-button").click();
  await expect(page.getByTestId("system-menu")).toBeVisible();
  await expectNativeMenuChrome(page.getByTestId("system-menu"), 148);
  await expect(page.locator("[data-system-index]")).toHaveCount(5);
  await expect(page.getByTestId("end-turn-button")).toHaveCount(0);
  const systemMenuContained = await page.getByTestId("system-menu").evaluate((menu) => {
    const panel = menu.getBoundingClientRect();
    return [...menu.querySelectorAll("button")].every((button) => {
      const bounds = button.getBoundingClientRect();
      return bounds.left >= panel.left && bounds.right <= panel.right
        && bounds.top >= panel.top && bounds.bottom <= panel.bottom;
    });
  });
  expect(systemMenuContained).toBe(true);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-system-menu.png" });
  const cursorBeforeSystemCancel = (await debugState(page)).cursor;
  await page.getByTestId("system-menu").click({ button: "right" });
  await expect(page.getByTestId("system-menu")).toBeHidden();
  expect((await debugState(page)).cursor).toEqual(cursorBeforeSystemCancel);

  // Full-screen combat is the native and Web default. This portion of the
  // scenario explicitly selects map mode because it audits the nine-frame
  // board hit and point-drain trace.
  expect((await debugState(page)).battlePresentation).toBe("full");
  await setBattlePresentation(page, "map");

  // Main verb: selecting Nia opens the profession menu before any movement
  // range is shown, then Move enters range selection.
  await clickCanvas(page, 220, 177);
  await expect(page.getByTestId("unit-portrait")).toBeVisible();
  await expect(page.getByTestId("tactical-hud")).toHaveClass(/under-unit/);
  await expect(page.locator(".minimap-unit")).toHaveCount(0);
  await expect(page.getByTestId("exp-bar")).toBeVisible();
  await expect(page.getByTestId("system-menu")).toBeHidden();
  expect((await debugState(page))).toMatchObject({
    actionMode: "actionMenu",
    commandMenuKind: "initial",
    commandIndex: 0,
    reachable: [],
    commands: [
      { id: "move", label: "移動" },
      { id: "attack", label: "攻擊" },
      { id: "rest", label: "休息" },
    ],
  });
  await expect(page.getByTestId("action-menu")).toBeVisible();
  await expect(page.getByTestId("unit-command-move")).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("action-menu")).toHaveClass(/native-command-menu/);
  await settleMenuAnimation(page.getByTestId("action-menu"));
  const nativeMenuArt = await page.getByTestId("action-menu").evaluate((menu) => {
    const selected = menu.querySelector<HTMLElement>("button.is-selected");
    const label = selected?.querySelector<HTMLElement>(".native-command-label");
    return {
      width: menu.offsetWidth,
      height: menu.offsetHeight,
      chrome: getComputedStyle(menu).backgroundImage,
      backgroundColor: getComputedStyle(menu).backgroundColor,
      darkTexture: getComputedStyle(menu).getPropertyValue("--native-menu-dark").trim(),
      lightTexture: getComputedStyle(menu).getPropertyValue("--native-menu-light").trim(),
      selection: selected ? getComputedStyle(selected, "::before").backgroundImage : "",
      // The in-screen pointer hides the host cursor while the mouse is over the
      // screen, so read the host rule it stands in for rather than `cursor`.
      pointer: selected ? getComputedStyle(selected).getPropertyValue("--native-cursor-hand") : "",
      chromeSources: ["top", "side", "bottom"].map((part) =>
        getComputedStyle(menu).getPropertyValue(`--native-command-menu-${part}-source`)),
      selectionSource: getComputedStyle(menu)
        .getPropertyValue("--native-command-menu-selection-source"),
      pointerSource: getComputedStyle(menu).getPropertyValue("--native-cursor-hand-source"),
      duplicatePointer: label ? getComputedStyle(label, "::after").content : "",
      // `移    動` is one native Big5 string: two glyphs around four half-width
      // spaces, so a correctly drawn row is 16 + 32 + 16 plus the outline's two
      // extra columns, starting at the drawer's own `選單左緣 + 0x38 - 8`.
      labelLeft: selected && label
        ? label.getBoundingClientRect().left - menu.getBoundingClientRect().left
        : Number.NaN,
      labelTopInRow: selected && label
        ? label.getBoundingClientRect().top - selected.getBoundingClientRect().top
        : Number.NaN,
      labelCanvasWidth: label?.querySelector<HTMLCanvasElement>("canvas.native-text")?.width
        ?? Number.NaN,
      labelText: label?.textContent ?? "",
    };
  });
  expect(nativeMenuArt).toMatchObject({ width: 144, height: 100 });
  expect(nativeMenuArt.chrome).toContain("blob:");
  expect(nativeMenuArt.chrome).toContain("conic-gradient");
  expect(nativeMenuArt.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(nativeMenuArt.darkTexture).toBe("rgb(95 0 0 / 50%)");
  expect(nativeMenuArt.lightTexture).toBe("rgb(231 138 69 / 50%)");
  expect(nativeMenuArt.selection).toContain("blob:");
  expect(nativeMenuArt.pointer).toContain("blob:");
  expect(nativeMenuArt.chromeSources).toEqual([
    expect.stringContaining("command-menu-top.png"),
    expect.stringContaining("command-menu-side.png"),
    expect.stringContaining("command-menu-bottom.png"),
  ]);
  expect(nativeMenuArt.selectionSource).toContain("command-menu-selection.png");
  expect(nativeMenuArt.pointerSource).toContain("command-menu-pointer.png");
  expect(nativeMenuArt.duplicatePointer).toBe("none");
  expect(nativeMenuArt.labelLeft).toBe(48);
  expect(nativeMenuArt.labelTopInRow).toBe(4);
  expect(nativeMenuArt.labelCanvasWidth).toBe(66);
  // 48 + 66/2 against the 144-wide frame: the four-cell rows read as centred and
  // nine pixels to the right, which is what the original screenshots show.
  expect(nativeMenuArt.labelLeft + nativeMenuArt.labelCanvasWidth / 2 - nativeMenuArt.width / 2)
    .toBe(9);
  // The clipped accessible copy keeps the plain label, not the padded run.
  expect(nativeMenuArt.labelText).toBe("移動");
  const commandMenuPlacement = await page.getByTestId("action-menu").evaluate((menu) => {
    const bounds = menu.getBoundingClientRect();
    const screen = menu.closest("[data-testid=game-screen]")!.getBoundingClientRect();
    const scale = screen.width / 640;
    return {
      leftInsideBattlefield: bounds.left >= screen.left + 40 * scale,
      rightInsideBattlefield: bounds.right <= screen.left + 440 * scale,
      topInsideBattlefield: bounds.top >= screen.top + 23 * scale,
      bottomInsideBattlefield: bounds.bottom <= screen.top + 331 * scale,
    };
  });
  expect(Object.values(commandMenuPlacement).every(Boolean)).toBe(true);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-unit-command-menu.png" });
  await page.getByTestId("unit-command-move").click();
  expect((await debugState(page)).actionMode).toBe("move");
  const movementRange = (await debugState(page)).reachable;
  expect(movementRange.length).toBeGreaterThan(1);
  expect(movementRange.every((cell) => Math.abs(cell.x - 29) + Math.abs(cell.y - 26) <= 3)).toBe(true);
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-native-dither-retained-fraction", "0.25");
  expect(Number(await page.getByTestId("battle-canvas").getAttribute("data-native-dither-cell-count"))).toBeGreaterThan(0);
  // Candidate selection follows pointer hover without committing movement:
  // the native black/white cursor frame moves while the unit stays at origin.
  await page.getByTestId("battle-canvas").hover({ position: { x: 180, y: 177 } });
  expect((await debugState(page))).toMatchObject({
    actionMode: "move",
    cursor: { x: 28, y: 26 },
  });
  expect((await debugState(page)).units.find((unit) => unit.id === "1:0")).toMatchObject({ x: 29, y: 26 });
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-move-candidate-hover.png" });
  const beforeMoveCancel = await debugState(page);
  await page.getByTestId("battle-canvas").click({ button: "right", position: { x: 180, y: 177 } });
  expect((await debugState(page))).toMatchObject({
    actionMode: "actionMenu",
    commandMenuKind: "initial",
    selectedId: beforeMoveCancel.selectedId,
    cursor: beforeMoveCancel.cursor,
    reachable: [],
  });
  await page.getByTestId("unit-command-move").click();
  await page.getByTestId("battle-canvas").hover({ position: { x: 180, y: 177 } });
  await clickCanvas(page, 180, 177);
  await expectMenuOpen(page.getByTestId("action-menu"));
  // Native player 移動 reaches the shared walk playback 1000:7F72, which loads
  // E/14 and submits it once per movement — not once per step — through the
  // 移動 category gate 0000:0249.
  const afterFirstMove = await debugState(page);
  expect(afterFirstMove.audioCueLog.filter(
    ({ record, reason }) => record === 14 && reason === "player-movement",
  )).toHaveLength(1);
  expect((await debugState(page))).toMatchObject({
    actionMode: "actionMenu",
    commandMenuKind: "postMove",
    commands: [
      { id: "attack", label: "攻擊" },
      { id: "end", label: "結束" },
      { id: "undo", label: "返悔" },
    ],
  });
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-post-move-command-menu.png" });
  const movedBeforeRollback = await debugState(page);
  await page.getByTestId("battle-canvas").click({ button: "right", position: { x: 180, y: 177 } });
  await expect.poll(async () => {
    const unit = (await debugState(page)).units.find(({ id }) => id === "1:0");
    return unit ? { x: unit.x, y: unit.y } : undefined;
  }).toEqual({ x: 29, y: 26 });
  await expect.poll(async () => (await debugState(page)).actionMode).toBe("actionMenu");
  expect((await debugState(page))).toMatchObject({
    actionMode: "actionMenu",
    commandMenuKind: "initial",
    selectedId: movedBeforeRollback.selectedId,
    cursor: { x: 29, y: 26 },
  });
  // 返悔 replays the route in reverse as a remake-only presentation; the native
  // cancel paths restore the previous cell directly, so it must not request a
  // walk sound of its own [DD]. E/14 doubles as the full-combat charge cue, so
  // match the 移動-category reason rather than the record alone.
  const walkCues = (log: Array<{ record: number; reason: string }>) =>
    log.filter(({ record, reason }) => record === 14 && reason.includes("movement"));
  expect(walkCues((await debugState(page)).audioCueLog))
    .toHaveLength(walkCues(afterFirstMove.audioCueLog).length);
  await page.getByTestId("unit-command-move").click();
  await page.getByTestId("battle-canvas").hover({ position: { x: 180, y: 177 } });
  await clickCanvas(page, 180, 177);
  await expectMenuOpen(page.getByTestId("action-menu"));
  expect((await debugState(page))).toMatchObject({
    actionMode: "actionMenu",
    commandMenuKind: "postMove",
  });
  // Re-walking the same route requests the walk sound again, so the gate is per
  // movement rather than a once-per-unit or once-per-turn latch.
  expect((await debugState(page)).audioCueLog.filter(
    ({ record, reason }) => record === 14 && reason === "player-movement",
  )).toHaveLength(2);
  await page.locator("[data-action=attack]").click();
  await expect.poll(async () => (await debugState(page)).units.find((unit) => unit.id === "1:0")?.acted).toBe(true);
  await expect(page.getByTestId("combat-presentation")).toBeHidden();
  await page.waitForFunction(() => !window.__ANGEL2__?.getState().combatPresentation);
  const promotionDialogue = page.getByTestId("dialogue-layer");
  await expect(promotionDialogue).toBeVisible();
  await expect(promotionDialogue).toHaveAttribute("data-source-record", "promotion");
  await expect(promotionDialogue).toHaveAttribute("data-source-address", "0000:0487");
  await expect(promotionDialogue).toHaveAttribute("data-source-wait", "1");
  await expect(page.getByTestId("promotion-layer")).toBeHidden();
  await page.getByTestId("dialogue-layer").click();
  await expect(page.locator("#dialogue-text")).toHaveText(
    "我的經驗值已達到轉職的目標，\n應該選擇甚麼職業？",
  );
  await expect(page.getByTestId("dialogue-portrait-composite")).toHaveAttribute(
    "data-portrait-record",
    "46",
  );
  await expectNativeDialogueGeometry(page, "upper");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-nia-promotion-dialogue.png",
  });
  await page.getByTestId("dialogue-layer").click();
  await expect(page.getByTestId("promotion-layer")).toBeVisible();
  await expect(promotionDialogue).toBeHidden();
  expect((await debugState(page))).toMatchObject({
    phase: "player",
    promotionUnitIds: ["1:0"],
    promotionTargets: [
      { id: "cavalry", optionIndex: 0 },
      { id: "warrior", optionIndex: 1 },
      { id: "archer", optionIndex: 2 },
      { id: "sister", optionIndex: 3 },
    ],
  });
  const promotionLayer = page.getByTestId("promotion-layer");
  const promotionMenu = page.getByTestId("promotion-native-menu");
  const promotionFrame = page.getByTestId("promotion-native-frame");
  await expect(promotionLayer.locator("h2, .promotion-current")).toHaveCount(0);
  await expect(promotionLayer).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(promotionMenu).toHaveAttribute("data-source-address", "0000:0794");
  await expect(promotionMenu).toHaveAttribute("data-source-resource", "A/0006");
  await expect(promotionFrame).toHaveAttribute("src", /^blob:/u);
  await expect(promotionFrame).toHaveAttribute(
    "data-source-url",
    "/assets/original/promotion-menu-frame.png",
  );
  expect(await promotionMenu.evaluate((menu) => ({
    left: (menu as HTMLElement).offsetLeft,
    top: (menu as HTMLElement).offsetTop,
    width: (menu as HTMLElement).offsetWidth,
    height: (menu as HTMLElement).offsetHeight,
    frame: (() => {
      const image = menu.querySelector<HTMLImageElement>(".promotion-native-frame");
      return image ? [image.naturalWidth, image.naturalHeight] : null;
    })(),
    optionsOrigin: (() => {
      const options = menu.querySelector<HTMLElement>(".promotion-options");
      return options ? [options.offsetLeft, options.offsetTop] : null;
    })(),
    options: [...menu.querySelectorAll<HTMLElement>(".promotion-option")].map((option) => ({
      left: option.offsetLeft,
      top: option.offsetTop,
      width: option.offsetWidth,
      height: option.offsetHeight,
    })),
  }))).toEqual({
    left: 160,
    top: 110,
    width: 332,
    height: 126,
    frame: [332, 126],
    optionsOrigin: [20, 20],
    options: [0, 1, 2, 3].map((index) => ({
      left: index * 56,
      top: 0,
      width: 48,
      height: 52,
    })),
  });
  for (const classId of ["cavalry", "warrior", "archer", "sister"] as const) {
    const image = page.getByTestId(`promotion-image-${classId}`);
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute("src", /^blob:/u);
    await expect(image).toHaveAttribute(
      "data-source-url",
      new RegExp(`unit-ally-${classId}\\.png$`),
    );
    expect(await image.evaluate((element: HTMLImageElement) => ({
      naturalWidth: element.naturalWidth,
      naturalHeight: element.naturalHeight,
      imageRendering: getComputedStyle(element).imageRendering,
    }))).toEqual({
      naturalWidth: 40,
      naturalHeight: 43,
      imageRendering: "pixelated",
    });
  }
  await expect(page.getByTestId("promotion-target-cavalry")).toHaveAccessibleName(
    /騎兵.*等級 1.*攻擊 55（\+9）.*生命上限 200（\+10）/,
  );
  await expect(page.getByTestId("promotion-target-cavalry")).toHaveCSS(
    "background-color",
    "rgb(40, 130, 0)",
  );
  await expect(page.getByTestId("promotion-target-warrior")).toHaveCSS(
    "background-color",
    "rgb(93, 65, 49)",
  );
  const cavalryDetails = page.getByTestId("promotion-details-cavalry");
  for (const details of await promotionLayer.locator(".promotion-option-details").all()) {
    await expect(details).toBeHidden();
  }
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-promotion-choice.png",
  });
  await page.getByTestId("promotion-target-cavalry").hover();
  await expect(cavalryDetails).toBeVisible();
  await expect(cavalryDetails).toContainText("轉職後　等級 1　攻 55（+9）");
  await expect(cavalryDetails).not.toContainText("選擇後經驗歸零");
  const cavalryGeometry = await Promise.all([
    page.getByTestId("promotion-target-cavalry").boundingBox(),
    cavalryDetails.boundingBox(),
  ]);
  expect(cavalryGeometry[0]).not.toBeNull();
  expect(cavalryGeometry[1]).not.toBeNull();
  expect(cavalryGeometry[1]!.x + cavalryGeometry[1]!.width / 2).toBeCloseTo(
    cavalryGeometry[0]!.x + cavalryGeometry[0]!.width / 2,
    0,
  );
  expect(cavalryGeometry[1]!.y - (cavalryGeometry[0]!.y + cavalryGeometry[0]!.height))
    .toBeCloseTo(5, 0);
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-promotion-hover-details.png",
  });
  await page.mouse.move(0, 0);
  await expect(cavalryDetails).toBeHidden();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("promotion-target-warrior")).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("promotion-target-archer")).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("promotion-target-warrior")).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("promotion-target-cavalry")).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Alt");
  await expect(page.getByTestId("promotion-layer")).toBeVisible();
  await confirmPromotion(page);
  state = await debugState(page);
  expect(state.lastCombat?.counterOccurred).toBe(true);
  expect(state.combatPresentationTrace.filter(({ phase }) => phase === "primaryHit").map(({ frame }) => frame)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  expect(state.combatPresentationTrace.filter(({ phase }) => phase === "counterHit").map(({ frame }) => frame)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  expect(state.combatPresentationTrace.filter(({ phase }) => phase === "primaryDamage")).toHaveLength(state.lastCombat!.damage);
  expect(state.combatPresentationTrace.filter(({ phase }) => phase === "counterDamage")).toHaveLength(state.lastCombat!.counterDamage);
  expect(state.combatPresentationTrace.some(({ phase }) => phase === "defenderDeath")).toBe(false);
  expect(state.units.find((unit) => unit.id === "1:0")).toMatchObject({ x: 28, y: 26 });
  expect(state.units.find((unit) => unit.id === "1:0")).toMatchObject({
    classId: "cavalry",
    className: "騎兵",
    experience: 0,
    acted: true,
  });
  expect(state.units.find((unit) => unit.id === "2:45")!.life).toBeLessThan(160);
  await expect.poll(() => page.getByTestId("battle-canvas").getAttribute("data-unit-life-label-count")).toBe("16");
  await expect.poll(() => page.getByTestId("battle-canvas").getAttribute("data-acted-badge-count")).toBe("1");
  await expect.poll(() => page.getByTestId("battle-canvas").getAttribute("data-acted-badge-geometry")).toBe("-22,-15,16,14");
  await clickCanvas(page, 180, 177);
  await expect(page.getByTestId("exp-bar").locator("i")).not.toHaveAttribute("style", "height:0%" );
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-experience-hud.png" });
  await clickCanvas(page, 420, 45);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-acted-marker.png" });

  // On-demand objective layer preserves the battle phase.
  await openSystemMenu(page);
  await page.getByTestId("system-command-objectives").click();
  await expect(page.getByTestId("objective-panel")).toBeVisible();
  expect((await debugState(page)).phase).toBe("player");
  const cursorBeforeObjectiveCancel = (await debugState(page)).cursor;
  await page.getByTestId("objective-panel").click({ button: "right" });
  await expect(page.getByTestId("objective-panel")).toBeHidden();
  expect((await debugState(page)).cursor).toEqual(cursorBeforeObjectiveCancel);

  // S00-B: the native all-rest group command replaces a side-effect-free
  // generic end turn, then behavior 12 moves every enemy.
  await page.keyboard.press("g");
  await expect(page.getByTestId("group-command-menu")).toBeVisible();
  expect((await debugState(page))).toMatchObject({
    groupCommandOpen: true,
    groupCommandIndex: 0,
    groupCommands: [
      { id: "allRest", label: "全部休息" },
      { id: "followLeader", label: "跟隨主將" },
      { id: "freeAction", label: "自由行動" },
      { id: "retreat", label: "全面徹退" },
    ],
  });
  // This path last focused a non-player cell, which remains outside the Web
  // semantic target guard. REMAKE-131's spent ally path is covered below.
  await expect(page.getByTestId("group-command-followLeader")).toBeDisabled();
  await expect(page.getByTestId("group-command-menu")).toHaveClass(/native-command-menu/);
  await expect(page.getByTestId("group-command-menu")).toHaveCSS("width", "144px");
  await expect(page.getByTestId("group-command-menu")).toHaveCSS("height", "124px");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-group-command-menu.png" });
  await page.keyboard.press("g");
  await expect(page.getByTestId("group-command-menu")).toBeHidden();
  const beforeAllRest = await debugState(page);
  await page.getByTestId("all-rest-hotspot").click();
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-address", "DS:86E4");
  await expect(page.getByTestId("dialogue-window-upper")).toContainText(
    "大家聽著！\n所有還未行動的人在原地休息，補充體力．",
  );
  await expect(page.getByTestId("dialogue-portrait-composite")).toHaveAttribute("data-portrait-record", "46");
  expect((await debugState(page))).toMatchObject({
    phase: "player",
    round: beforeAllRest.round,
    units: beforeAllRest.units,
    rngState: beforeAllRest.rngState,
    groupCommandDialogueId: "allRest",
  });
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-all-rest-command-dialogue.png" });
  await finishGroupCommandDialogue(page);
  const enemyMovementState = await waitForMovementState(page, "enemy", "2:15");
  const enemyMovement = enemyMovementState.movementPresentation;
  expect(enemyMovement.unitId).toBe("2:15");
  const enemyDestination = enemyMovement.path.at(-1)!;
  expect(enemyMovementState.cursor).toEqual(enemyDestination);
  const enemySamples = await sampleTrackedUnitPosition(page);
  // This test-mode route can finish between the captured semantic state and
  // the in-page sampler. Opening movement above retains the full visual anchor
  // gate; if this shorter route is still observable, audit every sample too.
  if (enemySamples.length > 0) {
    expectStableTracking(enemySamples);
    expectCursorLocked(enemySamples, enemyDestination);
  }
  await waitForPhase(page, "round2Story");
  state = await debugState(page);
  expect(state.round).toBe(2);
  expect(state).toMatchObject({
    activeStoryId: "stage-00-round-2-story",
    consumedEventIds: [
      "stage-00-prebattle-story",
      "stage-00-opening-move",
      "stage-00-opening-story",
      "stage-00-round-2-story",
    ],
  });
  expect(state.units.find((unit) => unit.id === "2:41")!.y).toBeGreaterThan(39);
  expect(state.units.filter((unit) => unit.side === 1).every((unit) => !unit.acted)).toBe(true);

  // Units that begin round 2 inside an enemy control zone may leave their
  // origin; only control-zone cells entered during the move stop expansion.
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await clickCanvas(page, 220, 177);
  expect((await debugState(page)).actionMode).toBe("actionMenu");
  await page.getByTestId("unit-command-move").click();
  expect((await debugState(page)).actionMode).toBe("move");
  expect((await debugState(page)).reachable.length).toBeGreaterThan(1);
  await page.keyboard.press("Escape");
  expect((await debugState(page)).actionMode).toBe("actionMenu");
  await page.keyboard.press("Escape");
  await clickCanvas(page, 180, 133);
  expect((await debugState(page)).actionMode).toBe("actionMenu");
  await page.getByTestId("unit-command-move").click();
  expect((await debugState(page)).actionMode).toBe("move");
  expect((await debugState(page)).reachable.length).toBeGreaterThan(1);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-round2-zoc-origin.png" });

  // S00-C: exact defeat wording and fixed-roster retry.
  await page.evaluate(() => window.__ANGEL2__?.forceDefeat());
  await expect(page.getByTestId("native-feedback")).toBeVisible();
  await page.getByTestId("retry-button").click();
  await expect(page.getByTestId("feedback-text")).toContainText("我太低辜敵人的實力");
  await page.getByTestId("retry-button").click();
  await waitForPhase(page, "openingStory");
  state = await debugState(page);
  expect(state.round).toBe(1);
  expect(state.units.filter((unit) => unit.side === 1)).toHaveLength(6);
  expect(state.units.filter((unit) => unit.side === 2)).toHaveLength(10);

  // S00-D: leave one legal target, finish it through the real attack UI, then save.
  await skipStoryDialogue(page);
  await page.evaluate(() => window.__ANGEL2__?.forceVictorySetup());
  await setBattlePresentation(page, "full");
  await clickCanvas(page, 220, 177);
  await clickCanvas(page, 220, 177);
  await page.locator("[data-action=attack]").click();
  await expect(page.getByTestId("combat-presentation")).toBeVisible();
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-full-combat.png" });
  await confirmPromotion(page);
  await waitForPhase(page, "victoryStory");
  expect((await debugState(page))).toMatchObject({
    activeStoryId: "stage-00-victory-story",
    consumedEventIds: [
      "stage-00-prebattle-story",
      "stage-00-opening-move",
      "stage-00-opening-story",
      "stage-00-victory-story",
    ],
  });
  await skipStoryDialogue(page);
  await page.getByTestId("victory-continue").click();
  await page.getByTestId("victory-continue").click();
  await page.getByTestId("save-yes").click();
  await expect(page.locator("[data-action=save-slot]")).toHaveCount(5);
  await expect(page.getByTestId("post-save-page")).toHaveText("第 1／4 頁");
  await page.getByTestId("post-save-next-page").click();
  await page.getByTestId("post-save-next-page").click();
  await page.getByTestId("post-save-next-page").click();
  await expect(page.getByTestId("post-save-page")).toHaveText("第 4／4 頁");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-post-save-page-4.png",
  });
  await page.getByTestId("save-slot-20").click();
  await waitForPhase(page, "prebattleStory");
  expect((await debugState(page))).toMatchObject({
    campaignRoute: "stage-01",
    activeStoryId: "stage-01-prebattle-story",
    consumedEventIds: ["stage-01-prebattle-story"],
  });
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-record", "4");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("angel2.save.20") ?? "null"));
  expect(saved).toMatchObject({
    format: "ANGEL2-web-save",
    version: SAVE_VERSION,
    contentVersion: SAVE_CONTENT_VERSION,
    kind: "completed",
    stageId: "stage-01",
    stageLabel: "騎士城堡前",
    ruleset: "stableRemake",
    // First record written in this campaign; the post-victory writer advances
    // the same cumulative count the stage-49 epilogue reads.
    saveCount: 1,
    rngCalls: expect.any(Number),
    stageProgress: 0,
    consumedEventIds: [],
  });
  expect(saved.roster).toHaveLength(75);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage1-prebattle-entry.png" });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("REMAKE-015: clicking empty terrain shows class-specific traits in the side panel", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  const baseline = await debugState(page);
  await clickCanvas(page, 420, 45);
  const inspected = await debugState(page);
  expect(inspected.terrainInspection).toMatchObject({
    terrainName: "宮殿地面",
    referenceUnit: { id: "1:0", name: "妮雅", classId: "soldier", className: "士兵" },
    attackBonusPercent: 0,
  });
  expect(inspected.actionMode).toBe("idle");
  expect(inspected.units).toEqual(baseline.units);
  expect(inspected.rngState).toBe(baseline.rngState);

  const detail = page.getByTestId("terrain-detail");
  const terrain = inspected.terrainInspection!;
  await expect(detail).toBeVisible();
  await expect(page.getByTestId("game-screen")).toHaveAttribute("data-hud-mode", "terrain");
  await expect(page.getByTestId("terrain-name")).toHaveText("宮殿地面");
  await expect(detail).toHaveAttribute("data-terrain-slot", String(terrain.terrainSlot));
  await expect(detail).not.toContainText(/槽\s*\d+/);
  await expect(page.getByTestId("terrain-position"))
    .toHaveText(`格 ${terrain.position.x}，${terrain.position.y}`);
  await expect(page.getByTestId("terrain-reference")).toHaveText("妮雅・士兵");
  await expect(page.getByTestId("terrain-movement-cost"))
    .toHaveText(terrain.traversable ? String(terrain.movementCost) : "不可進入");
  await expect(page.getByTestId("terrain-attack-bonus")).toHaveText("無");
  await expect(page.getByTestId("terrain-defense-bonus")).toHaveText(
    terrain.traversable
      ? `+${terrain.defenseBonusPercent}%（+${terrain.defenseBonusPoints}）`
      : "—",
  );
  await expect(page.getByTestId("tactical-minimap")).toBeVisible();
  await expect(page.locator(".minimap-unit")).toHaveCount(16);
  await expect(page.locator("[data-side-panel-hotspot]:visible")).toHaveCount(0);
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-terrain-inspection.png",
  });

  await page.getByTestId("close-terrain-detail").click();
  await expect(detail).toBeHidden();
  expect((await debugState(page)).terrainInspection).toBeUndefined();
  await page.keyboard.press(" ");
  await expect(page.getByTestId("terrain-detail")).toBeVisible();

  await page.keyboard.press("g");
  await expect(page.getByTestId("terrain-detail")).toBeHidden();
  await expect(page.getByTestId("group-command-menu")).toBeVisible();
  await page.keyboard.press("g");
  await page.keyboard.press(" ");
  await expect(page.getByTestId("terrain-detail")).toBeVisible();

  await clickCanvas(page, 220, 177);
  await expect(page.getByTestId("terrain-detail")).toBeHidden();
  await expect(page.getByTestId("action-menu")).toBeVisible();
  expect((await debugState(page)).terrainInspection).toBeUndefined();
});

test("S00-E: keyboard objectives and responsive reduced-motion layout preserve the 640×350 simulation surface", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?test=1&skipStartup=1");
  await expect(page.getByTestId("dialogue-layer")).toBeVisible();
  await expect(page.locator("#dialogue-text")).toBeVisible();
  await page.keyboard.press(" ");
  expect((await debugState(page)).dialogueIndex).toBe(0);
  await expect(page.locator("#dialogue-text")).toContainText("寬廣走廊");
  await page.keyboard.press(" ");
  expect((await debugState(page)).dialogueIndex).toBe(1);
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  const reducedMotionPortrait = page.getByTestId("unit-portrait-composite");
  await expect(reducedMotionPortrait).toBeVisible();
  await expect.poll(async () => Number(await reducedMotionPortrait.getAttribute("data-blink-count"))).toBeGreaterThan(0);
  await reducedMotionPortrait.evaluate((portrait) => { portrait.setAttribute("data-force-blink-frame", "3"); });
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-reduced-motion-portrait-blink.png" });
  await reducedMotionPortrait.evaluate((portrait) => { portrait.removeAttribute("data-force-blink-frame"); });

  await page.keyboard.press("o");
  await expect(page.getByTestId("objective-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("objective-panel")).toBeHidden();

  const inputBaseline = await debugState(page);
  await page.keyboard.press("w");
  await page.keyboard.press("d");
  await page.keyboard.press("s");
  await page.keyboard.press("a");
  await page.keyboard.press("Home");
  await page.keyboard.press("PageDown");
  expect((await debugState(page)).cursor).toEqual(inputBaseline.cursor);

  await page.keyboard.press("g");
  await expect(page.getByTestId("group-command-menu")).toBeVisible();
  await page.keyboard.press("g");
  await expect(page.getByTestId("group-command-menu")).toBeHidden();

  await page.keyboard.press("F4");
  await expect(page.getByTestId("retreat-confirm")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("retreat-confirm")).toBeHidden();

  await page.keyboard.press("e");
  await expect(page.getByTestId("sound-settings-menu")).toBeVisible();
  expect((await debugState(page))).toMatchObject({
    soundSettingsOpen: true,
    speechEnabled: inputBaseline.speechEnabled,
    movementSoundEnabled: inputBaseline.movementSoundEnabled,
    combatSoundEnabled: inputBaseline.combatSoundEnabled,
    keySoundEnabled: inputBaseline.keySoundEnabled,
  });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("sound-settings-menu")).toBeHidden();
  await page.keyboard.press("m");
  await expect(page.getByTestId("music-settings-menu")).toBeVisible();
  expect((await debugState(page)).musicVolume).toBe(inputBaseline.musicVolume);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("music-settings-menu")).toBeHidden();

  await page.keyboard.press(" ");
  await expect(page.getByTestId("action-menu")).toBeVisible();
  expect((await debugState(page))).toMatchObject({ actionMode: "actionMenu", commandIndex: 0 });
  await page.keyboard.press("ArrowDown");
  expect((await debugState(page)).commandIndex).toBe(1);
  await expect(page.getByTestId("unit-command-attack")).toHaveAttribute("aria-current", "true");
  const beforeRightCycle = await debugState(page);
  await page.getByTestId("battle-canvas").click({ button: "right", position: { x: 220, y: 177 } });
  expect((await debugState(page))).toMatchObject({
    actionMode: "idle",
    cursor: beforeRightCycle.cursor,
  });
  await expect(page.getByTestId("action-menu")).toBeHidden();

  const rightClickFocusOrder = [
    { x: 27, y: 25 },
    { x: 21, y: 27 },
    { x: 28, y: 29 },
    { x: 27, y: 32 },
    { x: 22, y: 37 },
    { x: 29, y: 26 },
  ];
  for (const [index, expectedCursor] of rightClickFocusOrder.entries()) {
    await page.getByTestId("battle-canvas").click({ button: "right", position: { x: 220, y: 177 } });
    await expect.poll(async () => (await debugState(page)).cursor).toEqual(expectedCursor);
    expect((await debugState(page))).toMatchObject({
      actionMode: "idle",
      systemMenuOpen: false,
    });
    if (index === 0) {
      await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-right-click-next-ally.png" });
    }
  }
  const afterRightCycle = await debugState(page);
  expect(afterRightCycle.units).toEqual(beforeRightCycle.units);
  expect(afterRightCycle.rngState).toBe(beforeRightCycle.rngState);

  // Backspace performs the contextual cancel without opening the system menu;
  // once the action layer is gone, Esc opens the battle system menu.
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("system-menu")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("system-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("system-menu")).toBeHidden();

  const dimensions = await page.getByTestId("battle-canvas").evaluate((canvas) => ({
    logicalWidth: (canvas as HTMLCanvasElement).width,
    logicalHeight: (canvas as HTMLCanvasElement).height,
    visualWidth: canvas.getBoundingClientRect().width,
  }));
  expect(dimensions.logicalWidth).toBe(640);
  expect(dimensions.logicalHeight).toBe(350);
  expect(dimensions.visualWidth).toBeLessThanOrEqual(390);
  expect((await debugState(page)).cameraOrigin).toEqual({ x: 25, y: 23 });
  await captureVisualAudit(page, { path: "artifacts/playwright/stage0-mobile.png", fullPage: true });
});

test("S00-F: named cavalry identity and route evacuation are visible end to end", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  for (let step = 0; step < 6; step += 1) await page.keyboard.press("ArrowLeft");
  for (let step = 0; step < 6; step += 1) await page.keyboard.press("ArrowDown");
  await expect(page.getByText("騎兵／哈釘", { exact: true })).toBeVisible();
  await expect(page.getByTestId("unit-portrait"))
    .toHaveAttribute("data-source-url", "/assets/original/portraits/0015/base.png");
  await expect(page.getByTestId("unit-portrait")).toHaveAttribute("src", /^blob:/u);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-hading.png" });

  await page.evaluate(() => window.__ANGEL2__?.forceEvacuationSetup());
  expect((await debugState(page)).units.filter((unit) => unit.side === 2)).toHaveLength(1);
  await page.keyboard.press("F1");
  const enemyMovement = (await waitForMovementState(page, "enemy")).movementPresentation;
  expect(enemyMovement.path.length).toBeGreaterThan(1);
  expect(enemyMovement.path.at(-1)).toEqual({ x: 24, y: 47 });
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-enemy-route-movement.png" });
  await waitForPhase(page, "victoryStory");
  const evacuated = await debugState(page);
  expect(evacuated.units.filter((unit) => unit.side === 2)).toHaveLength(0);
  expect(evacuated.round).toBe(1);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-evacuation-victory.png" });
});

test("turn handoff replays the native A/19 runners, hops, shadow and A/26 edge dust", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  await page.keyboard.press("g");
  await expect(page.getByTestId("group-command-menu")).toBeVisible();
  await page.getByTestId("group-command-allRest").click();
  await finishGroupCommandDialogue(page);
  await page.waitForFunction(() => {
    const transition = window.__ANGEL2__?.getState().turnTransitionPresentation;
    return transition?.side === "enemy"
      && transition.phase === "motion"
      && transition.x <= 250
      && transition.x >= 110;
  }, undefined, { polling: 10 });

  const enemyFrame = await debugState(page);
  expect(enemyFrame.phase).toBe("allyAuto");
  expect(enemyFrame.turnTransitionPresentation).toMatchObject({
    side: "enemy",
    phase: "motion",
    nativeTicks: 10,
  });
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-turn-transition-side", "enemy");
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-turn-transition-sprite-count", "2");
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-turn-transition-dust-count", "6");
  expect(await page.getByTestId("battle-canvas").evaluate((canvas) => {
    const transition = window.__ANGEL2__?.getState().turnTransitionPresentation;
    return {
      screenOffsetX: Number((canvas as HTMLCanvasElement).dataset.turnTransitionScreenX)
        - transition.x,
      screenOffsetY: Number((canvas as HTMLCanvasElement).dataset.turnTransitionScreenY)
        - transition.y,
      clip: (canvas as HTMLCanvasElement).dataset.turnTransitionClip,
    };
  })).toEqual({ screenOffsetX: 40, screenOffsetY: -45, clip: "40,155,400,132" });
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-turn-transition-enemy.png",
  });
  await page.waitForFunction((frame) => {
    const transition = window.__ANGEL2__?.getState().turnTransitionPresentation;
    return transition?.side === "enemy"
      && transition.phase === "motion"
      && transition.frame > frame;
  }, enemyFrame.turnTransitionPresentation!.frame, { polling: 10 });
  const enemyLaterFrame = await debugState(page);
  expect(enemyLaterFrame.units).toEqual(enemyFrame.units);
  expect(enemyLaterFrame.rngState).toBe(enemyFrame.rngState);
  expect(enemyLaterFrame.round).toBe(enemyFrame.round);

  await page.waitForFunction(() => {
    const transition = window.__ANGEL2__?.getState().turnTransitionPresentation;
    return transition?.side === "player"
      && transition.phase === "motion"
      && transition.x >= 95
      && transition.x <= 225;
  }, undefined, { polling: 10 });
  const playerFrame = await debugState(page);
  expect(playerFrame.phase).toBe("enemy");
  expect(playerFrame.turnTransitionPresentation).toMatchObject({
    side: "player",
    phase: "motion",
    nativeTicks: 10,
  });
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-turn-transition-side", "player");
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-turn-transition-sprite-count", "2");
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-turn-transition-dust-count", "6");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-turn-transition-player.png",
  });
  await page.waitForFunction((frame) => {
    const transition = window.__ANGEL2__?.getState().turnTransitionPresentation;
    return transition?.side === "player"
      && transition.phase === "motion"
      && transition.frame > frame;
  }, playerFrame.turnTransitionPresentation!.frame, { polling: 10 });
  const playerLaterFrame = await debugState(page);
  expect(playerLaterFrame.units).toEqual(playerFrame.units);
  expect(playerLaterFrame.rngState).toBe(playerFrame.rngState);
  expect(playerLaterFrame.round).toBe(playerFrame.round);

  await waitForPhase(page, "round2Story");
  const completed = await debugState(page);
  expect(completed.turnTransitionPresentation).toBeUndefined();
  expect(completed.turnTransitionPresentationTrace).toHaveLength(21);
  expect(completed.turnTransitionPresentationTrace[0]).toEqual({
    side: "player",
    phase: "hold",
    frame: -1,
    nativeTicks: 100,
  });
});

// 通用单位按职业显示通用肖像，转职当场就换图。资源门原本只备在场单位的当前肖像，
// 士兵A 转成修女后右栏肖像会绕过租约直接请求原始 URL。
test("S00-V: a generic soldier promoted in stage 0 shows its class portrait from the staged pack", async ({ page }) => {
  const originalPortraitImages: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "image" && path.startsWith("/assets/original/portraits/")) {
      originalPortraitImages.push(path);
    }
  });
  await page.goto("/?debugScenario=stage-00-player&difficulty=0&test=1");
  await waitForPhase(page, "player");
  await page.evaluate(() => window.__ANGEL2__?.forcePromotionThreshold("1:40"));
  await page.getByTestId("battle-canvas").focus();
  await page.keyboard.press(" ");
  await page.getByTestId("unit-command-rest").click();
  await confirmPromotion(page, "sister");
  await expect.poll(async () => (await debugState(page)).units
    .find(({ id }) => id === "1:40")).toMatchObject({ classId: "sister", portrait: 50 });

  const portrait = page.getByTestId("unit-portrait");
  await expect(portrait).toHaveAttribute("data-source-url", "/assets/original/portraits/0050/base.png");
  await expect(portrait).toHaveAttribute("src", /^blob:/u);
  await expect.poll(() => page.getByTestId("unit-portrait-composite").locator("img").evaluateAll(
    (images) => images.every((image) => (image as HTMLImageElement).src.startsWith("blob:")),
  )).toBe(true);
  await page.waitForTimeout(120);
  expect(originalPortraitImages).toEqual([]);
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-promoted-generic-portrait.png",
  });
});

test("S00-G: group commands provide allied AI handoff and confirmed retreat", async ({ page }) => {
  const enterPlayerPhase = async () => {
    await page.goto("/?test=1&skipStartup=1");
    await skipStoryDialogue(page);
    await waitForPhase(page, "openingStory");
    await skipStoryDialogue(page);
    await waitForPhase(page, "player");
  };

  await enterPlayerPhase();
  const initial = await debugState(page);
  // Reproduce the shipping mouse route: hovering empty ground restores the
  // tactical desk before the player clicks its map/group-command object.
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await expect(page.getByTestId("game-screen")).toHaveAttribute("data-side-panel-hotspots", "active");
  await page.getByTestId("group-command-hotspot").click();
  await expect(page.getByTestId("group-command-followLeader")).toBeEnabled();
  expect((await debugState(page)).groupLeaderId).toBe("1:0");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-follow-leader-hotspot-menu.png",
  });
  await page.getByTestId("group-command-retreat").click();
  await expect(page.getByTestId("retreat-confirm")).toBeVisible();
  await expectNativeMenuChrome(page.getByTestId("retreat-confirm-menu"), 76);
  await page.locator("[data-action=retreat-confirm]").click();
  await expect(page.getByTestId("retreat-confirm")).toContainText("哦！．．．要撤退嗎？");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-retreat-confirm.png" });
  await page.locator("[data-action=retreat-cancel]").click();
  expect((await debugState(page))).toMatchObject({
    phase: "player",
    round: initial.round,
    units: initial.units,
    retreatConfirmOpen: false,
  });

  await page.keyboard.press("g");
  await page.getByTestId("group-command-retreat").click();
  await page.locator("[data-action=retreat-confirm]").click();
  await page.locator("[data-action=retreat-confirm]").click();
  await waitForPhase(page, "openingStory");
  const retreated = await debugState(page);
  expect(retreated.round).toBe(1);
  expect(retreated.units.filter((unit) => unit.side === 1)).toHaveLength(6);
  expect(retreated.units.filter((unit) => unit.side === 2)).toHaveLength(10);
  expect(retreated.units.find((unit) => unit.id === "1:0")).toMatchObject({ x: 29, y: 26 });

  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.keyboard.press("g");
  await page.keyboard.press("F3");
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-address", "DS:8716");
  await expect(page.getByTestId("dialogue-window-upper")).toContainText(
    "大家聽著！\n所有還未行動的人自由行動．",
  );
  expect((await debugState(page)).groupCommandDialogueId).toBe("freeAction");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-free-action-dialogue.png" });
  await finishGroupCommandDialogue(page);
  await waitForPhase(page, "allyAuto");
  await expect.poll(async () => (await debugState(page)).units.some((unit) => unit.side === 1 && unit.acted)).toBe(true);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-free-action.png" });

  await enterPlayerPhase();
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await page.getByTestId("group-command-hotspot").click();
  await page.getByTestId("group-command-followLeader").click();
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-address", "DS:873C");
  await expect(page.getByTestId("dialogue-window-upper")).toContainText(
    "大家聽著！\n所有還未行動的人跟著我來．",
  );
  expect((await debugState(page))).toMatchObject({
    groupCommandDialogueId: "followLeader",
    groupLeaderId: "1:0",
  });
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-follow-leader-dialogue.png" });
  await finishGroupCommandDialogue(page);
  await waitForPhase(page, "allyAuto");
  await expect.poll(async () => (await debugState(page)).units.find((unit) => unit.id === "1:0")?.acted).toBe(true);
  const alliedMovement = (await waitForMovementState(page, "allyAuto")).movementPresentation;
  expect(alliedMovement.path.length).toBeGreaterThan(1);
  for (let index = 1; index < alliedMovement.path.length; index += 1) {
    expect(Math.abs(alliedMovement.path[index - 1].x - alliedMovement.path[index].x)
      + Math.abs(alliedMovement.path[index - 1].y - alliedMovement.path[index].y)).toBe(1);
  }
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-follow-leader.png" });
});

test("REMAKE-131: Nia can move before anchoring Follow Leader", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  await clickCanvas(page, 220, 177);
  await page.getByTestId("unit-command-move").click();
  await clickCanvas(page, 180, 177);
  await page.getByTestId("unit-command-end").click();
  expect((await debugState(page)).units.find(({ id }) => id === "1:0"))
    .toMatchObject({ x: 28, y: 26, acted: true });

  // Reproduce the shipping pointer route: hovering empty ground restores the
  // tactical desk while retaining the just-committed Nia focus.
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await page.getByTestId("group-command-hotspot").click();
  await expect(page.getByTestId("group-command-followLeader")).toBeEnabled();
  expect((await debugState(page)).groupLeaderId).toBe("1:0");
  await page.getByTestId("group-command-followLeader").click();
  await expect(page.getByTestId("dialogue-window-upper")).toContainText(
    "所有還未行動的人跟著我來．",
  );
  await finishGroupCommandDialogue(page);
  await waitForPhase(page, "allyAuto");

  expect((await debugState(page)).units.find(({ id }) => id === "1:0"))
    .toMatchObject({ x: 28, y: 26, acted: true });
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().movementPresentation?.kind === "allyAuto");
});

/**
 * `REMAKE-122`：全軍號令由本關主將發出，不跟著上一個行動過的單位跑。
 *
 * 戰鬥層的 `focusId` 每次攻擊、施法、被打都會改寫，所以只要有人先動過，`全部休息`／
 * `自由行動` 就會變成士兵在替妮雅下令。`跟隨主將` 講的是「跟著我來」，說話者必須仍然
 * 是玩家剛指定的臨時主將本人，那條路徑不受這個決定影響。
 */
test("REMAKE-122: army-wide group commands are spoken by the stage commander", async ({ page }) => {
  const enterPlayerPhaseWithFocusOffNia = async () => {
    await page.goto("/?test=1&skipStartup=1");
    await skipStoryDialogue(page);
    await waitForPhase(page, "openingStory");
    await skipStoryDialogue(page);
    await waitForPhase(page, "player");
    // Tab 走到下一名待行動單位；戰鬥層保留的單位焦點就此離開妮雅。
    await page.keyboard.press("Tab");
    await expect.poll(async () => (await debugState(page)).focusId).toBe("1:43");
  };

  await enterPlayerPhaseWithFocusOffNia();
  await page.keyboard.press("g");
  await page.getByTestId("group-command-allRest").click();
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-address", "DS:86E4");
  await expect(page.getByTestId("dialogue-window-upper")).toHaveAttribute("aria-label", "妮雅對話");
  await expect(page.getByTestId("dialogue-portrait-composite")).toHaveAttribute("data-portrait-record", "46");
  expect((await debugState(page))).toMatchObject({
    focusId: "1:43",
    statusMessage: "妮雅下令全軍休息。",
  });

  await enterPlayerPhaseWithFocusOffNia();
  await page.keyboard.press("g");
  await page.getByTestId("group-command-freeAction").click();
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-address", "DS:8716");
  await expect(page.getByTestId("dialogue-window-upper")).toHaveAttribute("aria-label", "妮雅對話");
  await expect(page.getByTestId("dialogue-portrait-composite")).toHaveAttribute("data-portrait-record", "46");
  expect((await debugState(page))).toMatchObject({
    focusId: "1:43",
    statusMessage: "妮雅下令其餘部隊自由行動。",
  });

  // 「跟隨主將」相反：說話的必須是剛被指定成臨時主將的那名單位。
  await enterPlayerPhaseWithFocusOffNia();
  await page.keyboard.press("g");
  await page.getByTestId("group-command-followLeader").click();
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-address", "DS:873C");
  await expect(page.getByTestId("dialogue-window-upper")).toHaveAttribute("aria-label", "士兵D對話");
  expect((await debugState(page))).toMatchObject({
    groupLeaderId: "1:43",
    statusMessage: "士兵D下令其餘部隊跟隨主將。",
  });
});

type NativeWindowEvent =
  | { kind: "line"; line: string; actorId: string; side: number; x: number; y: number }
  | { kind: "notice"; actionId: string; actorId: string }
  | { kind: "move"; unitId: string; from: { x: number; y: number } };

const enterOpeningPlayerPhase = async (page: Page) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
};

/**
 * Samples the debug state every 20 ms from now until the enemy phase takes
 * over, keeping each new contextual line, each new AI technique notice and
 * each new allied walk in the order they appeared.
 */
const recordUntilEnemyPhase = (page: Page) => page.evaluate(() => {
  const events: unknown[] = [];
  let lastLine = "";
  let lastNotice = "";
  let lastMove = "";
  const timer = window.setInterval(() => {
    const state = window.__ANGEL2__?.getState() as unknown as {
      phase: string;
      contextualLineDialogue?: {
        line: string;
        actor: { id: string; side: number; x: number; y: number };
      };
      aiTechniqueDialogue?: { actionId: string; actor: { id: string } };
      movementPresentation?: { unitId: string; kind: string; path: Array<{ x: number; y: number }> };
    } | undefined;
    if (!state) return;
    const line = state.contextualLineDialogue;
    const lineKey = line ? `${line.line}:${line.actor.id}` : "";
    if (line && lineKey !== lastLine) {
      const { id, side, x, y } = line.actor;
      events.push({ kind: "line", line: line.line, actorId: id, side, x, y });
    }
    lastLine = lineKey;
    const notice = state.aiTechniqueDialogue;
    const noticeKey = notice ? `${notice.actionId}:${notice.actor.id}` : "";
    if (notice && noticeKey !== lastNotice) {
      events.push({ kind: "notice", actionId: notice.actionId, actorId: notice.actor.id });
    }
    lastNotice = noticeKey;
    const move = state.movementPresentation?.kind === "allyAuto" ? state.movementPresentation : undefined;
    const moveKey = move ? `${move.unitId}:${JSON.stringify(move.path)}` : "";
    if (move && moveKey !== lastMove) events.push({ kind: "move", unitId: move.unitId, from: { ...move.path[0] } });
    lastMove = moveKey;
    if (state.phase === "enemy") window.clearInterval(timer);
  }, 20);
  Object.assign(window, { __nativeWindowEvents: events });
});

const recordedSoFar = (page: Page): Promise<NativeWindowEvent[]> => page.evaluate(() =>
  (window as unknown as { __nativeWindowEvents: NativeWindowEvent[] }).__nativeWindowEvents);

const recordedUntilEnemyPhase = async (page: Page): Promise<NativeWindowEvent[]> => {
  await waitForPhase(page, "enemy");
  return recordedSoFar(page);
};

const rallyLinesIn = (events: readonly NativeWindowEvent[]) => events.filter(
  (event): event is Extract<NativeWindowEvent, { kind: "line" }> =>
    event.kind === "line" && event.line === "rallyingToGeneral",
);

/**
 * `REMAKE-160`：原版跟隨主將時，每名找到通路的隊友在走之前先用自己的上窗說 `03h`
 * 「將軍我來了.」（`1000:1CFB`，經「ＡＩ對話」閘 `1000:254F`）。複刻只在主將是妮雅、且隊友
 * 真的移動時保留這句。本檔把 REMAKE-161 的六成硬幣釘成必過，跟隨士兵D或關掉ＡＩ對話時的
 * 沉默因此只能歸因於主將判斷與開關，而不是運氣。
 */
test("REMAKE-160: followers answer 妮雅 with 將軍我來了 and stay silent otherwise", async ({ page }) => {
  // 妮雅 anchors the order: the followers answer her before they walk.
  await enterOpeningPlayerPhase(page);
  await recordUntilEnemyPhase(page);
  await page.keyboard.press("g");
  await page.getByTestId("group-command-followLeader").click();
  expect((await debugState(page)).groupLeaderId).toBe("1:0");
  await finishGroupCommandDialogue(page);
  // One follower's window after another: read the speaker and the rendered
  // window in the same frame so the two can never belong to different lines.
  const shown = await (await page.waitForFunction(() => {
    const line = (window.__ANGEL2__?.getState() as unknown as {
      contextualLineDialogue?: {
        line: string;
        actor: { id: string; name: string; side: number; portrait: number };
      };
    }).contextualLineDialogue;
    const layer = document.querySelector<HTMLElement>("[data-testid=dialogue-layer]");
    const upper = document.querySelector<HTMLElement>("[data-testid=dialogue-window-upper]");
    const portrait = document.querySelector<HTMLElement>("[data-testid=dialogue-portrait-composite]");
    if (line?.line !== "rallyingToGeneral" || !layer || layer.hidden
      || layer.dataset.sourceAddress !== "DS:8548"
      || !upper?.textContent?.includes("將軍我來了.")) return undefined;
    return {
      actor: line.actor,
      record: layer.dataset.sourceRecord,
      activeSlot: layer.dataset.activeSlot,
      ariaLabel: upper.getAttribute("aria-label"),
      portrait: portrait?.dataset.portraitRecord,
    };
  })).jsonValue();
  expect(shown).toMatchObject({
    record: "rallying-to-general",
    activeSlot: "upper",
    ariaLabel: `${shown?.actor.name}對話`,
    portrait: String(shown?.actor.portrait),
  });
  expect(shown?.actor.side).toBe(1);
  expect(shown?.actor.id).not.toBe("1:0");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-follow-leader-rally-line.png",
  });
  const niaPhase = await recordedUntilEnemyPhase(page);
  const niaRally = rallyLinesIn(niaPhase);
  expect(niaRally.length).toBeGreaterThan(0);
  expect(niaRally.every(({ actorId, side }) => actorId !== "1:0" && side === 1)).toBe(true);
  // The line comes first and only for a follower that then really walks, from
  // the very cell it spoke on (`1CFB` speaks before `17DE:016A` moves).
  for (const [index, event] of niaPhase.entries()) {
    if (event.kind !== "line") continue;
    const walk = niaPhase.slice(index + 1).find((candidate) =>
      candidate.kind === "move" && candidate.unitId === event.actorId);
    expect(walk, `${event.actorId} spoke without walking`).toMatchObject({
      from: { x: event.x, y: event.y },
    });
  }

  // 士兵D anchors the same order: the same rally, and nobody calls him general.
  await enterOpeningPlayerPhase(page);
  await page.keyboard.press("Tab");
  await expect.poll(async () => (await debugState(page)).focusId).toBe("1:43");
  await recordUntilEnemyPhase(page);
  await page.keyboard.press("g");
  await page.getByTestId("group-command-followLeader").click();
  expect((await debugState(page)).groupLeaderId).toBe("1:43");
  await finishGroupCommandDialogue(page);
  const soldierPhase = await recordedUntilEnemyPhase(page);
  expect(soldierPhase.some(({ kind }) => kind === "move")).toBe(true);
  expect(rallyLinesIn(soldierPhase)).toEqual([]);

  // ＡＩ對話 off: `1000:254F` returns before the coin is even rolled.
  await enterOpeningPlayerPhase(page);
  await openSettingsMenu(page);
  await page.getByTestId("ai-dialogue-button").click();
  await expect(page.getByTestId("ai-dialogue-button").locator(".native-settings-state")).toHaveText("OFF");
  await closeSettingsMenu(page);
  await recordUntilEnemyPhase(page);
  await page.keyboard.press("g");
  await page.getByTestId("group-command-followLeader").click();
  expect((await debugState(page)).groupLeaderId).toBe("1:0");
  await finishGroupCommandDialogue(page);
  const silentPhase = await recordedUntilEnemyPhase(page);
  expect(silentPhase.some(({ kind }) => kind === "move")).toBe(true);
  expect(rallyLinesIn(silentPhase)).toEqual([]);
});

/**
 * `REMAKE-161`：原版 `0000:C981` 只讓 `18h/1Fh..22h` 直接開窗，其餘上下文短句與 AI 技術
 * 台詞都先過 `0000:CAC3` 的六成硬幣。把硬幣釘成關閉：玩家反饋 `1Bh`、跟隨妮雅的 `03h`
 * 與我方自動治療的技術台詞都不開窗，狀態列與結算照常；集團命令 `20h/21h` 豁免硬幣，
 * 照常開窗。
 */
test("REMAKE-161: a closed native coin shuts every gated window but never a group command", async ({ page }) => {
  await enterOpeningPlayerPhase(page);
  await setNativeLineCoin(page, "closed");
  await recordUntilEnemyPhase(page);

  // `1Bh`: nobody in 妮雅's reach at the untouched opening. The window stays
  // shut and the remake's own status line still says why the menu came back.
  await page.keyboard.press(" ");
  await page.getByTestId("unit-command-attack").click();
  await expect.poll(async () => (await debugState(page)).statusMessage)
    .toBe("妮雅的攻擊範圍內沒有敵人。請選擇移動或休息。");
  expect(await debugState(page)).toMatchObject({ actionMode: "actionMenu", targets: [] });
  await expect(page.getByTestId("dialogue-layer")).toBeHidden();
  await page.keyboard.press("Escape");

  // `21h` never rolls the coin, so the order itself is still spoken…
  await page.keyboard.press("g");
  await page.getByTestId("group-command-followLeader").click();
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-address", "DS:873C");
  expect((await debugState(page)).groupLeaderId).toBe("1:0");
  await finishGroupCommandDialogue(page);
  // …while every follower walks toward 妮雅 without a word.
  const followPhase = await recordedUntilEnemyPhase(page);
  expect(followPhase.some(({ kind }) => kind === "move")).toBe(true);
  expect(followPhase.filter(({ kind }) => kind !== "move")).toEqual([]);

  // An AI technique notice rolls the same coin: `20h` opens, the heal lands,
  // and `生命單.` never does. The notice would have opened before the effect,
  // so the landed heal is enough — the free phase may stop at a promotion.
  await enterOpeningPlayerPhase(page);
  await setNativeLineCoin(page, "closed");
  await page.evaluate(() => window.__ANGEL2__?.forceClassActionSetup("sister"));
  const allyBefore = (await debugState(page)).units.find(({ id }) => id === "1:1")!;
  await recordUntilEnemyPhase(page);
  await page.keyboard.press("g");
  await page.keyboard.press("F3");
  await expect(page.getByTestId("dialogue-layer")).toHaveAttribute("data-source-address", "DS:8716");
  await finishGroupCommandDialogue(page);
  await page.waitForFunction(() => {
    const current = window.__ANGEL2__?.getState();
    return current?.lastSpecialAction?.actorId === "1:0"
      && current.lastSpecialAction.actionId === "heal-1";
  });
  expect((await debugState(page)).units.find(({ id }) => id === "1:1")!.life)
    .toBeGreaterThan(allyBefore.life);
  // `18h` is exempt as well, so an ally's kill may still report its experience.
  expect((await recordedSoFar(page)).filter((event) => event.kind === "notice"
    || (event.kind === "line" && event.line !== "experienceGain"))).toEqual([]);
});

test("REMAKE-014: side-1 autonomous techniques use the upper native dialogue window", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  await page.evaluate(() => window.__ANGEL2__?.forceClassActionSetup("sister"));
  const before = await debugState(page);
  const allyBefore = before.units.find(({ id }) => id === "1:1")!;
  await page.keyboard.press("g");
  await page.keyboard.press("F3");
  await finishGroupCommandDialogue(page);
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().aiTechniqueDialogue?.actionId === "heal-1",
  );

  const dialogue = page.getByTestId("dialogue-layer");
  await expect(dialogue).toHaveAttribute("data-source-record", "ai-technique");
  await expect(dialogue).toHaveAttribute("data-source-wait", "15");
  await expect(dialogue).toHaveAttribute("data-source-address", "DS:860C");
  await expect(dialogue).toHaveAttribute("data-active-slot", "upper");
  await expect(page.getByText("妮雅・初級治療", { exact: true })).toBeVisible();
  await expect(page.getByText("生命單.", { exact: true })).toBeVisible();
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-ally-auto-heal-notice.png",
  });
  const during = await debugState(page);
  expect(during).toMatchObject({
    cursor: { x: 31, y: 26 },
    aiTechniqueDialogue: {
      actionId: "heal-1",
      center: { x: 31, y: 26 },
    },
  });
  expect(during.units.find(({ id }) => id === "1:1")?.life).toBe(allyBefore.life);

  await page.waitForFunction(() => {
    const current = window.__ANGEL2__?.getState();
    return current?.lastSpecialAction?.actorId === "1:0"
      && current.lastSpecialAction.actionId === "heal-1"
      && current.aiTechniqueDialogue === undefined;
  });
  const after = await debugState(page);
  const allyAfter = after.units.find(({ id }) => id === "1:1")!.life;
  expect(allyAfter).toBeGreaterThan(allyBefore.life);
  expect(allyAfter).toBeLessThanOrEqual(
    allyBefore.life + after.lastSpecialAction!.healing,
  );
});

test("S00-H: minimap hover previews and primary click relocates the native viewport", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await clickCanvas(page, 420, 45);
  await expect(page.getByTestId("tactical-minimap")).toBeVisible();

  const baseline = await debugState(page);
  const minimap = page.getByTestId("tactical-minimap");
  await minimap.hover({ position: { x: 121, y: 121 } });
  await expect(page.getByTestId("minimap-preview")).toBeVisible();
  expect((await debugState(page)).minimapPreviewOrigin).toEqual({ x: 36, y: 37 });
  await expect(page.getByTestId("minimap-preview")).toHaveAttribute("style", /left: 108px; top: 111px/);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-minimap-hover-preview.png" });

  await minimap.click({ position: { x: 121, y: 121 } });
  const relocated = await debugState(page);
  expect(relocated.cameraOrigin).toEqual({ x: 36, y: 37 });
  expect(relocated.cursor).toEqual({ x: 40, y: 40 });
  expect(relocated.minimapPreviewOrigin).toBeUndefined();
  expect(relocated.units).toEqual(baseline.units);
  expect(relocated.rngState).toBe(baseline.rngState);

  await page.getByTestId("tactical-minimap").hover({ position: { x: 2, y: 2 } });
  expect((await debugState(page)).minimapPreviewOrigin).toEqual({ x: 0, y: 0 });
  await page.getByTestId("tactical-minimap").click({ position: { x: 2, y: 2 } });
  expect((await debugState(page))).toMatchObject({
    cameraOrigin: { x: 0, y: 0 },
    cursor: { x: 4, y: 3 },
    units: baseline.units,
    rngState: baseline.rngState,
  });
});

test("S00-H2: the minimap stays live while a move is picked and drags the viewport", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  const screen = page.getByTestId("game-screen");
  const canvas = page.getByTestId("battle-canvas");
  const minimap = page.getByTestId("tactical-minimap");

  // The opening walk leaves the camera centred on 妮雅 at (29,26). Address cells
  // through the 40×44 tiles behind the (40,23) camera viewport, not fixed pixels.
  const opening = await debugState(page);
  const nia = opening.units.find(({ id }) => id === "1:0")!;
  const cellPoint = (cell: { x: number; y: number }) => ({
    x: 40 + (cell.x - opening.cameraOrigin.x) * 40 + 20,
    y: 23 + (cell.y - opening.cameraOrigin.y) * 44 + 22,
  });
  await canvas.click({ position: cellPoint(nia) });
  await chooseUnitCommand(page, "move");
  await expect(screen).toHaveAttribute("data-action-mode", "move");
  // With the cursor still on the actor the panel shows her detail (`0000:8492`);
  // the minimap under it is dimmed and inert.
  await expect(screen).toHaveAttribute("data-hud-mode", "unit");
  // An empty candidate cell hands the panel back to the live minimap, exactly the
  // state in which the original lets the player relocate mid-移動.
  await canvas.hover({ position: cellPoint({ x: nia.x - 1, y: nia.y }) });
  await expect(screen).toHaveAttribute("data-hud-mode", "tactical");
  await expect(minimap).toBeVisible();
  const before = await debugState(page);
  expect(before.actionMode).toBe("move");
  expect(before.reachable.length).toBeGreaterThan(1);

  await minimap.hover({ position: { x: 121, y: 121 } });
  await expect(page.getByTestId("minimap-preview")).toBeVisible();
  expect((await debugState(page)).minimapPreviewOrigin).toEqual({ x: 36, y: 37 });
  await minimap.click({ position: { x: 121, y: 121 } });
  const relocated = await debugState(page);
  expect(relocated).toMatchObject({
    actionMode: "move",
    selectedId: before.selectedId,
    focusId: before.focusId,
    cameraOrigin: { x: 36, y: 37 },
    cursor: { x: 40, y: 40 },
    reachable: before.reachable,
    units: before.units,
    rngState: before.rngState,
  });
  expect(relocated.minimapPreviewOrigin).toBeUndefined();
  await captureVisualAudit(screen, { path: "artifacts/playwright/stage0-minimap-move-relocated.png" });

  // Press-and-drag [DD]: the viewport follows the held pointer at once, while the
  // cursor waits for the release. Coordinates are page pixels over the 150×150 map.
  const box = (await minimap.boundingBox())!;
  const scale = box.width / 150;
  const onMinimap = (x: number, y: number) => ({ x: box.x + x * scale, y: box.y + y * scale });
  await page.mouse.move(onMinimap(2, 2).x, onMinimap(2, 2).y);
  await page.mouse.down();
  expect(await debugState(page)).toMatchObject({
    actionMode: "move",
    cameraOrigin: { x: 0, y: 0 },
    cursor: { x: 40, y: 40 },
  });
  await page.mouse.move(onMinimap(76, 76).x, onMinimap(76, 76).y, { steps: 6 });
  expect(await debugState(page)).toMatchObject({
    cameraOrigin: { x: 21, y: 22 },
    cursor: { x: 40, y: 40 },
    minimapPreviewOrigin: { x: 21, y: 22 },
  });
  await expect(page.getByTestId("minimap-preview")).toBeVisible();
  await captureVisualAudit(screen, { path: "artifacts/playwright/stage0-minimap-drag-held.png" });
  // Leaving the map while held keeps following, clamped to the pan range, and the
  // captured pointer never reaches Phaser: no edge pan, no held flag on the board.
  const screenBox = (await screen.boundingBox())!;
  const logical = (x: number, y: number) => ({ x: screenBox.x + x * screenBox.width / 640, y: screenBox.y + y * screenBox.height / 350 });
  await page.mouse.move(logical(470, 300).x, logical(470, 300).y, { steps: 4 });
  const bounds = (await canvas.getAttribute("data-camera-origin-bounds"))!.split(",").map(Number);
  expect(await debugState(page)).toMatchObject({
    cameraOrigin: { x: bounds[0], y: Math.min(bounds[3]!, 46 - 3) },
    cursor: { x: 40, y: 40 },
  });
  await expect(canvas).toHaveAttribute("data-edge-pan-direction", "0,0");
  await expect(canvas).toHaveAttribute("data-primary-pointer-held", "false");
  await page.mouse.up();
  const dragged = await debugState(page);
  expect(dragged).toMatchObject({
    actionMode: "move",
    selectedId: before.selectedId,
    focusId: before.focusId,
    cursor: { x: dragged.cameraOrigin.x + 4, y: dragged.cameraOrigin.y + 3 },
    reachable: before.reachable,
    units: before.units,
    rngState: before.rngState,
  });
  expect(dragged.minimapPreviewOrigin).toBeUndefined();

  // Backing out still returns to the command menu with nothing moved or spent.
  await canvas.click({ button: "right", position: { x: 220, y: 177 } });
  expect(await debugState(page)).toMatchObject({
    actionMode: "actionMenu",
    commandMenuKind: "initial",
    selectedId: before.selectedId,
  });
  expect((await debugState(page)).units.find(({ id }) => id === "1:0")).toMatchObject({ x: nia.x, y: nia.y, acted: false });
});

test("RHP-01: native side-panel hitboxes share one gated coordinate layer", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  const screen = page.getByTestId("game-screen");
  const system = page.getByTestId("system-menu-button");
  const group = page.getByTestId("group-command-hotspot");
  const allRest = page.getByTestId("all-rest-hotspot");
  const logicalElementBounds = async (locator: Locator) => locator.evaluate((element) => {
    let node: HTMLElement | null = element as HTMLElement;
    let left = 0;
    let top = 0;
    while (node && !node.classList.contains("logical-screen")) {
      left += node.offsetLeft;
      top += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    const target = element as HTMLElement;
    return { left, top, width: target.offsetWidth, height: target.offsetHeight };
  });

  // Nia is initially focused, so her detail HUD covers the desk and the
  // underlying object hitboxes must not remain blindly clickable.
  await expect(screen).toHaveAttribute("data-hud-mode", "unit");
  await expect(screen).toHaveAttribute("data-side-panel-hotspots", "inactive");
  await expect(system).toBeHidden();
  await expect(group).toBeHidden();
  await expect(allRest).toBeHidden();
  await expect(page.getByTestId("hud-identity").locator("span")).toHaveCount(0);
  expect(await logicalElementBounds(page.getByTestId("hud-identity")))
    .toEqual({ left: 484, top: 123, width: 152, height: 22 });
  // 上半肖像框與下半數值框合成在同一張畫布上，非整數倍縮放才不會在兩者之間裂開
  // （見 `chrome-composite.ts`）。y=149 那一列兩塊都不畫，讓底色透出來分隔上下半。
  const unitFrame = page.getByTestId("hud-unit-frame");
  await expect(unitFrame).toBeVisible();
  expect(await logicalElementBounds(unitFrame)).toEqual({ left: 480, top: 0, width: 160, height: 321 });
  await expect.poll(() => unitFrame.evaluate((canvas) => {
    const context = (canvas as HTMLCanvasElement).getContext("2d");
    if (!context) return undefined;
    const alphaSum = (x: number, y: number, width: number, height: number) => {
      const { data } = context.getImageData(x, y, width, height);
      let total = 0;
      for (let index = 3; index < data.length; index += 4) total += data[index];
      return total;
    };
    return {
      size: [(canvas as HTMLCanvasElement).width, (canvas as HTMLCanvasElement).height],
      topPainted: alphaSum(0, 0, 160, 149) > 0,
      dividerRowClear: alphaSum(0, 149, 160, 1),
      bodyPainted: alphaSum(0, 150, 160, 171) > 0,
    };
  })).toEqual({ size: [160, 321], topPainted: true, dividerRowClear: 0, bodyPainted: true });
  expect(await logicalElementBounds(page.locator("#bottom-round"))).toEqual({ left: 480, top: 322, width: 160, height: 28 });
  await captureVisualAudit(screen, { path: "artifacts/playwright/stage0-side-panel-unit-chrome.png" });

  await page.getByTestId("battle-canvas").click({ position: { x: 220, y: 177 } });
  await expect(page.getByTestId("action-menu")).toBeVisible();
  await expect(page.getByTestId("status-strip")).toHaveText("玩家・可行動");
  await expect(page.getByTestId("unit-control-summary")).toHaveText("玩家・可行動");
  await expect(page.getByTestId("hud-identity").locator("span")).toHaveCount(0);
  await captureVisualAudit(screen, { path: "artifacts/playwright/stage0-selected-unit-context-strip.png" });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("action-menu")).toBeHidden();

  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await expect(screen).toHaveAttribute("data-hud-mode", "tactical");
  await expect(screen).toHaveAttribute("data-side-panel-hotspots", "active");
  // 戰術桌底圖與小地圖框同樣合成為一張。這兩塊原本隔著開關狀態圖與小地圖，
  // 併層靠重排 z-index 維持「小地圖 → 邊框 → 開關」的疊放次序。
  const tacticalFrame = page.getByTestId("tactical-panel-frame");
  await expect(tacticalFrame).toBeVisible();
  expect(await logicalElementBounds(tacticalFrame)).toEqual({ left: 480, top: 0, width: 160, height: 321 });
  expect(await logicalElementBounds(page.getByTestId("tactical-minimap"))).toEqual({ left: 485, top: 161, width: 150, height: 150 });
  expect(await page.evaluate(() => {
    const layer = (selector: string) => Number(
      getComputedStyle(document.querySelector(selector) as HTMLElement).zIndex,
    );
    return {
      minimap: layer(".tactical-minimap"),
      frame: layer(".tactical-panel-frame"),
      state: layer(".tactical-panel-state"),
    };
  })).toEqual({ minimap: 0, frame: 1, state: 2 });

  const logicalBounds = async (locator: Locator) => locator.evaluate((element) => {
    const bounds = getComputedStyle(element);
    return {
      left: Math.round(Number.parseFloat(bounds.left)),
      top: Math.round(Number.parseFloat(bounds.top)),
      width: Math.round(Number.parseFloat(bounds.width)),
      height: Math.round(Number.parseFloat(bounds.height)),
    };
  });
  expect(await logicalBounds(system)).toEqual({ left: 545, top: 6, width: 16, height: 37 });
  expect(await logicalBounds(group)).toEqual({ left: 490, top: 36, width: 24, height: 25 });
  expect(await logicalBounds(allRest)).toEqual({ left: 490, top: 61, width: 26, height: 24 });

  await system.hover();
  await captureVisualAudit(screen, { path: "artifacts/playwright/stage0-side-panel-hotspot-foundation.png" });
  await system.click();
  await expect(page.getByTestId("system-menu")).toBeVisible();
  await expect(screen).toHaveAttribute("data-side-panel-hotspots", "inactive");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("system-menu")).toBeHidden();

  await group.click();
  await expect(page.getByTestId("group-command-menu")).toBeVisible();
  await expect(screen).toHaveAttribute("data-side-panel-hotspots", "inactive");
});

test("RHP-02: objective and battle-animation objects reuse canonical presentation actions", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });

  const before = await debugState(page);
  const objective = page.getByTestId("objectives-hotspot");
  const battleAnimation = page.getByTestId("battle-presentation-hotspot");
  const battleAnimationArt = page.getByTestId("tactical-panel-battleAnimation-state");
  await expect(objective).toBeVisible();
  await expect(battleAnimation).toBeVisible();
  await expect(battleAnimationArt).toHaveAttribute("data-state", "on");
  await expect(battleAnimationArt).toHaveAttribute("data-native-frame", "21");

  await objective.hover();
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-side-panel-objective-hotspot.png",
  });
  await objective.click();
  await expect(page.getByTestId("objective-panel")).toBeVisible();
  const objectiveState = await debugState(page);
  expect(objectiveState.units).toEqual(before.units);
  expect(objectiveState.rngState).toBe(before.rngState);
  expect(objectiveState.cursor).toEqual(before.cursor);
  expect(objectiveState.cameraOrigin).toEqual(before.cameraOrigin);
  await page.getByTestId("objective-panel").click({ button: "right" });
  await expect(page.getByTestId("objective-panel")).toBeHidden();

  await battleAnimation.click();
  let toggled = await debugState(page);
  expect(toggled.battlePresentation).toBe("map");
  expect(toggled.units).toEqual(before.units);
  expect(toggled.rngState).toBe(before.rngState);
  expect(toggled.cursor).toEqual(before.cursor);
  expect(toggled.cameraOrigin).toEqual(before.cameraOrigin);
  await expect(battleAnimationArt).toHaveAttribute("data-state", "off");
  await expect(battleAnimationArt).toHaveAttribute("data-native-frame", "20");
  await battleAnimation.click();
  toggled = await debugState(page);
  expect(toggled.battlePresentation).toBe("full");
  expect(toggled.units).toEqual(before.units);
  expect(toggled.rngState).toBe(before.rngState);
  await expect(battleAnimationArt).toHaveAttribute("data-state", "on");
  await expect(battleAnimationArt).toHaveAttribute("data-native-frame", "21");
});

test("RHP-03: desk save and load objects preserve record data and return origin", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => window.__ANGEL2__?.clearSaves());
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });

  const initial = await debugState(page);
  const saveHotspot = page.getByTestId("save-hotspot");
  const loadHotspot = page.getByTestId("load-hotspot");
  await expect(saveHotspot).toBeVisible();
  await expect(loadHotspot).toBeVisible();

  await saveHotspot.click();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  expect((await debugState(page))).toMatchObject({ recordMenuMode: "save", recordMenuReturn: "battle" });
  await expect(page.locator("[data-action=record-slot]")).toHaveCount(5);
  await expect(page.getByTestId("record-page")).toHaveText("第 1／4 頁");
  await expect(page.getByTestId("record-slot-1")).toContainText("此處沒有記錄");
  await page.getByTestId("record-next-page").click();
  await page.getByTestId("record-next-page").click();
  await page.getByTestId("record-next-page").click();
  await expect(page.getByTestId("record-page")).toHaveText("第 4／4 頁");
  await expect(page.getByTestId("record-slot-20")).toContainText("此處沒有記錄");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-record-page-4.png",
  });
  await page.getByTestId("record-slot-20").click();
  await expect(page.getByTestId("record-menu")).toBeHidden();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("angel2.save.20") ?? "null"));
  expect(saved).toMatchObject({
    format: "ANGEL2-web-save",
    version: SAVE_VERSION,
    contentVersion: SAVE_CONTENT_VERSION,
    kind: "battle",
    stageId: "stage-00",
    rngState: initial.rngState,
    stageEntrySnapshot: {
      stageId: "stage-00",
      rngState: initial.rngState,
    },
    battle: {
      round: initial.round,
      cursor: initial.cursor,
      cameraOrigin: initial.cameraOrigin,
      units: initial.units,
    },
  });

  await loadHotspot.click();
  expect((await debugState(page))).toMatchObject({ recordMenuMode: "load", recordMenuReturn: "battle" });
  await page.locator("[data-action=close-record-menu]").click();
  await expect(page.getByTestId("record-menu")).toBeHidden();
  await expect(page.getByTestId("system-menu")).toBeHidden();

  await clickCanvas(page, 220, 177);
  await page.getByTestId("unit-command-move").click();
  await clickCanvas(page, 180, 177);
  await page.getByTestId("unit-command-end").click();
  expect((await debugState(page)).units).not.toEqual(initial.units);
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await loadHotspot.click();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("record-page")).toHaveText("第 4／4 頁");
  await page.getByTestId("record-slot-20").click();
  await expect.poll(async () => (await debugState(page)).statusMessage)
    .toBe("已讀取記錄 20。");
  const restored = await debugState(page);
  expect(restored.round).toBe(initial.round);
  expect(restored.units).toEqual(initial.units);
  expect(restored.rngState).toBe(initial.rngState);
  expect(restored.consumedEventIds).toEqual([
    "stage-00-prebattle-story",
    "stage-00-opening-move",
    "stage-00-opening-story",
  ]);
  expect(restored.cursor).toEqual(initial.cursor);
  expect(restored.cameraOrigin).toEqual(initial.cameraOrigin);
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await saveHotspot.hover();
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-side-panel-record-hotspots.png",
  });
});

/**
 * 戰中「讀取記錄」換掉的是整個關卡，音樂必須跟著換。
 *
 * `syncMusic` 原本只在我方／敵方陣營翻面時重選戰鬥曲，而讀檔前後都停在玩家階段，
 * 於是上一關的曲子會一路蓋在讀進來的那一關上。走調試場景是為了拿兩個曲目集互斥的
 * 關卡：第 0 關是 `MUSIC/7 → MUSIC/6`，第 1 關是 `MUSIC/10 → MUSIC/11`。
 */
test("loading a record from another stage switches the battle music to the loaded stage", async ({ page }) => {
  const app = page.locator("#app");

  await page.goto("/?debugScenario=stage-00-player&difficulty=0&test=1");
  await waitForPhase(page, "player");
  await page.evaluate(() => window.__ANGEL2__?.clearSaves());
  await expect(app).toHaveAttribute("data-music-track", /MUSIC\/(6|7)/u);
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await page.getByTestId("save-hotspot").click();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await page.getByTestId("record-slot-1").click();
  await expect(page.getByTestId("record-menu")).toBeHidden();

  await page.goto("/?debugScenario=stage-01-player&difficulty=0&test=1");
  await waitForPhase(page, "player");
  await expect(app).toHaveAttribute("data-music-track", /MUSIC\/(10|11)/u);

  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await page.getByTestId("load-hotspot").click();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await page.getByTestId("record-slot-1").click();
  // 讀檔前後都是玩家階段，只等 `phase` 會立刻成立；要等的是關卡真的換過來。
  await expect.poll(async () => (await debugState(page)).stageId).toBe("stage-00");
  await expect(app).toHaveAttribute("data-music-track", /MUSIC\/(6|7)/u);
});

test("RHP-03b: in-game record pages export and safely replace all manual slots", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => window.__ANGEL2__?.clearSaves());
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });

  const battleBeforeBackup = await debugState(page);
  await page.getByTestId("save-hotspot").click();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await expect(page.getByTestId("record-backup-export")).toBeVisible();
  await expect(page.getByTestId("record-backup-import")).toBeVisible();
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-record-backup-tools.png",
  });
  await page.getByTestId("record-slot-1").click();
  await expect(page.getByTestId("record-menu")).toBeHidden();

  await page.getByTestId("load-hotspot").click();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("record-backup-export").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^angel2-records-\d{8}-\d{6}Z\.json$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const exported = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
    format: string;
    version: number;
    slots: Array<{ version: number } | null>;
  };
  expect(exported).toMatchObject({
    format: SAVE_BACKUP_FORMAT,
    version: SAVE_BACKUP_VERSION,
  });
  expect(exported.slots).toHaveLength(SAVE_SLOT_COUNT);
  expect(exported.slots[0]?.version).toBe(SAVE_VERSION);
  await expect(page.getByTestId("record-panel-status")).toHaveText("已匯出 1 筆記錄。");

  const fileInput = page.getByTestId("record-backup-file");
  await fileInput.setInputFiles({
    name: "not-a-save.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"format":"wrong"}'),
  });
  await expect(page.getByTestId("record-panel-status"))
    .toHaveText("匯入失敗：檔案格式、版本或記錄內容不相容。");
  expect(await page.evaluate(() => localStorage.getItem("angel2.save.1"))).not.toBeNull();

  const currentSave = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("angel2.save.1") ?? "null") as Record<string, unknown>);
  const slots = Array.from<Record<string, unknown> | null>(
    { length: SAVE_SLOT_COUNT },
    () => null,
  );
  slots[2] = currentSave;
  const backup = JSON.stringify({
    format: SAVE_BACKUP_FORMAT,
    version: SAVE_BACKUP_VERSION,
    exportedAt: "2026-08-20T12:34:56.000Z",
    slots,
  });
  const selectBackup = () => fileInput.setInputFiles({
    name: "angel2-records.json",
    mimeType: "application/json",
    buffer: Buffer.from(backup),
  });

  await selectBackup();
  const confirm = page.getByTestId("record-backup-confirm");
  await expect(confirm).toBeVisible();
  await expect(page.getByTestId("record-backup-cancel-import"))
    .toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("record-backup-summary"))
    .toHaveText("備份時間 2026-08-20 12:34 UTC，共 1 筆有效記錄。");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-record-backup-confirm.png",
  });

  // 批次還原預設停在「取消」，而且取消後仍留在原本的讀取頁。
  await page.keyboard.press("Enter");
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("angel2.save.1"))).not.toBeNull();

  await selectBackup();
  await page.getByTestId("record-backup-confirm-import").click();
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await expect(page.getByTestId("record-panel-status")).toHaveText("已從備份還原 1 筆記錄。");
  await expect(page.getByTestId("record-slot-1")).toContainText("此處沒有記錄");
  await expect(page.getByTestId("record-slot-1")).toBeDisabled();
  await expect(page.getByTestId("record-slot-3")).not.toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem("angel2.save.1"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("angel2.save.3"))).not.toBeNull();

  const battleAfterBackup = await debugState(page);
  expect(battleAfterBackup.units).toEqual(battleBeforeBackup.units);
  expect(battleAfterBackup.rngState).toBe(battleBeforeBackup.rngState);
  expect(battleAfterBackup.round).toBe(battleBeforeBackup.round);
  expect(battleAfterBackup.cursor).toEqual(battleBeforeBackup.cursor);
  expect(battleAfterBackup.cameraOrigin).toEqual(battleBeforeBackup.cameraOrigin);
});

/**
 * 存檔先按讀取路徑校驗，讀不回來的記錄不寫入。職業行動夾具把妮雅變成魔術士，而第 0 關的
 * 存檔 schema 只收士兵／騎兵／戰士／弓兵／修女，這個棋盤寫出的正是讀取時會被拒絕的記錄。
 * 面板不收起、標題列說明原因、該槽仍列著原有記錄；之後的備份回報照常接手同一欄。
 */
test("RHP-03c: a record the load path would reject leaves the slot and keeps the panel open", async ({ page }) => {
  const refusals: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("未儲存")) refusals.push(message.text());
  });
  await page.goto("/?debugScenario=stage-00-player&difficulty=0&test=1");
  await waitForPhase(page, "player");
  await page.evaluate(() => window.__ANGEL2__?.clearSaves());
  await page.keyboard.press("Escape");
  await page.getByTestId("system-command-save").click();
  await page.getByTestId("record-slot-1").click();
  await expect.poll(async () => (await debugState(page)).statusMessage).toBe("已儲存至記錄 1。");
  const kept = await page.evaluate(() => localStorage.getItem("angel2.save.1"));
  const keptCount = (JSON.parse(kept ?? "null") as { saveCount: number }).saveCount;

  // 妮雅以 299 经验入关、经验只增不减，转职后也不再是士兵：0 经验的士兵妮雅
  // 是读取路径必拒的棋盘。（二转职业不能再充当反例——第 0 关可以一路转到第 4 层。）
  await page.evaluate(() => window.__ANGEL2__?.forceClassActionSetup("soldier"));
  await page.keyboard.press("Escape");
  await page.getByTestId("system-command-save").click();
  await page.getByTestId("record-slot-1").click();

  const notice = "記錄 1 未儲存：資料校驗失敗，原有記錄保持不變。";
  const status = page.getByTestId("record-panel-status");
  await expect(status).toHaveText(notice);
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await expect(page.getByTestId("record-slot-1").locator(".record-cell-count"))
    .toHaveText(String(keptCount));
  expect(await page.evaluate(() => localStorage.getItem("angel2.save.1"))).toBe(kept);
  expect(refusals).toEqual([
    expect.stringContaining("記錄 1 未儲存：stage-00 第 1 回合的戰中記錄未通過讀取校驗。"),
  ]);
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-record-save-refused.png",
  });

  // 換槽會重繪面板，提示仍在；匯出的回報後到，接手同一欄，重繪也不會把舊提示蓋回來。
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("record-slot-2")).toHaveAttribute("aria-current", "true");
  await expect(status).toHaveText(notice);
  const download = page.waitForEvent("download");
  await page.getByTestId("record-backup-export").click();
  await download;
  await expect(status).toHaveText("已匯出 1 筆記錄。");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("record-slot-1")).toHaveAttribute("aria-current", "true");
  await expect(status).toHaveText("已匯出 1 筆記錄。");

  await page.locator("[data-action=close-record-menu]").click();
  await expect(page.getByTestId("record-menu")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("system-menu")).toBeHidden();
  await expect(page.getByTestId("status-strip")).toHaveText(notice);
  expect(await page.evaluate(() => localStorage.getItem("angel2.save.1"))).toBe(kept);
});

test("RHP-03d: in-game record pages delete only the selected record and leave the battle alone", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => window.__ANGEL2__?.clearSaves());
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  for (const slot of [1, 2]) {
    await page.getByTestId("save-hotspot").click();
    await page.getByTestId(`record-slot-${slot}`).click();
    await expect(page.getByTestId("record-menu")).toBeHidden();
  }
  const storedSlot = (slot: number) => page.evaluate(
    (key) => localStorage.getItem(key),
    `angel2.save.${slot}`,
  );
  const firstRecord = await storedSlot(1);
  const battleBeforeDelete = await debugState(page);

  await page.getByTestId("load-hotspot").click();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await expect(page.getByRole("group", { name: "記錄工具" }).getByRole("button"))
    .toHaveText(["匯 出", "匯 入", "刪 除"]);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("record-slot-2")).toHaveAttribute("aria-current", "true");
  await page.getByTestId("record-backup-delete").click();
  const confirm = page.getByTestId("record-delete-confirm");
  await expect(confirm).toBeVisible();
  await expect(page.getByTestId("record-delete-title")).toHaveText("刪除記錄 2？");
  await expect(page.getByTestId("record-delete-summary")).toContainText("瓦爾克麗宮・第 1 回合・過關斬將");
  await expect(page.getByTestId("record-delete-cancel")).toHaveAttribute("aria-current", "true");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-record-delete-confirm.png",
  });

  // The confirmation opens on 取消, and a right click backs out of it like Esc.
  await page.getByTestId("record-delete-confirm-delete").hover();
  await page.getByTestId("game-screen").click({ button: "right", position: { x: 600, y: 300 } });
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  expect(await storedSlot(2)).not.toBeNull();

  await page.getByTestId("record-backup-delete").click();
  await page.getByTestId("record-delete-confirm-delete").click();
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId("record-panel-status")).toHaveText("已刪除記錄 2。");
  await expect(page.getByTestId("record-slot-2")).toContainText("此處沒有記錄");
  await expect(page.getByTestId("record-slot-2")).toBeDisabled();
  await expect(page.getByTestId("record-slot-1")).not.toBeDisabled();
  expect(await storedSlot(2)).toBeNull();
  expect(await storedSlot(1)).toBe(firstRecord);

  await page.keyboard.press("ArrowDown");
  await page.getByTestId("record-backup-delete").click();
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId("record-panel-status")).toHaveText("記錄 3 是空槽，沒有可刪除的資料。");

  const battleAfterDelete = await debugState(page);
  expect(battleAfterDelete.units).toEqual(battleBeforeDelete.units);
  expect(battleAfterDelete.rngState).toBe(battleBeforeDelete.rngState);
  expect(battleAfterDelete.round).toBe(battleBeforeDelete.round);
  expect(battleAfterDelete.cursor).toEqual(battleBeforeDelete.cursor);
});

test("RHP-04: grid, edge-scroll and portrait objects control persistent presentation only", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => localStorage.removeItem("angel2.preferences.presentation.v1"));
  await page.reload();
  await waitForPhase(page, "prebattleStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  const canvas = page.getByTestId("battle-canvas");
  await canvas.hover({ position: { x: 420, y: 45 } });

  const baseline = await debugState(page);
  expect(baseline).toMatchObject({
    battlePresentation: "full",
    gridEnabled: false,
    edgeScrollEnabled: true,
    portraitsEnabled: true,
    aiDialogueEnabled: true,
  });
  await expect(canvas).toHaveAttribute("data-grid-enabled", "false");
  await expect(canvas).toHaveAttribute("data-grid-line-count", "0");

  /**
   * What the player sees at `position`: the system cursor drawn from the same
   * A/0001 frame (or the remake's diagonal pixel table) at the game scale, one
   * logical pixel per CSS pixel here, with the in-screen sprite hidden, so it
   * moves without the sprite's frame of lag; plus the host cursor rule that
   * stands in whenever no pointer position is known yet, read by lifting the
   * takeover for one synchronous style read.
   */
  const pointerPresentation = async (
    position: { x: number; y: number },
    cursor: BattlePointerCursor,
  ) => {
    await canvas.hover({ position });
    await expect(canvas).toHaveAttribute("data-native-pointer-cursor", cursor);
    await expect(page.getByTestId("game-screen")).toHaveAttribute("data-native-pointer", "hardware");
    await expect(page.getByTestId("native-pointer")).toBeHidden();
    const hardware = await readHardwarePointer(canvas, cursor, NATIVE_POINTER_SPRITES[cursor].hotspot, 1);
    expect(hardware).toMatchObject({ resolution: 1, matchesArt: true });
    expect(hardware.hotspotInArt).toEqual(hardware.expectedHotspotInArt);
    return canvas.evaluate((element, cursorName) => {
      const screen = element.closest<HTMLElement>(".logical-screen")!;
      screen.removeAttribute("data-native-pointer");
      const hostFallback = getComputedStyle(element).cursor;
      screen.dataset.nativePointer = "hardware";
      const style = getComputedStyle(screen);
      const source = cursorName === "hand" ? "--native-cursor-hand-source" : `--native-cursor-${cursorName}-source`;
      return {
        art: style.getPropertyValue(
          cursorName === "hand" ? "--native-cursor-hand-image"
            : cursorName.includes("-") ? `--edge-scroll-cursor-${cursorName}-image` : `--native-cursor-${cursorName}-image`,
        ).trim(),
        source: style.getPropertyValue(source),
        hostFallback,
      };
    }, cursor);
  };
  const expectNativePointer = async (
    position: { x: number; y: number },
    cursor: "hand" | "up" | "down" | "left" | "right",
    frame: number,
    asset: string,
  ) => {
    const read = await pointerPresentation(position, cursor);
    await expect(canvas).toHaveAttribute("data-native-pointer-frame", String(frame));
    // The stage pack stages the pointer art as opaque object URLs; the companion
    // `--*-source` variable names the A/0001 file behind them. The system cursor
    // above was matched pixel for pixel against that staged art.
    expect(read.art).toContain("blob:");
    expect(read.source).toContain(asset);
    expect(read.hostFallback).toContain("blob:");
  };
  // The corners pan along both axes, so they show the remake's diagonal arrows:
  // no A/0001 frame, and an image drawn from the pixel table with its hotspot
  // on the tip.
  const expectDiagonalPointer = async (
    position: { x: number; y: number },
    cursor: DiagonalEdgeScrollCursor,
  ) => {
    const read = await pointerPresentation(position, cursor);
    await expect(canvas).not.toHaveAttribute("data-native-pointer-frame");
    const art = DIAGONAL_EDGE_SCROLL_CURSOR_ART[cursor];
    const image = /^url\("data:image\/png;base64,([^"]+)"\)$/u.exec(read.art);
    const fallback = /^url\("data:image\/png;base64,([^"]+)"\) (\d+) (\d+), ([a-z-]+)$/u.exec(read.hostFallback);
    expect(fallback?.[1]).toBe(image?.[1]);
    expect(fallback?.slice(2)).toEqual([String(art.hotspot.x), String(art.hotspot.y), art.fallback]);
    const decoded = decodeScreenshot(Buffer.from(image?.[1] ?? "", "base64"));
    expect([decoded.width, decoded.height]).toEqual([art.rows[0].length, art.rows.length]);
    const drawn = art.rows.map((row, y) => [...row].map((_, x) => {
      const offset = (y * decoded.width + x) * decoded.channels;
      const [red, green, blue, alpha] = decoded.pixels.subarray(offset, offset + 4);
      if (alpha === 0) return ".";
      return red === 255 && green === 255 && blue === 255 && alpha === 255 ? "#" : "?";
    }).join(""));
    expect(drawn).toEqual(art.rows);
  };
  await expectNativePointer({ x: 420, y: 45 }, "hand", 0, "command-menu-pointer.png");

  const grid = page.getByTestId("grid-hotspot");
  const edgeScroll = page.getByTestId("edge-scroll-hotspot");
  const portraits = page.getByTestId("portraits-hotspot");
  const gridArt = page.getByTestId("tactical-panel-grid-state");
  const edgeScrollArt = page.getByTestId("tactical-panel-edgeScroll-state");
  const portraitsArt = page.getByTestId("tactical-panel-portraits-state");
  const battleAnimationArt = page.getByTestId("tactical-panel-battleAnimation-state");
  await expect(gridArt).toHaveAttribute("data-native-frame", "24");
  await expect(edgeScrollArt).toHaveAttribute("data-native-frame", "27");
  await expect(portraitsArt).toHaveAttribute("data-native-frame", "31");
  await expect(battleAnimationArt).toHaveAttribute("data-native-frame", "21");
  await grid.click();
  expect((await debugState(page)).gridEnabled).toBe(true);
  await expect(canvas).toHaveAttribute("data-grid-enabled", "true");
  await expect(canvas).toHaveAttribute("data-grid-line-count", "102");
  await expect(gridArt).toHaveAttribute("data-state", "on");
  await expect(gridArt).toHaveAttribute("data-native-frame", "25");
  await grid.hover();
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-side-panel-grid-enabled.png",
  });

  await edgeScroll.click();
  expect((await debugState(page)).edgeScrollEnabled).toBe(false);
  await expect(canvas).toHaveAttribute("data-edge-scroll-enabled", "false");
  await expect(edgeScrollArt).toHaveAttribute("data-state", "off");
  await expect(edgeScrollArt).toHaveAttribute("data-native-frame", "26");
  const cameraBeforeDisabledEdge = (await debugState(page)).cameraOrigin;
  await expectNativePointer({ x: 220, y: 5 }, "up", 1, "native-cursor-up.png");
  await expectDiagonalPointer({ x: 5, y: 5 }, "up-left");
  await expectDiagonalPointer({ x: 450, y: 5 }, "up-right");
  await expectDiagonalPointer({ x: 5, y: 340 }, "down-left");
  await expectDiagonalPointer({ x: 450, y: 340 }, "down-right");
  await expectNativePointer({ x: 220, y: 340 }, "down", 2, "native-cursor-down.png");
  await expectNativePointer({ x: 5, y: 177 }, "left", 3, "native-cursor-left.png");
  await expect(canvas).toHaveAttribute("data-edge-pan-direction", "0,0");
  await expectNativePointer({ x: 450, y: 177 }, "right", 4, "native-cursor-right.png");
  await expectNativePointer({ x: 420, y: 45 }, "hand", 0, "command-menu-pointer.png");
  await page.waitForTimeout(EDGE_PAN_SETTLE_MS);
  expect((await debugState(page)).cameraOrigin).toEqual(cameraBeforeDisabledEdge);

  // The native edge direction survives the toggle: with automatic scrolling
  // off, primary down still moves once immediately and repeats while held.
  const cameraBeforeDisabledClick = (await debugState(page)).cameraOrigin;
  await canvas.click({ position: { x: 5, y: 177 } });
  await expect.poll(async () => (await debugState(page)).cameraOrigin.x).toBe(
    cameraBeforeDisabledClick.x - 1,
  );
  await expect(canvas).toHaveAttribute("data-edge-pan-direction", "0,0");
  const cameraAfterDisabledClick = (await debugState(page)).cameraOrigin;
  await page.waitForTimeout(EDGE_PAN_SETTLE_MS);
  expect((await debugState(page)).cameraOrigin).toEqual(cameraAfterDisabledClick);
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-disabled-edge-click-pan.png",
  });

  const canvasBounds = await canvas.boundingBox();
  expect(canvasBounds).not.toBeNull();
  await page.mouse.move(canvasBounds!.x + 5, canvasBounds!.y + 177);
  await page.mouse.down({ button: "left" });
  await expect(canvas).toHaveAttribute("data-primary-pointer-held", "true");
  await expect(canvas).toHaveAttribute("data-edge-pan-direction", "-1,0");
  await expect.poll(async () => (await debugState(page)).cameraOrigin.x).toBeLessThanOrEqual(
    cameraAfterDisabledClick.x - 2,
  );
  await page.mouse.up({ button: "left" });
  await expect(canvas).toHaveAttribute("data-primary-pointer-held", "false");
  await expect(canvas).toHaveAttribute("data-edge-pan-direction", "0,0");
  const cameraAfterDisabledHold = (await debugState(page)).cameraOrigin;
  await page.waitForTimeout(EDGE_PAN_SETTLE_MS);
  expect((await debugState(page)).cameraOrigin).toEqual(cameraAfterDisabledHold);

  const restoreSteps = cameraBeforeDisabledEdge.x - cameraAfterDisabledHold.x;
  expect(restoreSteps).toBeGreaterThan(0);
  for (let step = 0; step < restoreSteps; step += 1) {
    await canvas.click({ position: { x: 450, y: 177 } });
  }
  expect((await debugState(page)).cameraOrigin).toEqual(cameraBeforeDisabledEdge);
  await expectNativePointer({ x: 420, y: 45 }, "hand", 0, "command-menu-pointer.png");

  await edgeScroll.click();
  await expect(canvas).toHaveAttribute("data-edge-scroll-enabled", "true");
  await edgeScroll.click();
  await expect(canvas).toHaveAttribute("data-edge-scroll-enabled", "false");
  await expect(edgeScrollArt).toHaveAttribute("data-native-frame", "26");

  await portraits.click();
  expect((await debugState(page)).portraitsEnabled).toBe(false);
  await expect(portraitsArt).toHaveAttribute("data-state", "off");
  await expect(portraitsArt).toHaveAttribute("data-native-frame", "30");
  await canvas.hover({ position: { x: 220, y: 177 } });
  await expect(page.getByTestId("game-screen")).toHaveAttribute("data-hud-mode", "tactical");
  await expect(page.getByTestId("unit-detail")).toHaveCount(0);
  await expect(portraits).toBeVisible();
  await portraits.click();
  await expect(page.getByTestId("game-screen")).toHaveAttribute("data-hud-mode", "unit");
  await expect(page.getByTestId("unit-detail")).toBeVisible();
  await canvas.hover({ position: { x: 420, y: 45 } });
  await portraits.click();
  expect((await debugState(page)).portraitsEnabled).toBe(false);

  await page.getByTestId("battle-presentation-hotspot").click();
  expect((await debugState(page)).battlePresentation).toBe("map");
  await expect(battleAnimationArt).toHaveAttribute("data-state", "off");
  await expect(battleAnimationArt).toHaveAttribute("data-native-frame", "20");
  const afterToggles = await debugState(page);
  expect(afterToggles.units).toEqual(baseline.units);
  expect(afterToggles.rngState).toBe(baseline.rngState);
  expect(afterToggles.cameraOrigin).toEqual(baseline.cameraOrigin);
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-side-panel-toggle-visuals.png",
  });

  await page.getByTestId("system-menu-button").click();
  await page.getByTestId("system-command-settings").click();
  await expect(page.getByTestId("presentation-button").locator(".native-settings-state")).toHaveText("OFF");
  await expect(page.getByTestId("grid-button").locator(".native-settings-state")).toHaveText("ON");
  await expect(page.getByTestId("edge-scroll-button").locator(".native-settings-state")).toHaveText("OFF");
  await expect(page.getByTestId("portraits-button").locator(".native-settings-state")).toHaveText("OFF");
  await expect(page.getByTestId("ai-dialogue-button").locator(".native-settings-state")).toHaveText("ON");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-settings-ai-dialogue.png",
  });
  await page.getByTestId("ai-dialogue-button").click();
  await expect(page.getByTestId("ai-dialogue-button").locator(".native-settings-state")).toHaveText("OFF");
  expect((await debugState(page)).aiDialogueEnabled).toBe(false);

  await page.reload();
  await waitForPhase(page, "prebattleStory");
  expect(await debugState(page)).toMatchObject({
    battlePresentation: "map",
    gridEnabled: true,
    edgeScrollEnabled: false,
    portraitsEnabled: false,
    aiDialogueEnabled: false,
  });
});

test("RHP-05: sound desk object exposes independent volume and four persistent request gates", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => localStorage.removeItem("angel2.preferences.sound.v1"));
  await page.reload();
  await waitForPhase(page, "prebattleStory");
  const app = page.locator("#app");
  await expect(app).toHaveAttribute("data-speech-effect-count", "0");
  await expect(app).toHaveAttribute("data-movement-effect-count", "0");
  await expect(app).toHaveAttribute("data-combat-effect-count", "0");
  await expect(app).toHaveAttribute("data-key-effect-count", "0");
  await expect(app).toHaveAttribute("data-sound-effect-volume-level", "2");
  await expect(app).toHaveAttribute("data-sound-effect-gain", "0.5");

  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });

  const baseline = await debugState(page);
  expect(baseline).toMatchObject({
    soundEffectVolume: 2,
    speechEnabled: true,
    movementSoundEnabled: true,
    combatSoundEnabled: true,
    keySoundEnabled: true,
  });
  expect(Number(await app.getAttribute("data-movement-effect-count"))).toBeGreaterThan(0);

  const soundHotspot = page.getByTestId("sound-hotspot");
  await expect(soundHotspot).toBeVisible();
  await soundHotspot.click();
  await expect(page.getByTestId("sound-settings-menu")).toBeVisible();
  expect((await debugState(page))).toMatchObject({
    soundSettingsOpen: true,
    soundSettingsReturn: "battle",
  });
  await expect(page.getByTestId("sound-speech-button")).toHaveText("說話 開");
  await expect(page.getByTestId("sound-movement-button")).toHaveText("移動 開");
  await expect(page.getByTestId("sound-combat-button")).toHaveText("戰鬥 開");
  await expect(page.getByTestId("sound-key-button")).toHaveText("按鍵 開");
  await expect(page.getByTestId("sound-effect-volume-2")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("m");
  await page.keyboard.press("Tab");
  await page.keyboard.press("o");
  await expect(page.getByTestId("sound-settings-menu")).toBeVisible();
  expect((await debugState(page))).toMatchObject({
    musicVolume: baseline.musicVolume,
    groupCommandOpen: false,
    objectiveOpen: false,
  });
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-side-panel-sound-settings.png",
  });

  await page.getByTestId("sound-effect-volume-1").click();
  expect((await debugState(page)).soundEffectVolume).toBe(1);
  await expect(app).toHaveAttribute("data-sound-effect-volume-level", "1");
  await expect(app).toHaveAttribute("data-sound-effect-gain", "0.25");
  await expect(page.getByTestId("sound-effect-volume-1")).toHaveAttribute("aria-checked", "true");

  await page.getByTestId("sound-speech-button").click();
  await page.getByTestId("sound-combat-button").click();
  await page.getByTestId("sound-key-button").click();
  const keyCountAfterDisable = Number(await app.getAttribute("data-key-effect-count"));
  await page.getByTestId("sound-movement-button").click();
  await page.getByTestId("sound-movement-button").click();
  expect(Number(await app.getAttribute("data-key-effect-count"))).toBe(keyCountAfterDisable);

  const afterToggles = await debugState(page);
  expect(afterToggles).toMatchObject({
    speechEnabled: false,
    movementSoundEnabled: true,
    combatSoundEnabled: false,
    keySoundEnabled: false,
  });
  expect(afterToggles.units).toEqual(baseline.units);
  expect(afterToggles.rngState).toBe(baseline.rngState);
  expect(afterToggles.cursor).toEqual(baseline.cursor);
  expect(afterToggles.cameraOrigin).toEqual(baseline.cameraOrigin);

  await page.getByTestId("close-sound-settings").click();
  await expect(page.getByTestId("sound-settings-menu")).toBeHidden();
  await expect(page.getByTestId("system-menu")).toBeHidden();

  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("angel2.preferences.sound.v1") ?? "null"))).toEqual({
    soundEffectVolume: 1,
    speechEnabled: false,
    movementSoundEnabled: true,
    combatSoundEnabled: false,
    keySoundEnabled: false,
  });

  await page.reload();
  await waitForPhase(page, "prebattleStory");
  expect(await debugState(page)).toMatchObject({
    soundEffectVolume: 1,
    speechEnabled: false,
    movementSoundEnabled: true,
    combatSoundEnabled: false,
    keySoundEnabled: false,
  });
  await expect(app).toHaveAttribute("data-speech-effect-count", "0");
  await expect(app).toHaveAttribute("data-key-effect-count", "0");
  await expect(app).toHaveAttribute("data-sound-effect-volume-level", "1");
  await expect(app).toHaveAttribute("data-sound-effect-gain", "0.25");
  await expect.poll(async () => Number(await app.getAttribute("data-speech-effect-request-count"))).toBeGreaterThan(0);
  await expect(app).toHaveAttribute("data-speech-effect-count", "0");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  expect(Number(await app.getAttribute("data-key-effect-request-count"))).toBeGreaterThan(0);
  expect(Number(await app.getAttribute("data-movement-effect-count"))).toBeGreaterThan(0);
  expect(Number(await app.getAttribute("data-movement-effect-request-count"))).toBeGreaterThan(0);
  await expect(app).toHaveAttribute("data-speech-effect-count", "0");
  await expect(app).toHaveAttribute("data-key-effect-count", "0");

  await page.evaluate(() => window.__ANGEL2__?.forceMultipleTargets());
  await page.keyboard.press(" ");
  await enterAttackTargeting(page);
  const targeting = await debugState(page);
  const target = targeting.targets[0];
  await clickCanvas(
    page,
    40 + (target.x - targeting.cameraOrigin.x) * 40 + 20,
    23 + (target.y - targeting.cameraOrigin.y) * 44 + 22,
  );
  await page.waitForFunction(() => window.__ANGEL2__?.getState().audioCueLog.some(
    ({ reason }: { reason: string }) => reason.startsWith("full-"),
  ));
  expect((await debugState(page)).audioCueLog.some(({ reason }) => reason.startsWith("full-"))).toBe(true);
  expect(Number(await app.getAttribute("data-combat-effect-request-count"))).toBeGreaterThan(0);
  await expect(app).toHaveAttribute("data-combat-effect-count", "0");
});

test("RHP-05b: the 移動 switch gates the ordinary player walk, not only scripted movement", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => localStorage.removeItem("angel2.preferences.sound.v1"));
  await page.reload();
  await waitForPhase(page, "prebattleStory");
  const app = page.locator("#app");

  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  const movementRequests = async () => Number(await app.getAttribute("data-movement-effect-request-count"));
  const movementPlaybacks = async () => Number(await app.getAttribute("data-movement-effect-count"));

  // Walk (29,26) → (28,26) and take it back, so every call leaves the board in
  // its starting arrangement and contributes exactly one ordinary player walk.
  const walkUnitOneCell = async () => {
    await clickCanvas(page, 220, 177);
    await expect(page.getByTestId("action-menu")).toBeVisible();
    await page.getByTestId("unit-command-move").click();
    await expect.poll(async () => (await debugState(page)).actionMode).toBe("move");
    await page.getByTestId("battle-canvas").hover({ position: { x: 180, y: 177 } });
    await clickCanvas(page, 180, 177);
    await expect.poll(async () => (await debugState(page)).commandMenuKind).toBe("postMove");
    await page.getByTestId("unit-command-undo").click();
    await expect.poll(async () => (await debugState(page)).commandMenuKind).toBe("initial");
    await expect.poll(async () => {
      const unit = (await debugState(page)).units.find(({ id }) => id === "1:0");
      return unit ? { x: unit.x, y: unit.y } : undefined;
    }).toEqual({ x: 29, y: 26 });
  };

  // With the switch on, an ordinary player 移動 both requests and plays E/14.
  const enabledRequests = await movementRequests();
  const enabledPlaybacks = await movementPlaybacks();
  await walkUnitOneCell();
  expect(await movementRequests()).toBeGreaterThan(enabledRequests);
  expect(await movementPlaybacks()).toBeGreaterThan(enabledPlaybacks);
  // E/14 runs 1.261 s but this walk is one step, so the clip must already be
  // released once the unit has arrived rather than sounding over the next
  // action. The short release fade is why this polls instead of reading once.
  await expect.poll(async () => await app.getAttribute("data-walk-effect-active"))
    .toBe("false");
  expect((await debugState(page)).movementPresentation).toBeUndefined();

  await page.getByTestId("battle-canvas").click({ button: "right", position: { x: 220, y: 177 } });
  await expect(page.getByTestId("action-menu")).toBeHidden();
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  const soundHotspot = page.getByTestId("sound-hotspot");
  await expect(soundHotspot).toBeVisible();
  await soundHotspot.click();
  await expect(page.getByTestId("sound-settings-menu")).toBeVisible();
  await page.getByTestId("sound-movement-button").click();
  await expect(page.getByTestId("sound-movement-button")).toHaveText("移動 關");
  await page.getByTestId("close-sound-settings").click();
  await expect(page.getByTestId("sound-settings-menu")).toBeHidden();

  // With it off the request still reaches the gate — matching the native
  // wrapper 0000:0249, which tests DS:10EC bit 0 before submitting — but no
  // sound is played, and the deterministic state is untouched.
  const gatedBaseline = await debugState(page);
  const disabledRequests = await movementRequests();
  const disabledPlaybacks = await movementPlaybacks();
  await walkUnitOneCell();
  expect(await movementRequests()).toBeGreaterThan(disabledRequests);
  expect(await movementPlaybacks()).toBe(disabledPlaybacks);
  const gatedAfter = await debugState(page);
  expect(gatedAfter.rngState).toBe(gatedBaseline.rngState);
  expect(gatedAfter.units).toEqual(gatedBaseline.units);
});

test("RHP-06: music desk object selects five persistent levels without restarting transport", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => localStorage.removeItem("angel2.preferences.music.v1"));
  await page.reload();
  await waitForPhase(page, "prebattleStory");
  const app = page.locator("#app");
  await expect(app).toHaveAttribute("data-music-volume-level", "4");
  await expect(app).toHaveAttribute("data-music-volume", "0.32");

  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await expect(app).toHaveAttribute("data-music-track", "MUSIC/6", { timeout: 10_000 });
  await expect(app).toHaveAttribute("data-music-part", "loop");
  await expect(app).toHaveAttribute("data-music-playing", "true");
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });

  const baseline = await debugState(page);
  expect(baseline.musicVolume).toBe(4);
  const musicHotspot = page.getByTestId("music-hotspot");
  await expect(musicHotspot).toBeVisible();
  await musicHotspot.click();
  await expect(page.getByTestId("music-settings-menu")).toBeVisible();
  expect((await debugState(page))).toMatchObject({
    musicSettingsOpen: true,
    musicSettingsReturn: "battle",
  });
  await expect(page.getByTestId("music-volume-4")).toHaveAttribute("aria-checked", "true");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-side-panel-music-settings.png",
  });

  const trackBeforeLevels = await app.getAttribute("data-music-track");
  const partBeforeLevels = await app.getAttribute("data-music-part");
  const playRequestsBeforeLevels = await app.getAttribute("data-music-play-request-count");
  const expectStableTransport = async (level: 0 | 2 | 3, gain: string) => {
    await page.getByTestId(`music-volume-${level}`).click();
    expect((await debugState(page)).musicVolume).toBe(level);
    await expect(app).toHaveAttribute("data-music-volume-level", String(level));
    await expect(app).toHaveAttribute("data-music-volume", gain);
    await expect(app).toHaveAttribute("data-music-playing", "true");
    await expect(app).toHaveAttribute("data-music-track", trackBeforeLevels ?? "");
    await expect(app).toHaveAttribute("data-music-part", partBeforeLevels ?? "");
    await expect(app).toHaveAttribute("data-music-play-request-count", playRequestsBeforeLevels ?? "");
  };
  await expectStableTransport(2, "0.16");
  await expectStableTransport(0, "0");
  await expectStableTransport(3, "0.24");

  const afterLevels = await debugState(page);
  expect(afterLevels.units).toEqual(baseline.units);
  expect(afterLevels.rngState).toBe(baseline.rngState);
  expect(afterLevels.cursor).toEqual(baseline.cursor);
  expect(afterLevels.cameraOrigin).toEqual(baseline.cameraOrigin);
  await page.getByTestId("close-music-settings").click();
  await expect(page.getByTestId("music-settings-menu")).toBeHidden();

  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("angel2.preferences.music.v1") ?? "null"))).toEqual({
    musicVolume: 3,
    musicStyle: "original",
  });
  await page.reload();
  await waitForPhase(page, "prebattleStory");
  expect((await debugState(page)).musicVolume).toBe(3);
  await expect(app).toHaveAttribute("data-music-volume-level", "3");
  await expect(app).toHaveAttribute("data-music-volume", "0.24");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.keyboard.press("m");
  await expect(page.getByTestId("music-settings-menu")).toBeVisible();
  await expect(page.getByTestId("music-volume-3")).toHaveAttribute("aria-checked", "true");
});

test("RHP-07: all twelve desk objects are discoverable, accessible and coordinate-operable", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => window.__ANGEL2__?.clearSaves());
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });

  const screen = page.getByTestId("game-screen");
  const tooltip = page.getByTestId("side-panel-tooltip");
  const hotspots = [
    { id: "save", testId: "save-hotspot", label: "儲存記錄", bounds: [489, 88, 32, 35] },
    { id: "load", testId: "load-hotspot", label: "讀取記錄", bounds: [526, 110, 45, 27] },
    { id: "grid", testId: "grid-hotspot", label: "地圖方格", bounds: [602, 65, 25, 20] },
    { id: "sound", testId: "sound-hotspot", label: "音效開關", bounds: [587, 33, 26, 21] },
    { id: "edgeScroll", testId: "edge-scroll-hotspot", label: "地圖捲動", bounds: [580, 107, 28, 31] },
    { id: "portraits", testId: "portraits-hotspot", label: "人物圖像", bounds: [611, 108, 17, 25] },
    { id: "battleAnimation", testId: "battle-presentation-hotspot", label: "戰鬥動畫", bounds: [504, 8, 36, 39] },
    { id: "music", testId: "music-hotspot", label: "音樂開關", bounds: [524, 77, 42, 28] },
    { id: "groupCommands", testId: "group-command-hotspot", label: "集體命令", bounds: [490, 36, 24, 25] },
    { id: "objectives", testId: "objectives-hotspot", label: "勝利條件", bounds: [571, 75, 30, 12] },
    { id: "allRest", testId: "all-rest-hotspot", label: "全部休息", bounds: [490, 61, 26, 24] },
    { id: "systemMenu", testId: "system-menu-button", label: "遊戲功能", bounds: [545, 6, 16, 37] },
  ] as const;

  await expect(screen).toHaveAttribute("data-side-panel-hotspots", "active");
  await expect(tooltip).toBeHidden();
  for (const hotspot of hotspots) {
    const button = page.getByTestId(hotspot.testId);
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute("aria-label", hotspot.label);
    expect(await button.evaluate((element) => {
      const style = getComputedStyle(element);
      return [
        Math.round(Number.parseFloat(style.left)),
        Math.round(Number.parseFloat(style.top)),
        Math.round(Number.parseFloat(style.width)),
        Math.round(Number.parseFloat(style.height)),
      ];
    })).toEqual(hotspot.bounds);
  }
  await expect(page.getByTestId("grid-hotspot")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("edge-scroll-hotspot")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("portraits-hotspot")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("battle-presentation-hotspot")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("sound-hotspot")).toHaveAttribute("aria-haspopup", "dialog");
  await expect(page.getByTestId("music-hotspot")).toHaveAttribute("aria-haspopup", "dialog");
  await expect(page.getByTestId("system-menu-button")).toHaveAttribute("aria-haspopup", "menu");
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-cursor-frame-style", "native-bevel");
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute(
    "data-cursor-frame-shadow",
    "palette-0:40x44:2px",
  );
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute(
    "data-cursor-frame-highlight",
    "palette-15:39x43:1px",
  );

  await page.getByTestId("system-menu-button").hover();
  expect(await page.getByTestId("system-menu-button").evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      borderWidth: style.borderTopWidth,
      borderColor: style.borderTopColor,
      backgroundColor: style.backgroundColor,
      outlineStyle: style.outlineStyle,
    };
  })).toEqual({
    borderWidth: "1px",
    borderColor: "rgba(255, 229, 107, 0.38)",
    backgroundColor: "rgba(255, 229, 107, 0.04)",
    outlineStyle: "none",
  });
  await page.waitForTimeout(250);
  await expect(tooltip).toBeHidden();
  await expect(tooltip).toHaveText("遊戲功能", { timeout: 1_000 });
  await expect(tooltip).toBeVisible();
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-side-panel-discovery-hint.png",
  });
  await page.getByTestId("battle-canvas").hover({ position: { x: 420, y: 45 } });
  await expect(tooltip).toBeHidden();

  await page.getByTestId("save-hotspot").focus();
  await expect(tooltip).toHaveText("儲存記錄");
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("load-hotspot")).toBeFocused();
  await expect(tooltip).toHaveText("讀取記錄");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("record-menu")).toBeHidden();

  const logicalClick = async (x: number, y: number) => {
    const box = await screen.boundingBox();
    if (!box) throw new Error("logical screen is not visible");
    await page.mouse.click(
      box.x + x * box.width / 640,
      box.y + y * box.height / 350,
    );
  };
  const center = (id: (typeof hotspots)[number]["id"]) => {
    const hotspot = hotspots.find((entry) => entry.id === id);
    if (!hotspot) throw new Error(`unknown hotspot ${id}`);
    const [left, top, width, height] = hotspot.bounds;
    return [left + width / 2, top + height / 2] as const;
  };
  const clickHotspot = async (id: (typeof hotspots)[number]["id"]) => {
    const [x, y] = center(id);
    await logicalClick(x, y);
  };

  const baseline = await debugState(page);
  await clickHotspot("save");
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await clickHotspot("load");
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await page.keyboard.press("Escape");

  await clickHotspot("grid");
  expect((await debugState(page)).gridEnabled).toBe(true);
  await clickHotspot("grid");
  await clickHotspot("sound");
  await expect(page.getByTestId("sound-settings-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await clickHotspot("edgeScroll");
  expect((await debugState(page)).edgeScrollEnabled).toBe(false);
  await clickHotspot("edgeScroll");
  await clickHotspot("portraits");
  expect((await debugState(page)).portraitsEnabled).toBe(false);
  await clickHotspot("portraits");
  await clickHotspot("battleAnimation");
  expect((await debugState(page)).battlePresentation).toBe("map");
  await clickHotspot("battleAnimation");
  await clickHotspot("music");
  await expect(page.getByTestId("music-settings-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await clickHotspot("groupCommands");
  await expect(page.getByTestId("group-command-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await clickHotspot("objectives");
  await expect(page.getByTestId("objective-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await clickHotspot("systemMenu");
  await expect(page.getByTestId("system-menu")).toBeVisible();
  await page.keyboard.press("Escape");

  const afterNonRuleActions = await debugState(page);
  expect(afterNonRuleActions.units).toEqual(baseline.units);
  expect(afterNonRuleActions.rngState).toBe(baseline.rngState);
  expect(afterNonRuleActions.cursor).toEqual(baseline.cursor);
  expect(afterNonRuleActions.cameraOrigin).toEqual(baseline.cameraOrigin);
  expect(afterNonRuleActions).toMatchObject({
    gridEnabled: false,
    edgeScrollEnabled: true,
    portraitsEnabled: true,
    battlePresentation: "full",
  });

  await clickHotspot("allRest");
  await expect.poll(async () => (await debugState(page)).phase).not.toBe("player");
});

test("RHP-08: the battle text layer draws the original bitmap font at native coordinates", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  const screen = page.getByTestId("game-screen");
  await expect(screen).toHaveAttribute("data-hud-mode", "unit");
  const layer = page.locator(".native-text-layer");
  await expect(layer).toHaveJSProperty("width", 640);
  await expect(layer).toHaveJSProperty("height", 350);

  /** First and last column inside `[left, right)` that any ink or outline touches. */
  const inkColumns = async (left: number, right: number, top: number, height: number) =>
    layer.evaluate((canvas, box) => {
      const width = box.right - box.left;
      const { data } = (canvas as HTMLCanvasElement).getContext("2d")!
        .getImageData(box.left, box.top, width, box.height);
      const columns: number[] = [];
      for (let x = 0; x < width; x += 1) {
        for (let y = 0; y < box.height; y += 1) {
          if (data[(y * width + x) * 4 + 3] !== 0) { columns.push(box.left + x); break; }
        }
      }
      return { first: columns[0], last: columns.at(-1) };
    }, { left, right, top, height });

  // 圖集是非同步解碼的，第一批像素落下之前先等一次。
  await expect.poll(async () => (await inkColumns(470, 640, 124, 17)).first).not.toBeUndefined();

  // 身分列：職業靠右填進八位元組欄（0000:EFFE），所以「士兵」從 x=516 起、末格貼著
  // x=552 的全形斜線；名字靠左（0000:F051）從 x=564 起。
  expect(await inkColumns(470, 640, 124, 17)).toEqual({ first: 516, last: 596 });

  // 五行數值是一整條原生字串：標籤永遠從 x=488 起，五字元數值欄用空白補前導零，
  // 因此整行停在面板內緣之前，而不是把數值齊右靠到 x=637。
  for (const top of [154, 175, 196, 217, 238]) {
    const row = await inkColumns(470, 640, top, 17);
    // 外框畫在 x 與 x+2，而「等」的最左一欄是空的，所以起點是 488 或 489。
    expect(row.first, `row at y=${top}`).toBeGreaterThanOrEqual(488);
    expect(row.first, `row at y=${top}`).toBeLessThanOrEqual(489);
    expect(row.last, `row at y=${top}`).toBeLessThan(630);
  }

  // 回合框只有 DS:600B 一條樣板，起點固定在 x=516。
  expect((await inkColumns(470, 640, 327, 18)).first).toBe(516);
  // 關卡名跑的是 SAY/119 自己的定位字元：游標 120 加一個 72 像素的 tab，五格全形字。
  expect(await inkColumns(0, 470, 333, 18)).toEqual({ first: 192, last: 272 });

  // DOM 仍是無障礙名稱、實況區與驗收讀取的來源，只是字形透明。
  await expect(page.locator(".hud-identity-name")).toHaveText("士兵／妮雅");
  await expect(page.locator("#bottom-round-text")).toHaveText("第 1 回合");
  await expect(page.locator(".bottom-location")).toHaveText("瓦爾克麗宮");
  expect(await page.locator(".hud-identity-name").evaluate((element) =>
    getComputedStyle(element).color)).toBe("rgba(0, 0, 0, 0)");

  await captureVisualAudit(screen, { path: "artifacts/playwright/stage0-native-battle-text.png" });
});

test("S00-I: native range dither and ordinary attack target-count branches", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  // Nia has no adjacent target at the untouched opening: she says so in the
  // native words, then the profession menu returns over a fully bright map.
  await page.keyboard.press(" ");
  await page.getByTestId("unit-command-attack").click();
  const emptyReachLine = page.getByTestId("dialogue-layer");
  await expect(emptyReachLine).toHaveAttribute("data-source-record", "no-target-in-range");
  await expect(emptyReachLine).toContainText("沒有人在我的攻擊範圍內．");
  await expect(emptyReachLine).toBeHidden({ timeout: 15_000 });
  expect((await debugState(page))).toMatchObject({ actionMode: "actionMenu", targets: [] });
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-native-dither-cell-count", "0");
  await page.keyboard.press("Escape");

  // Two legal targets enter manual target selection. Only those two cells
  // remain bright; every other visible cell uses the exact 1/4 dither mask.
  await page.evaluate(() => window.__ANGEL2__?.forceMultipleTargets());
  await page.keyboard.press(" ");
  await page.getByTestId("unit-command-attack").click();
  const multiTarget = await debugState(page);
  expect(multiTarget.actionMode).toBe("target");
  expect(multiTarget.targets).toHaveLength(2);
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-native-dither-cell-count", "68");
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-native-dither-retained-fraction", "0.25");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-native-target-dither.png" });
  await page.getByTestId("battle-canvas").click({ button: "right", position: { x: 220, y: 177 } });
  expect((await debugState(page))).toMatchObject({
    actionMode: "actionMenu",
    selectedId: multiTarget.selectedId,
    cursor: multiTarget.cursor,
    targets: [],
  });
  await page.getByTestId("unit-command-attack").click();
  const restoredTargeting = await debugState(page);
  expect(restoredTargeting.actionMode).toBe("target");
  expect(restoredTargeting.targets).toHaveLength(2);
  const target = restoredTargeting.targets[0];
  await clickCanvas(
    page,
    40 + (target.x - restoredTargeting.cameraOrigin.x) * 40 + 20,
    23 + (target.y - restoredTargeting.cameraOrigin.y) * 44 + 22,
  );
  await expect.poll(async () => (await debugState(page)).units.find((unit) => unit.id === "1:0")?.acted).toBe(true);
  expect((await debugState(page)).actionMode).toBe("idle");
  await expect(page.getByTestId("battle-canvas")).toHaveAttribute("data-native-dither-cell-count", "0");
});

test("REMAKE-180: friendly cells a move may cross stay bright in the native move dither", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  await page.keyboard.press(" ");
  await page.getByTestId("unit-command-move").click();
  const state = await debugState(page);
  expect(state.actionMode).toBe("move");
  const key = ({ x, y }: { x: number; y: number }) => `${x},${y}`;
  const landings = new Set(state.reachable.map(key));
  const allies = new Set(state.units
    .filter((unit) => unit.side === 1 && unit.id !== state.selectedId)
    .map(key));
  // Mode M writes a remaining value into same-side cells, so the native range
  // map leaves them nonzero: they are drawn bright although they are not landings.
  const transit = state.moveRangeDisplay.map(key).filter((cell) => !landings.has(cell));
  expect(transit.length).toBeGreaterThan(0);
  expect(transit.every((cell) => allies.has(cell))).toBe(true);
  expect(state.reachable.every((cell) => state.moveRangeDisplay.some((shown) => key(shown) === key(cell))))
    .toBe(true);

  const canvas = page.getByTestId("battle-canvas");
  const dimmed = new Set(((await canvas.getAttribute("data-native-dither-cells")) ?? "").split(" "));
  const bright = new Set(state.moveRangeDisplay.map(key));
  for (const cell of transit) expect(dimmed.has(cell), cell).toBe(false);
  for (let row = 0; row < 7; row += 1) {
    for (let column = 0; column < 10; column += 1) {
      const cell = key({ x: state.cameraOrigin.x + column, y: state.cameraOrigin.y + row });
      expect(dimmed.has(cell), cell).toBe(!bright.has(cell));
    }
  }
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/remake-180-move-transit-bright.png" });
});

test("S00-J: native map hit, point-drain and death descriptors preserve the board erase boundary", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.evaluate(() => window.__ANGEL2__?.forceVictorySetup());
  await setBattlePresentation(page, "map");

  const setup = await debugState(page);
  const finalEnemy = setup.units.find((unit) => unit.side === 2)!;
  expect(finalEnemy.life).toBe(1);
  expect(setup.battlePresentation).toBe("map");

  await clickCanvas(page, 220, 177);
  const frames = await recordCanvasFrames(page, [
    ...MAP_COMBAT_FRAME_KEYS,
    "mapCombatTarget",
    "combatShadowUnitCount",
    "unitLifeLabelCount",
  ]);
  await page.getByTestId("unit-command-attack").click();
  await frames.captureVisualAudit(page.getByTestId("game-screen"), {
    mapCombatPhase: "primaryHit",
  }, { path: "artifacts/playwright/stage0-map-hit-native-frame.png" });
  await frames.captureVisualAudit(page.getByTestId("game-screen"), {
    mapCombatPhase: "defenderDeath",
    mapCombatFrame: "3",
  }, { path: "artifacts/playwright/stage0-map-death-before-erase.png" });
  await frames.captureVisualAudit(page.getByTestId("game-screen"), {
    mapCombatPhase: "defenderDeath",
    mapCombatFrame: "6",
  }, { path: "artifacts/playwright/stage0-map-death-after-erase.png" });

  // The kill hands straight to the promotion pause, which holds until the player answers.
  await page.waitForFunction(() => {
    const current = window.__ANGEL2__?.getState() as DebugState | undefined;
    return current !== undefined
      && current.combatPresentation === undefined
      && current.promotionUnitIds.length > 0;
  });
  const drawn = await frames.stop();
  const hit = drawnFrames(drawn, { mapCombatPhase: "primaryHit" });
  expect(hit.length).toBeGreaterThan(0);
  for (const frame of hit) {
    expect(frame).toMatchObject({
      mapCombatTarget: finalEnemy.id,
      mapCombatEffectTileCount: "1",
      combatShadowUnitCount: "1",
    });
  }
  expect(drawnFrame(drawn, { mapCombatPhase: "defenderDeath", mapCombatFrame: "3" }))
    .toMatchObject({ mapCombatEffectTileCount: "6", unitLifeLabelCount: "7" });
  const afterErase = drawnFrames(drawn, { mapCombatPhase: "defenderDeath" }).filter((frame) =>
    Number(frame.mapCombatFrame) >= 6
    && Number(frame.mapCombatFrame) < 14
    && Number(frame.mapCombatEffectTileCount) > 0);
  expect(afterErase.length).toBeGreaterThan(0);
  for (const frame of afterErase) expect(frame.unitLifeLabelCount).toBe("6");

  await finishPromotionDialogue(page);
  expect((await debugState(page)).phase).toBe("player");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-promotion-before-victory.png" });
  await confirmPromotion(page, "warrior");
  await waitForPhase(page, "victoryStory");
  const resolved = await debugState(page);
  expect(resolved.lastCombat).toMatchObject({
    defenderId: finalEnemy.id,
    counterOccurred: false,
    defenderDied: true,
  });
  expect(resolved.combatPresentationTrace.filter(({ phase }) => phase === "primaryHit").map(({ frame }) => frame)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  expect(resolved.combatPresentationTrace.filter(({ phase }) => phase === "primaryDamage")).toHaveLength(1);
  expect(resolved.combatPresentationTrace.filter(({ phase }) => phase === "defenderDeath").map(({ frame }) => frame)).toEqual(
    Array.from({ length: 15 }, (_, frame) => frame),
  );
  expect(resolved.combatPresentationTrace.some(({ phase }) => phase.startsWith("counter"))).toBe(false);
});

test("the status strip reports ordinary-combat damage only after the presentation", async ({ page }) => {
  // Both presentations count the life bars down themselves, so the strip must
  // narrate the swing while it plays and report the exchange only once it is
  // over. Writing the damage line before the await spoiled the result under
  // either battle-animation setting.
  const attackWithStatusTrace = async (presentation: "map" | "full") => {
    await page.evaluate(() => {
      const samples: Array<{ presenting: boolean; statusMessage: string }> = [];
      const interval = window.setInterval(() => {
        const current = window.__ANGEL2__?.getState() as DebugState | undefined;
        if (current) samples.push({
          presenting: Boolean(current.combatPresentation),
          statusMessage: current.statusMessage,
        });
      }, 4);
      Object.assign(window, { __statusTrace: samples, __statusTraceInterval: interval });
    });

    await page.keyboard.press(" ");
    // The fixture leaves exactly one adjacent enemy, so 攻擊 auto-locks it and
    // commits without a target click.
    await page.getByTestId("unit-command-attack").click();
    await page.waitForFunction(() => window.__ANGEL2__?.getState().combatPresentation !== undefined);
    await captureVisualAudit(page.getByTestId("game-screen"), {
      path: `artifacts/playwright/stage0-${presentation}-combat-strip-narration.png`,
      animations: "allow",
    });
    await page.waitForFunction(() => window.__ANGEL2__?.getState().combatPresentation === undefined);
    const reported = await debugState(page);
    await captureVisualAudit(page.getByTestId("game-screen"), {
      path: `artifacts/playwright/stage0-${presentation}-combat-strip-report.png`,
      animations: "allow",
    });

    return {
      reported,
      samples: await page.evaluate(() => {
        const holder = window as typeof window & {
          __statusTrace?: Array<{ presenting: boolean; statusMessage: string }>;
          __statusTraceInterval?: number;
        };
        if (holder.__statusTraceInterval !== undefined) window.clearInterval(holder.__statusTraceInterval);
        return holder.__statusTrace ?? [];
      }),
    };
  };

  for (const presentation of ["map", "full"] as const) {
    await page.goto("/?test=1&skipStartup=1");
    await skipStoryDialogue(page);
    await waitForPhase(page, "openingStory");
    await skipStoryDialogue(page);
    await waitForPhase(page, "player");
    await setBattlePresentation(page, presentation);
    // The class-action fixture restarts Nia at zero experience and leaves a
    // second ally unspent, so this swing neither queues a promotion prompt nor
    // hands the phase over — the report it writes is the one that stays up.
    await page.evaluate(() => window.__ANGEL2__?.forceClassActionSetup("cavalry"));

    const { reported, samples } = await attackWithStatusTrace(presentation);
    const presenting = samples.filter(({ presenting: active }) => active);
    expect(presenting.length).toBeGreaterThan(0);
    expect(presenting.every(({ statusMessage }) => !statusMessage.includes("點傷害"))).toBe(true);
    expect(presenting.every(({ statusMessage }) => statusMessage === "妮雅攻擊士兵……")).toBe(true);
    expect(reported.promotionUnitIds).toEqual([]);
    expect(reported.lastCombat!.damage).toBeGreaterThan(0);
    expect(reported.statusMessage).toBe(
      `造成 ${reported.lastCombat!.damage} 點傷害${reported.lastCombat!.counterDamage
        ? `，受到 ${reported.lastCombat!.counterDamage} 點反擊`
        : ""}。`,
    );
  }
});

test("S00-K: native full-screen records, step tables and death sequence preserve map-mode results", async ({ page }) => {
  // The full-screen presentation is a measured wall-clock timeline, so the
  // runs that inspect its individual beats use `slowFull` to play it at native
  // speed instead of the compressed test-mode rate.
  const enterPlayableBattle = async ({ nativeSpeed = false } = {}) => {
    await page.goto(`/?test=1&skipStartup=1${nativeSpeed ? "&slowFull=1" : ""}`);
    await skipStoryDialogue(page);
    await waitForPhase(page, "openingStory");
    await skipStoryDialogue(page);
    await waitForPhase(page, "player");
  };
  const attackFirstForcedTarget = async () => {
    await page.evaluate(() => window.__ANGEL2__?.forceMultipleTargets());
    await page.keyboard.press(" ");
    await enterAttackTargeting(page);
    const targeting = await debugState(page);
    const target = targeting.targets[0];
    const targetUnit = targeting.units.find(({ x, y }) => x === target.x && y === target.y);
    if (!targetUnit) throw new Error("forced ordinary-combat target is missing");
    await clickCanvas(
      page,
      40 + (target.x - targeting.cameraOrigin.x) * 40 + 20,
      23 + (target.y - targeting.cameraOrigin.y) * 44 + 22,
    );
    return {
      id: targetUnit.id,
      life: targetUnit.life,
      experience: targetUnit.experience,
    };
  };

  await enterPlayableBattle();
  await setBattlePresentation(page, "map");
  await attackFirstForcedTarget();
  await confirmPromotion(page);
  // The attack submits the last manual ally and asynchronously starts the
  // enemy route phase. Compare both presentation modes at the same stable
  // round boundary instead of racing different animation durations.
  await waitForPhase(page, "round2Story");
  const mapResolved = await debugState(page);

  await enterPlayableBattle({ nativeSpeed: true });
  await setBattlePresentation(page, "full");
  const fullTargetBefore = await attackFirstForcedTarget();

  const fullLayer = page.getByTestId("combat-presentation");
  // The window opens before the scene: panels first, then the framed stage.
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.fullScene?.showScene === true);
  await expect(fullLayer).toHaveAttribute("data-full-left-record", "M_00/50");
  await expect(fullLayer).toHaveAttribute("data-full-right-record", "Y_00/0");
  // Stage 0's DS:78DC entry is C/5 and its indoor terrain slots never reach
  // the 964E override chain, so the palace backdrop stands for every battle.
  await expect(page.getByTestId("full-combat-background")).toHaveAttribute("data-record", "5");
  await expect(page.getByTestId("full-combat-background"))
    .toHaveAttribute("data-source-url", "/assets/original/full-combat/backgrounds/05.png");
  await expect(page.getByTestId("full-combat-background")).toHaveAttribute("src", /^blob:/u);
  await expect(page.getByTestId("full-left-status")).toBeVisible();
  await expect(page.getByTestId("full-right-status")).toBeVisible();
  await expect(page.getByTestId("full-combat-window")).toBeVisible();

  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.phase === "fullImpact");
  await expect(fullLayer).toHaveAttribute("data-full-combat-phase", "fullImpact");
  await expect(page.getByTestId("full-actor-sprite")).toBeVisible();
  await expect(page.getByTestId("full-victim-sprite")).toBeVisible();
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-reaction", "hurt");
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-frame", "1");
  await expect(page.getByTestId("full-damage-number")).toBeVisible();
  // The post-hit stream sets no animation mode, so the strike's :X flame
  // alternation carries on: the first post-hit substep shows frame 5, as in
  // the stage-0 capture (video frames 116-119).
  await expect.poll(async () => (await debugState(page)).combatPresentationTrace
    .find(({ phase }) => phase === "fullImpact")?.fullScene?.sprites
    .find(({ set }) => set === "plus50")?.frame).toBe(5);
  const primaryImpact = (await debugState(page)).combatPresentationTrace
    .find(({ phase }) => phase === "fullImpact")?.fullScene;
  const primaryImpactActor = primaryImpact?.sprites.find(({ set }) => set === "plus50");
  expect(primaryImpactActor).toMatchObject({ frame: 5, mirror: false });
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-lift", "12");
  await expect(page.getByTestId("hp-bar")).toHaveAttribute(
    "aria-label",
    new RegExp(`生命 ${fullTargetBefore.life}／`),
  );
  await expect(page.getByTestId("exp-bar")).toHaveAttribute(
    "aria-label",
    new RegExp(`經驗 ${fullTargetBefore.experience}／`),
  );
  // The 10 ms return frame can fall entirely between two browser rAF samples
  // under parallel load. Its frame/x path is covered deterministically by the
  // full-combat unit test; this browser gate uses the frozen impact trace and
  // the stable hold below instead of racing that transient frame.
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-full-primary-impact.png",
  });

  // Keep the settled victim and damage number visible for the tuned 667 ms
  // before the counter begins; the primary actor has already left.
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.phase === "fullHold");
  await expect(fullLayer).toHaveAttribute("data-full-combat-phase", "fullHold");
  await expect(page.getByTestId("full-actor-sprite")).toBeHidden();
  await expect(page.getByTestId("full-victim-sprite")).toBeVisible();
  await expect(page.getByTestId("full-damage-number")).toBeVisible();
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-full-counter-buffer.png",
  });
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.phase === "fullCounterWindup");

  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.phase === "fullCounterImpact");
  const counterReaction = await debugState(page);
  expect(counterReaction.lastCombat?.counterDamage).toBeLessThanOrEqual(10);
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-reaction", "guard");
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-frame", "3");
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-lift", "0");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-full-counter-guard.png" });

  // The final nonfatal reaction uses the same hold instead of immediately
  // dropping the full-screen layer back to the map.
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.phase === "fullCounterHold");
  await expect(fullLayer).toHaveAttribute("data-full-combat-phase", "fullCounterHold");
  await expect(page.getByTestId("full-actor-sprite")).toBeHidden();
  await expect(page.getByTestId("full-victim-sprite")).toBeVisible();
  await expect(page.getByTestId("full-damage-number")).toBeVisible();
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-full-final-hold.png",
  });

  await confirmPromotion(page);
  await waitForPhase(page, "round2Story");
  const fullResolved = await debugState(page);
  expect(fullResolved.lastCombat).toEqual(mapResolved.lastCombat);
  expect(fullResolved.rngState).toBe(mapResolved.rngState);
  expect(fullResolved.units).toEqual(mapResolved.units);
  // One mark per choreography beat, in native order, for both exchanges.
  expect(fullResolved.combatPresentationTrace.map(({ phase }) => phase)).toEqual([
    "fullOpen",
    "fullWindup",
    "fullCharge",
    "fullImpact",
    "fullHold",
    "fullCounterWindup",
    "fullCounterCharge",
    "fullCounterImpact",
    "fullCounterHold",
  ]);
  const beat = (phase: string) =>
    fullResolved.combatPresentationTrace.find((entry) => entry.phase === phase)?.fullScene;
  // The camera pans away from the attacker's edge during the charge and the
  // counter pans it back; the status panels freeze their pre-strike life.
  expect(beat("fullWindup")?.camera).toBe(0);
  expect(beat("fullImpact")?.camera).toBe(144);
  expect(beat("fullHold")?.camera).toBe(208);
  expect((beat("fullCounterWindup")?.t ?? 0) - (beat("fullHold")?.t ?? 0)).toBe(667);
  expect(beat("fullCounterHold")?.sprites.find(({ set }) => set === "plus50")).toBeUndefined();
  expect(beat("fullCounterHold")?.sprites.find(({ set }) => set === "direct"))
    .toMatchObject({ frame: 3, reaction: "guard", lift: 0 });
  // The counter's measured 64 px recoil completes exactly at its hold mark.
  expect(beat("fullCounterHold")?.camera).toBe(0);
  expect(beat("fullImpact")?.damage?.amount).toBe(fullResolved.lastCombat?.damage);
  expect(beat("fullCounterImpact")?.damage?.amount).toBe(fullResolved.lastCombat?.counterDamage);
  // A71F/A74F put the number 20 px left of the struck soldier's channel (x=290
  // on the right, 210 on the left) at y=120, and B4F1 moves it after every
  // draw: by the hold mark the eight post-hit draws have carried it to the
  // ninth position. Palette 11 inks it until the strike ends.
  expect(beat("fullImpact")?.damage).toMatchObject({ x: 270, y: 120, draw: 1, inkColorIndex: 11 });
  expect(beat("fullHold")?.damage).toMatchObject({ x: 302, y: 126, draw: 9, inkColorIndex: 11 });
  expect(beat("fullCounterImpact")?.damage).toMatchObject({ x: 190, y: 120, draw: 1, inkColorIndex: 11 });
  // The victim only appears shortly before contact, and the attacker uses the
  // class+50 bundle while the victim uses the direct one.
  expect(beat("fullWindup")?.sprites.map(({ set }) => set)).toEqual(["plus50"]);
  expect(beat("fullImpact")?.sprites.map(({ set }) => set).sort()).toEqual(["direct", "plus50"]);
  expect(beat("fullImpact")?.sprites.find(({ set }) => set === "plus50")?.side).toBe("left");
  expect(beat("fullCounterImpact")?.sprites.find(({ set }) => set === "plus50")?.side).toBe("right");
  expect(fullResolved.audioCueLog.some(({ record, reason }) =>
    record === 2 && reason === "full-primary-hurt")).toBe(true);
  expect(fullResolved.audioCueLog.some(({ record, reason }) =>
    record === 0 && reason === "full-counter-guard")).toBe(true);
  expect(fullResolved.audioCueLog.filter(({ record, reason }) =>
    record === 14 && reason.startsWith("full-"))).toHaveLength(2);

  await enterPlayableBattle({ nativeSpeed: true });
  await page.evaluate(() => window.__ANGEL2__?.forceCavalryCounterSetup());
  await setBattlePresentation(page, "full");
  await clickCanvas(page, 220, 177);
  await attackOnlyAdjacentEnemy(page);
  // The cavalry counter throws its lance as a separate travelling channel:
  // the rider launches it, then leaves while the lance crosses the window.
  const lanceX = () => page.evaluate(() =>
    window.__ANGEL2__?.getState().combatPresentation?.fullScene?.lance?.x ?? Number.NaN);
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.fullScene?.lance !== undefined);
  await expect(fullLayer).toHaveAttribute("data-full-right-record", "Y_00/72");
  await expect(page.getByTestId("full-actor-sprite")).toHaveAttribute("data-set", "plus50");
  const lanceLaunchX = await lanceX();
  expect(lanceLaunchX).toBeGreaterThan(250);
  // A right-side thrower sends the lance leftwards across the scene.
  await page.waitForFunction((launch) => {
    const lance = window.__ANGEL2__?.getState().combatPresentation?.fullScene?.lance;
    return lance !== undefined && lance.x < launch - 120;
  }, lanceLaunchX);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-full-cavalry-counter.png" });

  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.phase === "fullCounterImpact");
  const cavalryHit = (await debugState(page)).combatPresentation?.fullScene;
  // Contact hands the surviving G1 channel back to the up-canted frame 6, which
  // deflects out of the window along the native (-30,-16) post-hit script
  // instead of leaving the lance planted at the contact point.
  expect(cavalryHit?.lance).toMatchObject({ side: "right", frame: 6 });
  expect(cavalryHit?.lance?.x).toBeGreaterThanOrEqual(-38);
  expect(cavalryHit?.lance?.x).toBeLessThanOrEqual(232);
  expect((232 - (cavalryHit?.lance?.x ?? Number.NaN)) % 30).toBe(0);
  expect(cavalryHit?.sprites.find(({ set }) => set === "direct"))
    .toMatchObject({ side: "left", x: 255 });
  expect(cavalryHit?.damage?.amount).toBeGreaterThan(0);
  const cavalryVictimX = cavalryHit?.sprites.find(({ set }) => set === "direct")?.x;
  // The 36 px apex occupies a single 50 ms post-hit substep, which the default
  // attribute-assertion backoff regularly steps over; rAF polling samples every
  // rendered frame and catches it.
  await page.waitForFunction(() =>
    document.querySelector('[data-testid="full-victim-sprite"]')
      ?.getAttribute("data-lift") === "36");
  const cavalryApex = (await debugState(page)).combatPresentation?.fullScene;
  expect(cavalryApex?.sprites.find(({ set }) => set === "direct")?.x).toBe(cavalryVictimX);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-full-cavalry-recoil-apex.png" });
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.fullScene?.lance === undefined);

  await enterPlayableBattle({ nativeSpeed: true });
  await page.evaluate(() => window.__ANGEL2__?.forceVictorySetup());
  await setBattlePresentation(page, "full");
  await clickCanvas(page, 220, 177);
  const frames = await recordCanvasFrames(page, [
    ...MAP_COMBAT_FRAME_KEYS,
    "unitLifeLabelCount",
    "combatShadowUnitCount",
  ], () => ({
    fullLayerHidden: document.querySelector<HTMLElement>("[data-testid='combat-presentation']")
      ?.hidden,
  }));
  await page.getByTestId("unit-command-attack").click();
  const canvas = page.getByTestId("battle-canvas");
  await page.waitForFunction(() => {
    const presentation = window.__ANGEL2__?.getState().combatPresentation;
    return presentation?.phase === "fullOpen" && presentation.fullScene?.showScene === false;
  });
  await expect(canvas).toHaveAttribute("data-unit-life-label-count", "7");
  await expect(canvas).toHaveAttribute("data-combat-shadow-unit-count", "1");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-full-fatal-map-snapshot.png",
  });
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.phase === "fullImpact");
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-reaction", "hurt");
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-frame", "1");
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-lift", "12");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-full-fatal-hurt.png" });
  await page.waitForFunction(() =>
    window.__ANGEL2__?.getState().combatPresentation?.phase === "fullDefenderDeath");
  await expect(fullLayer).toHaveAttribute("data-full-combat-phase", "fullDefenderDeath");
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-reaction", "death");
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-frame", "2");
  await expect(page.getByTestId("full-victim-sprite")).toHaveAttribute("data-lift", "0");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-full-native-death.png" });
  await frames.captureVisualAudit(page.getByTestId("game-screen"), {
    mapCombatPhase: "defenderDeath",
    mapCombatFrame: "3",
  }, { path: "artifacts/playwright/stage0-full-map-death-before-erase.png" });
  await frames.captureVisualAudit(page.getByTestId("game-screen"), {
    mapCombatPhase: "defenderDeath",
    mapCombatFrame: "6",
  }, { path: "artifacts/playwright/stage0-full-map-death-after-erase.png" });
  // The kill hands straight to the promotion pause, which holds until the player answers.
  await page.waitForFunction(() => {
    const current = window.__ANGEL2__?.getState() as DebugState | undefined;
    return current !== undefined
      && current.combatPresentation === undefined
      && current.promotionUnitIds.length > 0;
  });
  const drawn = await frames.stop();
  expect(drawnFrame(drawn, { mapCombatPhase: "defenderDeath", mapCombatFrame: "3" })).toMatchObject({
    unitLifeLabelCount: "7",
    combatShadowUnitCount: "1",
    state: { fullLayerHidden: true },
  });
  const afterErase = drawnFrames(drawn, { mapCombatPhase: "defenderDeath" })
    .filter(({ mapCombatFrame }) => Number(mapCombatFrame) >= 6);
  expect(afterErase.length).toBeGreaterThan(0);
  for (const frame of afterErase) expect(frame.unitLifeLabelCount).toBe("6");
  await confirmPromotion(page);
  await waitForPhase(page, "victoryStory");
  const deathResolved = await debugState(page);
  // A fatal strike ends the presentation: no counter beats follow, and the
  // native full-screen death sound E/11 fires once.
  expect(deathResolved.combatPresentationTrace.map(({ phase }) => phase)).toEqual([
    "fullOpen",
    "fullWindup",
    "fullCharge",
    "fullImpact",
    "fullDefenderDeath",
    ...Array.from({ length: 15 }, () => "defenderDeath" as const),
  ]);
  expect(deathResolved.audioCueLog.filter(({ record }) => record === 11)).toHaveLength(1);
  // A237 resets the ink to palette 15 before B683 runs the death stream, whose
  // substeps keep drawing and moving the number.
  const deathBeat = (phase: string) =>
    deathResolved.combatPresentationTrace.find((entry) => entry.phase === phase)?.fullScene;
  expect(deathBeat("fullImpact")?.damage).toMatchObject({ draw: 1, inkColorIndex: 11 });
  expect(deathBeat("fullDefenderDeath")?.damage?.inkColorIndex).toBe(15);
  expect(deathBeat("fullDefenderDeath")?.damage?.draw).toBeGreaterThan(1);
  expect(deathResolved.audioCueLog.some(({ record, reason }) => record === 2 && reason === "full-primary-hurt")).toBe(true);
  expect(deathResolved.audioCueLog.some(({ record, reason }) => record === 11 && reason === "full-primary-death")).toBe(true);
});

test("S00-L: native KY checkpoints preserve dual windows, appended text and the blank victory pause", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  const layer = page.getByTestId("dialogue-layer");
  await expect(layer).toHaveAttribute("data-source-record", "0");
  await expect(layer).toHaveAttribute("data-source-wait", "1");

  // Primary input first fast-forwards the current typewriter, then advances on
  // the following press, matching the native input-clear behavior after KY.
  await page.getByTestId("dialogue-layer").click();
  expect((await debugState(page)).dialogueIndex).toBe(0);
  await expect(page.locator("#dialogue-text")).toContainText("寬廣走廊");
  await page.getByTestId("dialogue-layer").click();
  expect((await debugState(page)).dialogueIndex).toBe(1);

  // Reach SAY0/KY5, where the prior upper window remains open while the
  // wounded soldier starts speaking in the lower window.
  for (let checkpoint = 1; checkpoint < 4; checkpoint += 1) {
    await page.getByTestId("dialogue-layer").click();
    await page.getByTestId("dialogue-layer").click();
  }
  expect((await debugState(page)).dialogueIndex).toBe(4);
  await expect(layer).toHaveAttribute("data-source-wait", "5");
  await expect(page.getByTestId("dialogue-window-upper")).toBeVisible();
  await expect(page.getByTestId("dialogue-window-lower")).toBeVisible();
  await expect(page.getByTestId("dialogue-window-upper")).toContainText("怎麼會傷成這樣");
  await expect(page.getByTestId("dialogue-window-lower")).toContainText("不好了");
  await expect(page.getByTestId("dialogue-portrait-composite")).toHaveAttribute("data-portrait-record", "47");
  await expectNativeDialogueGeometry(page, "upper");
  await expectNativeDialogueGeometry(page, "lower");

  await page.getByTestId("dialogue-layer").click();
  await page.getByTestId("dialogue-layer").click();
  expect((await debugState(page)).dialogueIndex).toBe(5);
  await expect(layer).toHaveAttribute("data-source-wait", "6");
  await expect(layer).toHaveAttribute("data-reveal-start", /^[1-9][0-9]*$/);
  const appendedDialogue = page.locator("#dialogue-text");
  await expect(appendedDialogue).toContainText("不好了");
  if (!(await appendedDialogue.textContent())?.includes("騎士團的軍隊")) {
    await page.getByTestId("dialogue-layer").click();
  }
  await expect(appendedDialogue).toContainText("騎士團的軍隊");
  await page.waitForTimeout(130);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-native-dual-dialogue.png" });

  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.evaluate(() => window.__ANGEL2__?.forceVictorySetup());
  await clickCanvas(page, 220, 177);
  await page.getByTestId("unit-command-attack").click();
  await confirmPromotion(page);
  await waitForPhase(page, "victoryStory");

  const advanceOneCheckpoint = async () => {
    const before = (await debugState(page)).dialogueIndex;
    await page.getByTestId("dialogue-layer").click();
    if ((await debugState(page)).dialogueIndex === before) {
      await page.getByTestId("dialogue-layer").click();
    }
    expect((await debugState(page)).dialogueIndex).toBe(before + 1);
  };
  for (let checkpoint = 0; checkpoint < 2; checkpoint += 1) await advanceOneCheckpoint();
  expect((await debugState(page)).dialogueIndex).toBe(2);
  await expect(layer).toHaveAttribute("data-source-record", "3");
  await expect(layer).toHaveAttribute("data-source-wait", "3");
  await expect(layer).toHaveAttribute("data-active-slot", "none");
  await expect(page.getByTestId("dialogue-window-upper")).toBeHidden();
  await expect(page.getByTestId("dialogue-window-lower")).toBeHidden();
  await page.getByTestId("dialogue-layer").click();
  expect((await debugState(page)).dialogueIndex).toBe(3);
});

test("S00-M: native system records restore battle state and combat cues follow presentation events", async ({ page }) => {
  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => window.__ANGEL2__?.clearSaves());
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");

  const initial = await debugState(page);
  expect(initial.audioCueLog.some(({ record, reason }) => record === 14 && reason === "stage-event-scripted-movement")).toBe(true);

  await openSystemMenu(page);
  expect((await debugState(page)).systemCommands).toEqual([
    { id: "settings", label: "遊戲功能" },
    { id: "objectives", label: "勝利條件" },
    { id: "load", label: "讀取記錄" },
    { id: "save", label: "儲存記錄" },
    { id: "quit", label: "離開遊戲" },
  ]);
  await page.getByTestId("system-command-quit").click();
  await expect(page.getByTestId("quit-confirm")).toBeVisible();
  await expectNativeMenuChrome(page.getByTestId("quit-confirm-menu"), 76);
  await page.locator("[data-action=quit-confirm]").click();
  await expect(page.getByTestId("quit-feedback-text")).toHaveText("唉啊！．．．要休息了嗎？\n請再考慮一下吧！");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-native-quit-confirm.png" });
  await page.locator("[data-action=quit-cancel]").click();
  expect((await debugState(page))).toMatchObject({ phase: "player", quitConfirmOpen: false });

  await openSystemMenu(page);
  await page.getByTestId("system-command-save").click();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await expect(page.getByTestId("record-slot-1")).toContainText("此處沒有記錄");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-native-save-selector.png" });
  await page.getByTestId("record-slot-1").click();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("angel2.save.1") ?? "null"));
  expect(saved).toMatchObject({
    format: "ANGEL2-web-save",
    version: SAVE_VERSION,
    contentVersion: SAVE_CONTENT_VERSION,
    kind: "battle",
    stageId: "stage-00",
    stageLabel: "瓦爾克麗宮",
    rngState: initial.rngState,
    stageEntrySnapshot: {
      stageId: "stage-00",
      rngState: initial.rngState,
    },
    battle: {
      phase: "player",
      round: initial.round,
      focusId: initial.units.find((unit) => unit.id === "1:0")?.id,
      cursor: initial.cursor,
      cameraOrigin: initial.cameraOrigin,
    },
  });
  expect(saved.battle.units).toEqual(initial.units);

  // Change both simulation and view state, then reload the exact checkpoint.
  await clickCanvas(page, 220, 177);
  await page.getByTestId("unit-command-move").click();
  await clickCanvas(page, 180, 177);
  await page.getByTestId("unit-command-end").click();
  let changed = await debugState(page);
  expect(changed.units.find((unit) => unit.id === "1:0")).toMatchObject({ x: 28, y: 26, acted: true });

  await openSystemMenu(page);
  await page.getByTestId("system-command-load").click();
  await expect(page.getByTestId("record-menu")).toBeVisible();
  await page.getByTestId("record-slot-1").click();
  await expect.poll(async () => (await debugState(page)).statusMessage)
    .toBe("已讀取記錄 1。");
  const restored = await debugState(page);
  expect(restored.phase).toBe("player");
  expect(restored.round).toBe(initial.round);
  expect(restored.units).toEqual(initial.units);
  expect(restored.cursor).toEqual(initial.cursor);
  expect(restored.cameraOrigin).toEqual(initial.cameraOrigin);
  expect(restored.rngState).toBe(initial.rngState);

  // This assertion audits the native map-hit cue sequence, so select that
  // presentation explicitly instead of depending on the product default.
  await setBattlePresentation(page, "map");
  await page.evaluate(() => window.__ANGEL2__?.forceMultipleTargets());
  await page.keyboard.press(" ");
  await enterAttackTargeting(page);
  const targeting = await debugState(page);
  const target = targeting.targets[0];
  await clickCanvas(
    page,
    40 + (target.x - targeting.cameraOrigin.x) * 40 + 20,
    23 + (target.y - targeting.cameraOrigin.y) * 44 + 22,
  );
  await page.waitForFunction(() => !window.__ANGEL2__?.getState().combatPresentation);
  const afterCombat = await debugState(page);
  const mapHitCues = afterCombat.audioCueLog.filter(({ record, reason }) => record === 38 && reason.startsWith("map-"));
  expect(mapHitCues.map(({ reason }) => reason)).toEqual([
    "map-primary-hit-first",
    "map-primary-hit-second",
    "map-counter-hit-first",
    "map-counter-hit-second",
  ]);
});

test("S00-N: defeat and victory use native feedback text, portrait and two-step input", async ({ page }) => {
  const enterPlayerPhase = async () => {
    await page.goto("/?test=1&skipStartup=1");
    await skipStoryDialogue(page);
    await waitForPhase(page, "openingStory");
    await skipStoryDialogue(page);
    await waitForPhase(page, "player");
  };

  await enterPlayerPhase();
  await page.evaluate(() => window.__ANGEL2__?.forceDefeat());
  await page.getByTestId("retry-button").click();
  expect((await debugState(page)).phase).toBe("defeat");
  await expect(page.getByTestId("feedback-text")).toHaveText("啊！．．．竟然失敗了？\n我太低辜敵人的實力，再給我一次機會吧！");
  await expect(page.getByTestId("feedback-portrait")).toHaveAttribute("data-portrait-record", "46");
  expect(await page.getByTestId("native-feedback")
    .getByTestId("feedback-portrait-name").textContent()).toBe("妮  雅");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-native-defeat-feedback.png" });

  await enterPlayerPhase();
  await page.evaluate(() => window.__ANGEL2__?.forceVictorySetup());
  await clickCanvas(page, 220, 177);
  await page.getByTestId("unit-command-attack").click();
  await confirmPromotion(page);
  await waitForPhase(page, "victoryStory");
  await skipStoryDialogue(page);
  await page.getByTestId("victory-continue").click();
  expect((await debugState(page)).phase).toBe("victoryFeedback");
  await expect(page.getByTestId("feedback-text")).toHaveText("哦！．．\n這次的戰役結束了，是否要記錄下來．");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-native-victory-feedback.png" });
  await page.getByTestId("victory-continue").click();
  expect((await debugState(page)).phase).toBe("savePrompt");
  await expect(page.getByRole("menu", { name: "是否儲存" })).toBeVisible();
  await expectNativeMenuChrome(page.getByTestId("save-confirm-menu"), 76);
  await expect(page.getByTestId("save-yes")).toHaveText("確 定");
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-native-save-confirm.png" });
});

/**
 * 原版存档头把关卡编号写在 `1Ah`（DS:`2E77`，模块 29 的当前关卡）、把回合号写在 `1Ch`
 * （DS:`2F83`；即时胜利 999 在构造文件元数据时序列化成 1000），两者永远描述同一关：
 * 刚打完的那一关。复刻版的完成档以「下一关入口」为身份，所以记录面板必须反查来源关卡，
 * 否则会列出「还没开打的下一关名字 · 完」这种自相矛盾的行。
 */
test("S00-T: a post-victory record lists the stage it cleared next to 完", async ({ page }) => {
  await page.goto("/?debugScenario=stage-00-near-victory&difficulty=0&test=1");
  await waitForPhase(page, "player");
  await page.evaluate(() => window.__ANGEL2__?.clearSaves());

  await clickCanvas(page, 220, 177);
  await page.getByTestId("unit-command-attack").click();
  await confirmPromotion(page);
  await waitForPhase(page, "victoryStory");
  await skipStoryDialogue(page);
  await page.getByTestId("victory-continue").click();
  await page.getByTestId("victory-continue").click();
  await waitForPhase(page, "savePrompt");
  await page.getByTestId("save-yes").click();
  await page.getByTestId("save-slot-1").click();
  await waitForPhase(page, "prebattleStory");

  // 存档字段本身不变：完成档仍以下一关入口为身份，这条修正只发生在显示层。
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("angel2.save.1") ?? "null") as {
    kind: string;
    stageId: string;
    stageLabel: string;
  });
  expect(saved).toMatchObject({ kind: "completed", stageId: "stage-01", stageLabel: "騎士城堡前" });

  // 回到有系统选单的玩家阶段读同一槽：关卡名必须是刚打完的第 0 关，才和「完」相符。
  await page.goto("/?debugScenario=stage-01-player&difficulty=0&test=1");
  await waitForPhase(page, "player");
  await openSystemMenu(page);
  await page.getByTestId("system-command-load").click();
  const record = page.getByTestId("record-slot-1");
  await expect(record.locator(".record-cell-name")).toHaveText("瓦爾克麗宮");
  await expect(record.locator(".record-cell-round")).toHaveText("完");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-completed-record-row.png",
  });
});

test("S00-S: the 99-round cap warns on the final rounds and loses the stage at the boundary", async ({ page }) => {
  // REMAKE-110. 夹具停在第 99 回合，场上只剩一名够不到妮雅的敌人，所以结束本回合
  // 一定由逾时判负接管，而不是关卡目标先分出胜负。
  await page.goto("/?debugScenario=stage-00-round-limit&difficulty=0&test=1");
  await expect(page.getByTestId("battle-canvas")).toBeVisible();
  await expect(page.locator("#bottom-round-text")).toHaveText("第 99 回合");
  await expect(page.locator("#bottom-round"))
    .toHaveAttribute("data-round-limit-warning", "true");

  // REMAKE-110 的倒数由每回合开始的信息栏承担（`controller.roundLimitNotice`）；本夹具
  // 直接把场面摆在第 99 回合，信息栏写的是夹具自己的说明，所以倒数在这里不出现。
  // 勝利條件面板改为逐字复现 `DS:1273` 指定的原版记录后不再含复刻自撰内容，
  // 因此这里验证的是面板仍画出该关原文。
  await page.keyboard.press("o");
  await expect(page.getByTestId("objective-panel-text"))
    .toHaveText("勝利條件：\n  清除瓦爾克麗宮內的敵人．\n\n失敗條件：\n　「妮雅 」戰敗．");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-round-limit-final-round.png",
  });
  await page.locator("[data-action=close-objectives]").click();

  // 妮雅休息即交出本回合；敌方阶段结束后的回合边界就是上限。
  await page.keyboard.press("Space");
  await page.getByTestId("unit-command-rest").click();
  await waitForPhase(page, "defeat");
  await expect(page.locator("#status-strip")).toHaveText("未能在 99 回合內達成目標");
  // 玩家没有打第 100 个回合，回合框必须停在最后一个真的打过的回合。
  await expect(page.locator("#bottom-round-text")).toHaveText("第 99 回合");
  // 逾时走的是普通失败流程，反馈文字与肖像仍是原版那一套。
  await expect(page.getByTestId("feedback-text"))
    .toHaveText("啊！．．．竟然失敗了？\n我太低辜敵人的實力，再給我一次機會吧！");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-round-limit-defeat.png",
  });
});

test("S00-R: Ximi independently enters the shared promotion tree and commits a semantic class", async ({ page }) => {
  await page.goto("/");
  expect(new URL(page.url()).search).toBe("");
  expect(await page.evaluate(() => "__ANGEL2__" in window)).toBe(false);
  await skipOpeningToTitle(page);
  await expect(page.getByTestId("title-menu")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("difficulty-menu")).toBeVisible();
  await page.keyboard.press("Enter");
  await skipStoryDialogue(page);
  await expect(page.getByTestId("dialogue-layer")).toBeHidden();
  await expect(page.getByTestId("dialogue-layer")).toBeVisible({ timeout: 10_000 });
  await skipStoryDialogue(page);
  await expect(page.getByTestId("game-screen")).toHaveAttribute("data-phase", "player");

  await page.keyboard.press("Escape");
  await page.getByTestId("system-command-settings").click();
  await page.getByTestId("presentation-button").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("system-menu")).toBeHidden();

  await clickCanvas(page, 180, 309);
  await expect(page.getByTestId("unit-detail")).toHaveAttribute("aria-label", "我方・玩家・可行動，士兵希蜜");
  await page.getByTestId("unit-command-move").click();
  await clickCanvas(page, 100, 309);
  await expect(page.getByTestId("action-menu")).toHaveAttribute("data-kind", "postMove");
  await page.getByTestId("unit-command-attack").click();
  const promotionDialogue = page.getByTestId("dialogue-layer");
  await expect(promotionDialogue).toBeVisible();
  await expect(promotionDialogue).toHaveAttribute("data-source-record", "promotion");
  await expect(promotionDialogue).toHaveAttribute("data-source-wait", "1");
  await expect(page.getByTestId("promotion-layer")).toBeHidden();
  await page.getByTestId("dialogue-layer").click();
  await expect(page.locator("#dialogue-text")).toHaveText(
    "我的經驗值已達到轉職的目標，\n請主將授我新的職業．",
  );
  await expect(page.getByTestId("dialogue-portrait-composite")).toHaveAttribute(
    "data-portrait-record",
    "45",
  );
  await expectNativeDialogueGeometry(page, "lower");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-ximi-promotion-request.png",
  });
  await page.getByTestId("dialogue-layer").click();
  await expect(promotionDialogue).toHaveAttribute("data-source-wait", "2");
  await page.getByTestId("dialogue-layer").click();
  await expect(page.locator("#dialogue-text")).toHaveText(
    "現在我在水神「愛西斯」的面前，\n授予妳新的職業．",
  );
  await expect(page.getByTestId("dialogue-window-lower")).toContainText("請主將授我新的職業");
  await expect(page.getByTestId("dialogue-portrait-composite")).toHaveAttribute(
    "data-portrait-record",
    "46",
  );
  await expectNativeDialogueGeometry(page, "upper");
  await expectNativeDialogueGeometry(page, "lower");
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-ximi-promotion-grant.png",
  });
  await page.getByTestId("dialogue-layer").click();
  await expect(page.getByTestId("promotion-layer")).toBeVisible();
  await expect(page.getByRole("menu", { name: /希蜜・士兵轉職/u })).toBeVisible();
  await expect(page.getByTestId("promotion-layer").locator(".promotion-option")).toHaveCount(4);
  const sisterDetails = page.getByTestId("promotion-details-sister");
  await page.getByTestId("promotion-target-sister").hover();
  await expect(sisterDetails).toBeVisible();
  const currentPromotionText = await sisterDetails.innerText();
  const lifeMatch = currentPromotionText.match(/生命 (\d+)\//);
  expect(lifeMatch).not.toBeNull();
  const ximiLifeAtPromotion = lifeMatch![1];
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-ximi-promotion-choice.png" });
  await confirmPromotion(page, "sister");

  // The mandatory promotion overlay recenters its queued unit before it opens.
  await page.getByTestId("battle-canvas").hover({ position: { x: 220, y: 177 } });
  await expect(page.getByTestId("unit-detail")).toHaveAttribute("aria-label", "我方・玩家・已行動，修女希蜜");
  await expect(page.getByTestId("unit-level-stat")).toHaveText(/等級\s*1/);
  await expect(page.getByTestId("hp-bar")).toHaveAttribute("aria-label", new RegExp(`生命 ${ximiLifeAtPromotion}／`));
  await expect(page.getByTestId("exp-bar")).toHaveAttribute("aria-label", /^經驗 0／/);
  await captureVisualAudit(page.getByTestId("game-screen"), { path: "artifacts/playwright/stage0-ximi-promoted-map.png" });
});

test("S00-P: stage zero uses native entry-to-loop music pairs and preserves them across volume changes", async ({ page }) => {
  const app = page.locator("#app");
  const battleRequests = new Set<string>();
  page.on("request", (request) => {
    const match = request.url().match(/\/assets\/original\/music\/(?:MUSIC|MAGIC|generated)\/([^?]+\.ogg)/);
    if (match) battleRequests.add(match[1]);
  });

  await page.goto("/?test=1&skipStartup=1");
  const decodedLoopBoundaryDbfs = await page.evaluate(async () => {
    const decoder = new OfflineAudioContext(2, 1, 48_000);
    const inspect = async (url: string) => {
      const response = await fetch(url);
      const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
      const deltas = Array.from({ length: buffer.numberOfChannels }, (_, channel) => {
        const samples = buffer.getChannelData(channel);
        return samples[0] - samples[samples.length - 1];
      });
      const rms = Math.sqrt(deltas.reduce((sum, delta) => sum + delta * delta, 0) / deltas.length);
      return 20 * Math.log10(rms);
    };
    return Promise.all([
      inspect("/assets/original/music/generated/stage0-player-seamless.ogg"),
      inspect("/assets/original/music/generated/stage0-enemy-seamless.ogg"),
    ]);
  });
  for (const boundaryDbfs of decodedLoopBoundaryDbfs) expect(boundaryDbfs).toBeLessThan(-28);
  await expect(app).toHaveAttribute("data-music-track", "MAGIC/73");
  await expect(app).toHaveAttribute("data-music-playing", "false");
  await expect(app).toHaveAttribute("data-music-engine", "web-audio");
  await expect(app).toHaveAttribute("data-music-volume-level", "4");
  await expect(app).toHaveAttribute("data-music-volume", "0.32");

  // A neutral click supplies the browser user gesture without advancing SAY/0000.
  // It lands on the round box left of the host-menu gem at (618,327), which would pause the game.
  await page.getByTestId("game-screen").click({ position: { x: 600, y: 340 } });
  await expect(app).toHaveAttribute("data-music-playing", "true");
  await expect(app).toHaveAttribute("data-music-loop", "true");
  await expect(app).toHaveAttribute("data-music-seamless-loop", "true");
  expect(Number(await app.getAttribute("data-music-boundary-dbfs"))).toBeLessThan(-30);

  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await expect(app).toHaveAttribute("data-music-track", "MUSIC/7");
  await expect(app).toHaveAttribute("data-music-playing", "true");
  await expect(app).toHaveAttribute("data-music-loop", "false");
  await expect(app).toHaveAttribute("data-music-seamless-loop", "true");
  await expect(app).toHaveAttribute("data-music-crossfade-ms", "23.220");
  expect(Number(await app.getAttribute("data-music-boundary-dbfs"))).toBeLessThan(-30);
  expect(battleRequests.has("0007.ogg")).toBe(true);
  expect(battleRequests.has("stage0-player-seamless.ogg")).toBe(true);

  // MUSIC/7 is a 7.85 second non-looping entry. MUSIC/6 is already scheduled
  // on the Web Audio timeline before the entry ends; the ended event only
  // changes debug state and cannot introduce a playback gap or advance play.
  await expect(app).toHaveAttribute("data-music-track", "MUSIC/6", { timeout: 10_000 });
  await expect(app).toHaveAttribute("data-music-playing", "true");
  await expect(app).toHaveAttribute("data-music-loop", "true");
  expect(battleRequests.has("stage0-player-seamless.ogg")).toBe(true);
  expect((await debugState(page)).phase).toBe("openingStory");

  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  const loopPlayRequests = await app.getAttribute("data-music-play-request-count");
  await page.keyboard.press("m");
  await expect(page.getByTestId("music-settings-menu")).toBeVisible();
  await page.getByTestId("music-volume-0").click();
  await expect(app).toHaveAttribute("data-music-volume", "0");
  await expect(app).toHaveAttribute("data-music-playing", "true");
  await expect(app).toHaveAttribute("data-music-track", "MUSIC/6");
  await expect(app).toHaveAttribute("data-music-play-request-count", loopPlayRequests ?? "");
  await page.getByTestId("music-volume-4").click();
  await expect(app).toHaveAttribute("data-music-volume", "0.32");
  await expect(app).toHaveAttribute("data-music-play-request-count", loopPlayRequests ?? "");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("music-settings-menu")).toBeHidden();

  await page.keyboard.press("g");
  await page.getByTestId("group-command-allRest").click();
  await waitForPhase(page, "enemy");
  await expect(app).toHaveAttribute("data-music-track", "MUSIC/5");
  await expect(app).toHaveAttribute("data-music-playing", "true");
  await expect(app).toHaveAttribute("data-music-loop", "false");
  expect(battleRequests.has("0005.ogg")).toBe(true);
  expect(battleRequests.has("stage0-enemy-seamless.ogg")).toBe(true);
});

test("REMAKE-181: 交響 swaps stage zero music for single-file remixes and persists beside the volume", async ({ page }) => {
  const app = page.locator("#app");
  const remixRequests: string[] = [];
  page.on("request", (request) => {
    const match = request.url().match(/\/assets\/original\/music\/remix\/([^?]+\.ogg)/u);
    if (match) remixRequests.push(match[1]);
  });

  await page.goto("/?test=1&skipStartup=1");
  await page.evaluate(() => localStorage.removeItem("angel2.preferences.music.v1"));
  await page.reload();
  await waitForPhase(page, "prebattleStory");
  await expect(app).toHaveAttribute("data-music-style", "original");
  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await expect(app).toHaveAttribute("data-music-source", "original");
  await expect(app).toHaveAttribute("data-music-playing", "true");
  // 原版 players never download a remix.
  expect(remixRequests).toEqual([]);

  const baseline = await debugState(page);
  await page.keyboard.press("m");
  await expect(page.getByTestId("music-settings-menu")).toBeVisible();
  await expect(page.getByTestId("music-style-original")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("music-style-orchestral").click();
  await expect(page.getByTestId("music-style-orchestral")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("music-style-original")).toHaveAttribute("aria-checked", "false");
  await expect(app).toHaveAttribute("data-music-style", "orchestral");
  await expect(app).toHaveAttribute("data-music-source", "remix");
  await expect(app).toHaveAttribute("data-music-track", "MUSIC/7");
  await expect(app).toHaveAttribute("data-music-playing", "true", { timeout: 15_000 });
  await captureVisualAudit(page.getByTestId("game-screen"), {
    path: "artifacts/playwright/stage0-music-style-orchestral.png",
  });
  expect(remixRequests).toContain("MUSIC-07-06.ogg");
  const afterSwitch = await debugState(page);
  expect(afterSwitch.musicStyle).toBe("orchestral");
  expect(afterSwitch.units).toEqual(baseline.units);
  expect(afterSwitch.rngState).toBe(baseline.rngState);

  await page.getByTestId("open-music-box").click();
  const box = page.getByTestId("music-box");
  await expect(box).toBeVisible();
  // Since the full import every track the box lists has a remix, so each carries the tag.
  const boxTracks = await box.locator(".music-box-track").count();
  expect(boxTracks).toBeGreaterThan(30);
  await expect(box.locator(".music-box-remix-tag:visible")).toHaveCount(boxTracks);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("music-settings-menu")).toBeHidden();

  // The remix's intro stands in for MUSIC/7 until the file reaches its loop start.
  await expect(app).toHaveAttribute("data-music-track", "MUSIC/6", { timeout: 15_000 });
  await expect(app).toHaveAttribute("data-music-part", "loop");

  const playRequests = Number(await app.getAttribute("data-music-play-request-count"));
  await page.keyboard.press("g");
  await page.getByTestId("group-command-allRest").click();
  await waitForPhase(page, "enemy");
  await expect(app).toHaveAttribute("data-music-track", "MUSIC/5");
  await expect(app).toHaveAttribute("data-music-source", "remix");
  await expect.poll(async () => Number(await app.getAttribute("data-music-play-request-count")))
    .toBeGreaterThan(playRequests);
  expect(remixRequests).toContain("MUSIC-05-04.ogg");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("angel2.preferences.music.v1") ?? "null"))).toEqual({
    musicVolume: 4,
    musicStyle: "orchestral",
  });

  // A reload keeps the style; the stage gate fetches the story remix up front.
  await page.reload();
  await waitForPhase(page, "prebattleStory");
  expect(remixRequests).toContain("MAGIC-73.ogg");
  await page.getByTestId("game-screen").click({ position: { x: 600, y: 340 } });
  await expect(app).toHaveAttribute("data-music-style", "orchestral");
  await expect(app).toHaveAttribute("data-music-source", "remix");
  await expect(app).toHaveAttribute("data-music-track", "MAGIC/73");
  await expect(app).toHaveAttribute("data-music-playing", "true");

  await skipStoryDialogue(page);
  await waitForPhase(page, "openingStory");
  await skipStoryDialogue(page);
  await waitForPhase(page, "player");
  await page.keyboard.press("m");
  await page.getByTestId("music-style-original").click();
  await expect(app).toHaveAttribute("data-music-source", "original");
  await expect(app).toHaveAttribute("data-music-track", "MUSIC/7");
});
