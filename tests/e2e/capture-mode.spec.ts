import { expect, test, type Page } from "@playwright/test";
import { pinNativeLineCoin } from "./native-line-coin";

/**
 * 開發構建的錄製模式（`capture=1`）：視頻倉庫的錄製工具照鏡頭清單開網址，等 `ready`、起跑、
 * 按事件標記對齊兩遍。這裡驗收準備門（程式時鐘停在第一幀）、事件順序、只差表現設定的兩遍
 * 能逐頁對齊，以及乾淨畫面與錯誤參數處理。錄製工具以 1920×1080 視窗、免手勢自動播放開瀏覽器。
 */
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
});

interface CaptureEventRecord {
  readonly t: number;
  readonly type: string;
  readonly preStart?: boolean;
  readonly page?: number;
  readonly [detail: string]: unknown;
}

const STORY_URL = "/?debugScenario=stage-01-prebattle&capture=1&voice=4&autoPage=1&music=original&until=story-end";

const waitForCaptureReady = async (page: Page) => {
  await page.waitForFunction(() => window.__ANGEL2_CAPTURE__ !== undefined, null, { timeout: 30_000 });
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.ready);
  expect(await page.evaluate(() => window.__ANGEL2_CAPTURE__?.status)).toBe("ready");
};

const captureEvents = (page: Page): Promise<CaptureEventRecord[]> =>
  page.evaluate(() => [...(window.__ANGEL2_CAPTURE__?.events ?? [])] as CaptureEventRecord[]);

/** 起跑後等到第 `pageIndex` 頁對白開窗，回傳到那時為止的事件。 */
const runUntilDialoguePage = async (page: Page, pageIndex: number) => {
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
  await page.waitForFunction((index) => (window.__ANGEL2_CAPTURE__?.events ?? [])
    .some((event) => event.type === "dialogue-page" && event.page === index), pageIndex, { timeout: 45_000 });
  return captureEvents(page);
};

test("capture mode holds a debug story on its first frame with a clean screen", async ({ page }) => {
  await page.goto(STORY_URL);
  await waitForCaptureReady(page);
  await expect(page.getByTestId("debug-toolbar")).toHaveCount(0);
  await expect(page.getByTestId("host-menu-trigger")).toBeHidden();
  await expect(page.getByTestId("program-pause-overlay")).toBeHidden();
  expect(await captureEvents(page)).toEqual([]);

  // 1920×1080 版面：畫面鋪滿寬度並上下置中。
  const rect = await page.evaluate(() => window.__ANGEL2_CAPTURE__?.rect());
  expect(rect).toEqual({ x: 0, y: 15, width: 1920, height: 1050 });

  // 程式時鐘停住：一秒內畫面與對白位置都不動。
  const screen = page.locator("#logical-screen");
  const before = await screen.screenshot();
  await page.waitForTimeout(1_000);
  expect((await screen.screenshot()).equals(before)).toBe(true);
  expect(await page.evaluate(() => (window.__ANGEL2_CAPTURE__?.state() as { dialogueIndex?: number }).dialogueIndex))
    .toBe(0);

  const events = await runUntilDialoguePage(page, 1);
  expect(events[0]).toMatchObject({ type: "scene", t: 0, entry: "stage-01-prebattle" });
  expect(events[0]).toMatchObject({ presentation: { voice: 4, autoPage: true, music: "original" } });
  expect(events.filter(({ preStart }) => preStart).map(({ type }) => type))
    .toEqual(expect.arrayContaining(["phase", "dialogue-page", "voice-start"]));
  const types = events.map(({ type }) => type);
  expect(types).toEqual(expect.arrayContaining(["music-start", "voice-end", "dialogue-page"]));
  expect(types.indexOf("voice-end")).toBeLessThan(types.lastIndexOf("dialogue-page"));
  const times = events.map(({ t }) => t);
  expect(times).toEqual([...times].sort((a, b) => a - b));
  // 同一筆事件也派發給頁面。
  expect(await page.evaluate(() => new Promise((resolve) => {
    window.addEventListener("angel2-capture", (event) => {
      resolve((event as CustomEvent<{ type: string }>).detail.type);
    }, { once: true });
  }))).toEqual(expect.any(String));
});

