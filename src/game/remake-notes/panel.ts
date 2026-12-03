import {
  BALANCE_SECTION,
  BUG_FIX_SECTION,
  DISCLAIMER_SECTION,
  FEATURE_SECTION,
  type DisclaimerSection,
  type RemakeNote,
  type RemakeNoteSection,
} from "./notes-content";
import {
  CHANGELOG,
  CHANGELOG_CLOSING,
  CHANGELOG_INTRO,
  CHANGELOG_KIND_LABELS,
  type ChangelogItem,
  type ChangelogRelease,
} from "./changelog-content";
import { appVersion } from "../app-version";
import { createOverlayPanel, type OverlayTab } from "../overlay/panel";
import { escapeHtml, inlineMarkup } from "../overlay/markup";

/**
 * 「複刻說明」覆蓋層：三個規則／表現比較分頁、操作說明、按版本列出的更新記錄，加上一個非官方
 * 同人免責聲明分頁。標題旁的版本號與「目前版本」標記都來自構建時注入的 `package.json` 版本。
 *
 * 資料表型的內容（職業、角色）不在這裡，它們有自己的「圖鑑」入口。覆蓋層本身的行為
 * 與輸入隔離見 `../overlay/panel.ts`。
 */

export type RemakeNotesTab = "fixes" | "features" | "balance" | "controls" | "changelog" | "disclaimer";
type ComparisonTab = Exclude<RemakeNotesTab, "controls" | "changelog" | "disclaimer">;

export const REMAKE_NOTES_TABS: readonly OverlayTab<RemakeNotesTab>[] = [
  { id: "fixes", label: "Bug 修復", title: "原版已知問題與復刻修復對照" },
  { id: "features", label: "功能增強", title: "不改變戰果的資訊、表現與操作體驗優化" },
  { id: "balance", label: "平衡性調整", title: "戰術深度、職業機制與平衡性優化調整" },
  { id: "controls", label: "操作說明", title: "鍵盤、滑鼠與標準遊戲手柄操作指南" },
  { id: "changelog", label: "更新記錄", title: "各版本的玩家可見變化與存檔相容性" },
  { id: "disclaimer", label: "免責聲明", title: "非官方同人復刻之權益、用途與聲明" },
];

const NOTE_SECTIONS: Readonly<Record<ComparisonTab, RemakeNoteSection>> = {
  fixes: BUG_FIX_SECTION,
  features: FEATURE_SECTION,
  balance: BALANCE_SECTION,
};

function renderNote(note: RemakeNote): string {
  const row = (term: string, value: string | undefined): string => value
    ? `<div><dt>${escapeHtml(term)}</dt><dd>${inlineMarkup(value)}</dd></div>`
    : "";
  // 標題只做 HTML 轉義，不走行內標記：標題不接受反引號或 `**`，寫了只會原樣印在畫面上。
  // 沒有決定編號的顯示增強不畫徽章：發行版不附決定記錄，玩家查不到那個編號。
  const badge = note.badge === false
    ? ""
    : `<span class="rn-note-id">${escapeHtml(note.id)}</span>`;
  return `
    <article class="rn-note" data-testid="remake-note-${note.slug ?? note.id}">
      <header>
        ${badge}
        <h4>${escapeHtml(note.title)}</h4>
        <span class="rn-note-tags">${note.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</span>
      </header>
      <dl>
        ${row("原版", note.original)}
        ${row("複刻", note.remake)}
        ${row("影響", note.impact)}
      </dl>
    </article>`;
}

function renderSection({ intro, groups }: RemakeNoteSection): string {
  const total = groups.reduce((count, group) => count + group.notes.length, 0);
  const sections = groups.map((group) => `
    <section class="rn-group" data-testid="remake-group-${group.id}">
      <h3>${escapeHtml(group.title)}<span>${escapeHtml(group.summary)}</span></h3>
      ${group.notes.map(renderNote).join("")}
    </section>`).join("");
  return `
    <p class="rn-intro">${inlineMarkup(intro)}</p>
    <p class="rn-count">共 ${total} 條。</p>
    ${sections}`;
}

function renderDisclaimer({ intro, labels, items, closing }: DisclaimerSection): string {
  return `
    <section class="rn-disclaimer" data-testid="remake-disclaimer">
      <header class="rn-disclaimer-lead">
        <p>${inlineMarkup(intro)}</p>
        <div class="rn-disclaimer-labels" aria-label="作品性質">
          ${labels.map((label) => `<span>${escapeHtml(label)}</span>`).join("")}
        </div>
      </header>
      <div class="rn-disclaimer-grid">
        ${items.map((item) => `
          <article class="rn-disclaimer-item"
            data-testid="remake-disclaimer-${escapeHtml(item.id)}">
            <h3>${escapeHtml(item.title)}</h3>
            <p>${inlineMarkup(item.body)}</p>
          </article>`).join("")}
      </div>
      <p class="rn-disclaimer-closing">${inlineMarkup(closing)}</p>
    </section>`;
}