test("two passes differing only in art align their dialogue pages within 50 ms", async ({ browser }) => {
  test.setTimeout(120_000);
  const pageTimes: number[][] = [];
  for (const art of ["original", "hd"] as const) {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();
    await page.goto(`${STORY_URL}&art=${art}`);
    await waitForCaptureReady(page);
    const events = await runUntilDialoguePage(page, 3);
    expect(events[0]).toMatchObject({ type: "scene", presentation: { art } });
    pageTimes.push(events
      .filter((event) => event.type === "dialogue-page" && !event.preStart)
      .map(({ t }) => t)
      .slice(0, 3));
    await context.close();
  }
  const [original, hd] = pageTimes;
  expect(original).toHaveLength(3);
  expect(hd).toHaveLength(3);
  for (const [index, time] of original.entries()) {
    expect(Math.abs(time - hd[index]), `page ${index + 1}: ${time} vs ${hd[index]}`).toBeLessThanOrEqual(50);
  }
});

test("startup=title assembles the title from its first frame and finishes on until", async ({ page }) => {
  await page.goto("/?capture=1&startup=title&art=original&voice=0&music=original&until=title-shown%2B1500");
  await waitForCaptureReady(page);
  await expect(page.getByTestId("startup-activation")).toBeHidden();
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.done);
  const events = await captureEvents(page);
  // 標題曲約在 1725 ms 開始；機器忙時 `done` 的計時器晚到，它可能排在 `done` 前面，所以不比完整清單。
  expect(events.slice(0, 2).map(({ type }) => type)).toEqual(["scene", "title-shown"]);
  expect(events[1]).toMatchObject({ preStart: true, style: "original" });
  const done = events.filter(({ type }) => type === "done");
  expect(done).toHaveLength(1);
  expect(done[0]?.t).toBeGreaterThanOrEqual(1_500);
});

test("URL presentation settings apply to this page only and are never written back", async ({ page, context }) => {
  await page.goto("/?debugScenario=stage-01-player&capture=1&art=hd&music=orchestral&voice=max&autoPage=0");
  await waitForCaptureReady(page);
  expect(await page.evaluate(() => window.__ANGEL2_CAPTURE__?.state())).toMatchObject({
    portraitStyle: "hd",
    musicStyle: "orchestral",
  });
  const hub = await context.newPage();
  await hub.goto("/debug.html");
  expect(await hub.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("angel2.preferences.")))).toEqual([]);
  await expect(hub.getByTestId("debug-portrait-style")).toHaveValue("original");
  await expect(hub.getByTestId("debug-music-style")).toHaveValue("original");
});

test("invalid capture parameters fall back to the debug load error", async ({ page }) => {
  await page.goto("/?debugScenario=stage-01-player&capture=1&art=4k");
  await expect(page.getByRole("heading", { name: "無效錄製參數" })).toBeVisible();
  await expect(page.locator(".debug-load-error")).toContainText("art=4k");
  await expect(page.getByRole("link", { name: "返回場景選擇" })).toHaveAttribute("href", "/debug.html");

  await page.goto("/?debugScenario=stage-01-player&until=story-end");
  await expect(page.locator(".debug-load-error")).toContainText("capture=1");
});

test("debug scenarios without capture=1 keep the toolbar and expose no capture API", async ({ page }) => {
  await page.goto("/?debugScenario=stage-01-player");
  await expect(page.getByTestId("debug-toolbar")).toBeVisible();
  expect(await page.evaluate(() => window.__ANGEL2_CAPTURE__)).toBeUndefined();
  expect(await page.evaluate(() => document.documentElement.dataset.capture)).toBeUndefined();
});

test("in-scene directives open a host panel or select a unit before the ready gate", async ({ page }) => {
  await page.goto("/?debugScenario=stage-01-player&capture=1&art=hd&open=roadmap");
  await waitForCaptureReady(page);
  // 打開宿主選單就是暫停：起跑後畫面仍停在面板上，由錄製工具自己關掉。
  await expect(page.getByTestId("roadmap")).toBeVisible();
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
  const opened = (await captureEvents(page)).filter(({ type }) => type === "menu-open");
  expect(opened.map(({ menu, preStart }) => ({ menu, preStart })))
    .toEqual([{ menu: "host-menu", preStart: true }, { menu: "roadmap", preStart: true }]);
  await expect(page.getByTestId("roadmap")).toBeVisible();

  await page.goto(`/?debugScenario=stage-05-player&capture=1&select=${encodeURIComponent("萊茵")}&panel=detail`);
  await waitForCaptureReady(page);
  const state = await page.evaluate(() => window.__ANGEL2_CAPTURE__?.state() as { selectedId?: string; portraitsEnabled?: boolean });
  expect(state.selectedId).toBeTruthy();
  expect(state.portraitsEnabled).toBe(true);
  await expect(page.getByTestId("unit-detail")).toHaveAttribute("aria-label", /萊茵/u);

  await page.goto("/?debugScenario=stage-01-player&capture=1&focus=nobody");
  await expect(page.getByRole("heading", { name: "無效錄製參數" })).toBeVisible();
  await expect(page.locator(".debug-load-error")).toContainText("妮雅");
});