function renderChangelogItem({ kind, text, details, refs }: ChangelogItem): string {
  const badges = refs?.length
    ? `<span class="rn-release-refs">${refs.map((ref) =>
      `<span class="rn-note-id">${escapeHtml(ref)}</span>`).join("")}</span>`
    : "";
  const list = details?.length
    ? `<ul>${details.map((detail) => `<li>${inlineMarkup(detail)}</li>`).join("")}</ul>`
    : "";
  return `
    <li class="rn-release-item" data-kind="${kind}">
      <span class="rn-release-kind">${escapeHtml(CHANGELOG_KIND_LABELS[kind])}</span>
      <div><p>${inlineMarkup(text)}${badges}</p>${list}</div>
    </li>`;
}

function renderRelease(release: ChangelogRelease, current: string | undefined): string {
  const isCurrent = release.version === current;
  const classes = ["rn-release", release.date ? "" : "is-pending", isCurrent ? "is-current" : ""]
    .filter(Boolean).join(" ");
  return `
    <section class="${classes}" data-testid="remake-changelog-${escapeHtml(release.version)}">
      <header>
        <h3>v${escapeHtml(release.version)}</h3>
        <span class="rn-release-date">${escapeHtml(release.date ?? "即將發布")}</span>
        ${isCurrent ? `<span class="rn-release-current">目前版本</span>` : ""}
      </header>
      <p class="rn-release-saves"><span>存檔</span>${inlineMarkup(release.saves)}</p>
      <ul class="rn-release-items">${release.items.map(renderChangelogItem).join("")}</ul>
    </section>`;
}

function renderChangelog(): string {
  const current = appVersion();
  return `
    <p class="rn-intro">${inlineMarkup(CHANGELOG_INTRO)}</p>
    <div class="rn-changelog" data-testid="remake-changelog">
      ${CHANGELOG.map((release) => renderRelease(release, current)).join("")}
    </div>
    <p class="rn-changelog-closing">${inlineMarkup(CHANGELOG_CLOSING)}</p>`;
}

function renderKeys(keys: readonly string[]): string {
  return `<span class="rn-control-keys">${keys.map((key) =>
    `<kbd>${escapeHtml(key)}</kbd>`).join("")}</span>`;
}

function renderControlRows(rows: ReadonlyArray<{
  keys: readonly string[];
  action: string;
  detail?: string;
}>): string {
  return rows.map(({ keys, action, detail }) => `
    <div class="rn-control-row">
      ${renderKeys(keys)}
      <p><strong>${escapeHtml(action)}</strong>${detail
        ? `<span>${escapeHtml(detail)}</span>`
        : ""}</p>
    </div>`).join("");
}