test("closing a host menu opened by open= brings the sound back", async ({ page }) => {
  // `open=` 交接準備門時在同一個工作裡先恢復再暫停。Chrome 在 resume() 還沒完成時收到
  // suspend() 會讓上下文顯示 running、時鐘卻不再走，實錄的 K05、K15、F9 因此整段無聲。
  await page.addInitScript(() => {
    const contexts: AudioContext[] = [];
    Object.assign(window, { __captureAudioContexts: contexts });
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(...options: ConstructorParameters<typeof AudioContext>) {
        super(...options);
        contexts.push(this);
      }
    };
  });
  /** 每個上下文的狀態與 300 ms 內時鐘有沒有走。 */
  const audioClocks = () => page.evaluate(async () => {
    const contexts = (window as unknown as { __captureAudioContexts: AudioContext[] }).__captureAudioContexts;
    const before = contexts.map(({ currentTime }) => currentTime);
    await new Promise((resolve) => setTimeout(resolve, 300));
    return contexts.map((context, index) => ({
      state: context.state,
      advancing: context.currentTime > (before[index] ?? 0),
    }));
  });
  const frozen = (clocks: Awaited<ReturnType<typeof audioClocks>>) =>
    clocks.filter(({ state, advancing }) => state === "running" && !advancing);

  await page.goto("/?debugScenario=stage-01-player&capture=1&voice=max&open=settings");
  await waitForCaptureReady(page);
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
  // 選單開著：音樂、音效、語音照暫停掛起。
  const paused = await audioClocks();
  expect(frozen(paused)).toEqual([]);
  expect(paused.filter(({ state }) => state === "suspended").length).toBeGreaterThanOrEqual(3);

  await page.keyboard.press("p");
  await expect.poll(async () => (await captureEvents(page)).some(({ type, menu }) =>
    type === "menu-close" && menu === "host-menu")).toBe(true);
  await expect.poll(async () => {
    const resumed = await audioClocks();
    return { frozen: frozen(resumed).length, advancing: resumed.filter(({ advancing }) => advancing).length };
  }).toEqual({ frozen: 0, advancing: paused.length });
});

test("the technique lab plays a URL sequence after start and finishes on sequence-end", async ({ page }) => {
  await page.goto("/technique-lab.html?capture=1&art=original&preset=example&sequence=1F,1H&autoplay=1&until=sequence-end");
  await waitForCaptureReady(page);
  const rect = await page.evaluate(() => window.__ANGEL2_CAPTURE__?.rect());
  expect(rect?.height).toBeCloseTo(1080, 0);
  // 起跑前停在第一幀，時間軸不前進。
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__ANGEL2_TECHNIQUE_LAB__?.getState().playback.timeMs)).toBe(0);
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.done);
  const events = await captureEvents(page);
  expect(events.map(({ type, action }) => action ? `${type}:${String(action)}` : type)).toEqual([
    "scene",
    "technique-start:1F",
    "technique-end:1F",
    "technique-start:1H",
    "technique-end:1H",
    "sequence-end",
    "done",
  ]);

  await page.goto("/technique-lab.html?capture=1&sequence=4F,ZZ");
  await expect(page.getByRole("heading", { name: "無效實驗室參數" })).toBeVisible();
});

test("the combat lab holds its first frame and plays once on start with autoplay=1", async ({ page }) => {
  await page.goto("/combat-lab.html?capture=1&attacker=warrior&defender=archer&autoplay=1&until=combat-end");
  await waitForCaptureReady(page);
  expect(await page.evaluate(() => window.__ANGEL2_COMBAT_LAB__?.getState().t)).toBe(0);
  expect(await page.evaluate(() => window.__ANGEL2_CAPTURE__?.rect())).toEqual({ x: 0, y: 15, width: 1920, height: 1050 });
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.done);
  expect((await captureEvents(page)).map(({ type }) => type)).toEqual(["scene", "combat-start", "combat-end", "done"]);
});

test("the deployment lab fills the viewport and 自動配置 still fills the roster", async ({ page }) => {
  await page.goto("/deployment-lab.html?capture=1&art=hd");
  await waitForCaptureReady(page);
  // 實驗室的外殼限寬 640；錄製時畫面要和遊戲一樣鋪滿 1920 寬（3 倍）並上下置中，不錄進標題與說明框。
  expect(await page.evaluate(() => window.__ANGEL2_CAPTURE__?.rect())).toEqual({ x: 0, y: 15, width: 1920, height: 1050 });
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
  const summary = page.getByTestId("deployment-summary");
  await expect(summary).toContainText("已出場 5／8");
  await page.getByTestId("deployment-auto-fill").click();
  await expect(summary).toContainText("已出場 8／8");
  const screen = page.getByTestId("deployment-screen");
  await expect(screen).toHaveAttribute("data-native-pointer", "sprite");
  await expect(screen.getByTestId("native-pointer")).toBeVisible();
  await expect(screen).toHaveCSS("cursor", "none");
});

for (const lab of ["arena", "class-showdown", "promotion-lab"] as const) {
  test(`the ${lab} battle fills the viewport without its floating toolbar`, async ({ page }) => {
    await page.goto(`/${lab}.html?capture=1`);
    await waitForCaptureReady(page);
    await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
    await page.getByTestId(`${lab}-start`).click();
    await expect(page.getByTestId("battle-canvas")).toBeVisible();
    expect(await page.evaluate(() => window.__ANGEL2_CAPTURE__?.rect())).toEqual({ x: 0, y: 15, width: 1920, height: 1050 });
    // 實驗室照常亮出工具列；它浮在畫面右上角、壓在肖像上，錄製時只是不畫出來。
    const toolbar = page.getByTestId(lab === "arena" ? "arena-battle-toolbar" : `${lab}-toolbar`);
    await expect(toolbar).not.toHaveAttribute("hidden");
    await expect(toolbar).toBeHidden();
  });
}

test("lines=always opens the enemy technique line even when the native coin stays shut", async ({ page }) => {
  test.setTimeout(90_000);
  // 每一次 Math.random 都落在 REMAKE-161 不開窗的四成裡；`lines=always` 換掉的是硬幣的表現隨機源。
  await pinNativeLineCoin(page, "closed");
  await page.goto("/?debugScenario=stage-01-enemy-sister&capture=1&art=hd&lines=always&until=battle-line-end");
  await waitForCaptureReady(page);
  // 夾具的「自動驗收：…」提示和「調試場景：…」一樣不進畫面。
  expect(await page.evaluate(() => (window.__ANGEL2_CAPTURE__?.state() as { statusMessage?: string }).statusMessage))
    .toBe("");
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
  // 全員休息結束我方回合；敵方修女在第一個敵方階段對妮雅施展初級炎暴。
  await page.keyboard.press("F1");
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.done);
  const events = await captureEvents(page);
  expect(events[0]).toMatchObject({ type: "scene", entry: "stage-01-enemy-sister", lines: "always" });
  const line = { kind: "technique", line: "fire-1", speaker: "騎士團修女", unit: "2:43" };
  expect(events.filter(({ type }) => type.startsWith("battle-line")))
    .toEqual([expect.objectContaining({ type: "battle-line", ...line }), expect.objectContaining({ type: "battle-line-end", ...line })]);
  const types = events.map(({ type }) => type);
  expect(types.indexOf("phase")).toBeLessThan(types.indexOf("battle-line"));
  // 窗口一關法術就開始，`done` 可能落在 `technique-start` 之後幾毫秒。
  expect(types.indexOf("done")).toBeGreaterThan(types.indexOf("battle-line-end"));

  // 不加 `lines=always` 時同一枚關著的硬幣讓台詞不出現，法術照常施展。
  await page.goto("/?debugScenario=stage-01-enemy-sister&capture=1&art=hd&until=technique-end");
  await waitForCaptureReady(page);
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.start());
  await page.keyboard.press("F1");
  await page.evaluate(() => window.__ANGEL2_CAPTURE__?.done);
  const shut = await captureEvents(page);
  expect(shut[0]).toMatchObject({ type: "scene", lines: "coin" });
  expect(shut.map(({ type }) => type)).not.toContain("battle-line");
  expect(shut).toContainEqual(expect.objectContaining({ type: "technique-start", action: "fire-1", caster: "2:43" }));
});

test("the ready gate waits for a surface that mounts behind its own route gate", async ({ page }) => {
  // 製作人員表、結局與部署表面都在路由門之後才掛載；準備門不能停在載入頁上就宣告備妥。
  await page.goto("/?debugScenario=stage-38-cleared&capture=1&until=credits-end");
  await waitForCaptureReady(page);
  await expect(page.getByTestId("credits-screen")).toBeVisible();
  await expect(page.getByTestId("resource-loading-progress")).toBeHidden();
  expect(await page.evaluate(() => window.__ANGEL2_CAPTURE__?.rect())).toEqual({ x: 0, y: 15, width: 1920, height: 1050 });
});