function renderControls(): string {
  return `
    <section class="rn-controls" data-testid="remake-controls">
      <p class="rn-controls-lead">核心操作鍵位符合現代 PC 遊戲通用習慣，常用功能均支援鍵盤、滑鼠與標準遊戲手柄。</p>
      <div class="rn-controls-grid">
        <article class="rn-control-card is-keyboard">
          <header><span>KEYBOARD</span><h3>鍵盤</h3></header>
          <div class="rn-control-list">
            ${renderControlRows([
              { keys: ["方向鍵", "WASD"], action: "移動游標／選單選擇", detail: "戰場游標、選單與目標共用" },
              { keys: ["Enter", "Space"], action: "確認／主操作", detail: "選擇單位、動作、目標，或推進對話" },
              { keys: ["Esc", "Backspace"], action: "取消／返回", detail: "戰場空白處按 Esc 開啟系統選單" },
              { keys: ["Tab"], action: "下一名待行動角色", detail: "出擊介面切換名單與地圖落點" },
              { keys: ["G"], action: "集體命令", detail: "再按一次關閉" },
              { keys: ["O"], action: "勝利／失敗條件", detail: "再按一次關閉" },
              { keys: ["P", "Pause"], action: "暫停並打開選單", detail: "再按一次繼續；選單內 Esc 逐層返回" },
            ])}
          </div>
        </article>
        <article class="rn-control-card">
          <header><span>MOUSE</span><h3>滑鼠</h3></header>
          <div class="rn-control-list">
            ${renderControlRows([
              { keys: ["左鍵"], action: "選擇／確認" },
              { keys: ["右鍵"], action: "取消／返回", detail: "戰場空白處改為切換下一名待行動角色" },
              { keys: ["滾輪"], action: "切換魔弓穿透彈道", detail: "僅於魔弓彈道預覽時生效" },
              { keys: ["畫面邊緣"], action: "捲動地圖", detail: "游標停留可連續平滑捲動" },
              { keys: ["右下角圖示"], action: "暫停並打開選單", detail: "選單內右鍵逐層返回" },
            ])}
          </div>
        </article>
        <article class="rn-control-card">
          <header><span>GAMEPAD</span><h3>標準手柄</h3></header>
          <p class="rn-control-note">出擊與戰場全面支援標準遊戲手柄；按鍵標註以 Xbox 佈局為例。</p>
          <div class="rn-control-list">
            ${renderControlRows([
              { keys: ["左搖桿", "方向鍵"], action: "移動游標／選單選擇" },
              { keys: ["A"], action: "確認／主操作" },
              { keys: ["B"], action: "取消／返回" },
              { keys: ["Menu", "Start"], action: "系統選單" },
              { keys: ["Y"], action: "集體命令" },
              { keys: ["View", "LB"], action: "勝利／失敗條件" },
              { keys: ["RB"], action: "下一名待行動角色", detail: "出擊介面 LB／RB 切換地圖與名單" },
            ])}
          </div>
        </article>
        <article class="rn-control-card is-legacy">
          <header><span>SHORTCUTS</span><h3>快捷與相容鍵</h3></header>
          <div class="rn-control-list">
            ${renderControlRows([
              { keys: ["Q", "E"], action: "切換魔弓彈道", detail: "彈道預覽時" },
              { keys: ["E", "M"], action: "音效／音樂選單", detail: "戰場空白時" },
              { keys: ["F1–F4"], action: "直接執行四項集體命令" },
              { keys: ["Ctrl", "Insert"], action: "原版相容確認鍵" },
              { keys: ["Alt", "Delete"], action: "原版相容取消鍵" },
            ])}
          </div>
        </article>
        <article class="rn-control-card is-legacy" data-testid="remake-controls-original-debug">
          <header><span>DEBUG</span><h3>原版Debug</h3></header>
          <p class="rn-control-note">先在畫面右下角的選單打開「原版Debug」，再於我方待機、選格或轉職選擇時打開 Caps Lock 使用。</p>
          <div class="rn-control-list">
            ${renderControlRows([
              { keys: ["F1"], action: "游標下單位的 AI 行為" },
              { keys: ["F2"], action: "我／敵 EDIT、兵種、地型", detail: "移出、放上、改職業與行為；改本場的職業與地形數值" },
              { keys: ["F3", "F4"], action: "敵方／我方全體生命", detail: "全滿、全滅或設為 1" },
              { keys: ["F5", "F6"], action: "技術測試", detail: "游標下任一單位施展任何技術；選格中用完回到原來的選格" },
              { keys: ["F10"], action: "我方全員再行動" },
              { keys: ["U", "D"], action: "游標下單位經驗 ±50" },
              { keys: ["－"], action: "游標下單位生命 −10", detail: "只在待機時" },
              { keys: ["S"], action: "台詞預覽" },
              { keys: ["1"], action: "範圍數值", detail: "按住時顯示，選格中也有效" },
              { keys: ["2"], action: "游標格號與難度值" },
              { keys: ["J"], action: "即時勝利", detail: "只在待機時" },
              { keys: ["＊", "Shift＋8"], action: "直達主線結局", detail: "只在待機時" },
              { keys: ["M"], action: "音樂盒", detail: "也可從「音樂開關」面板進入" },
            ])}
          </div>
        </article>
      </div>
    </section>`;
}

const panel = createOverlayPanel<RemakeNotesTab>({
  testid: "remake-notes",
  eyebrow: "復刻說明",
  heading: "《天使帝國 II》Web 重製版",
  version: appVersion(),
  footer: "遊戲在選單打開期間保持暫停；關閉本說明會回到選單，視窗內的按鍵不會誤觸戰場指令。",
  tabs: REMAKE_NOTES_TABS,
  render: (tab) => {
    switch (tab) {
      case "disclaimer": return renderDisclaimer(DISCLAIMER_SECTION);
      case "controls": return renderControls();
      case "changelog": return renderChangelog();
      default: return renderSection(NOTE_SECTIONS[tab]);
    }
  },
});

export const openRemakeNotes = panel.open;
export const closeRemakeNotes = panel.close;
export const isRemakeNotesOpen = panel.isOpen;
export const destroyRemakeNotes = panel.destroy;
