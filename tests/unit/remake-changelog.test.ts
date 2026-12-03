import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANGELOG, CHANGELOG_CLOSING, CHANGELOG_INTRO } from "../../src/game/remake-notes/changelog-content";
import {
  BALANCE_SECTION,
  BUG_FIX_SECTION,
  FEATURE_SECTION,
} from "../../src/game/remake-notes/notes-content";

const readText = (relativePath: string): string =>
  readFileSync(new URL(`../../${relativePath}`, import.meta.url), "utf8");

const packageVersion = String((JSON.parse(readText("package.json")) as { version: unknown }).version);

type Semver = readonly [number, number, number];

function parseVersion(version: string): Semver {
  const match = /^(\d+)\.(\d+)\.(\d+)$/u.exec(version);
  if (!match) throw new Error(`not a release version: ${version}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareVersions(left: string, right: string): number {
  const a = parseVersion(left);
  const b = parseVersion(right);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** `REMAKE-020／111／182` 與 `REMAKE-079～082` 都是面板徽章的寫法：前者逐一列舉，後者是區間。 */
function badgeNumbers(badge: string): number[] {
  const match = /^REMAKE-(\d{3})((?:[／～]\d{3})*)$/u.exec(badge);
  if (!match) throw new Error(`not a decision badge: ${badge}`);
  const numbers = [Number(match[1])];
  for (const [, separator, digits] of match[2].matchAll(/([／～])(\d{3})/gu)) {
    const value = Number(digits);
    if (separator === "～") {
      const start = numbers.at(-1) ?? value;
      for (let number = start + 1; number <= value; number += 1) numbers.push(number);
    } else {
      numbers.push(value);
    }
  }
  return numbers;
}

const visibleBadgeNumbers = new Set(
  [BUG_FIX_SECTION, FEATURE_SECTION, BALANCE_SECTION]
    .flatMap((section) => section.groups)
    .flatMap((group) => group.notes)
    .filter((note) => note.badge !== false)
    .flatMap((note) => badgeNumbers(note.id)),
);

const playerTexts = (): string[] => [
  CHANGELOG_INTRO,
  CHANGELOG_CLOSING,
  ...CHANGELOG.flatMap((release) => [
    release.saves,
    ...release.items.flatMap((item) => [item.text, ...(item.details ?? [])]),
  ]),
];

describe("remake notes changelog", () => {
  it("lists unique releases newest first, with only the top entry left undated", () => {
    expect(CHANGELOG.length).toBeGreaterThan(0);
    for (const [index, release] of CHANGELOG.entries()) {
      expect(release.items.length, release.version).toBeGreaterThan(0);
      expect(release.saves.trim(), release.version).not.toBe("");
      if (release.date === undefined) {
        expect(index, `${release.version} is undated below the top`).toBe(0);
      } else {
        expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
        expect(Number.isNaN(Date.parse(`${release.date}T00:00:00Z`))).toBe(false);
      }
      const next = CHANGELOG[index + 1];
      if (!next) continue;
      expect(compareVersions(release.version, next.version), `${release.version} > ${next.version}`)
        .toBeGreaterThan(0);
      if (release.date && next.date) expect(release.date >= next.date).toBe(true);
    }
  });

  it("matches package.json: a pending entry sits above the shipped version, otherwise the top entry is it", () => {
    const [top] = CHANGELOG;
    const released = CHANGELOG.filter((release) => release.date !== undefined);
    if (top.date === undefined) {
      // `pnpm release:version` 升版後這裡會失敗，提醒補上發布日期。
      expect(compareVersions(top.version, packageVersion),
        `pending ${top.version} must be newer than package.json ${packageVersion}; add its release date`)
        .toBeGreaterThan(0);
      expect(released[0]?.version).toBe(packageVersion);
    } else {
      expect(top.version).toBe(packageVersion);
    }
  });

  it("dates every released entry exactly as the release history does", () => {
    const history = readText("docs/release-history.md");
    for (const release of CHANGELOG) {
      if (release.date === undefined) continue;
      expect(history, `release-history.md lacks ${release.version}`)
        .toContain(`\n## ${release.version} — ${release.date}\n`);
    }
  });

  it("only cites decision badges the panel actually draws", () => {
    for (const release of CHANGELOG) {
      for (const item of release.items) {
        for (const ref of item.refs ?? []) {
          for (const number of badgeNumbers(ref)) {
            expect(visibleBadgeNumbers.has(number), `${release.version} cites ${ref}`).toBe(true);
          }
        }
      }
    }
  });

  it("keeps development records and repository vocabulary out of player-facing text", () => {
    const forbidden: readonly RegExp[] = [
      /REMAKE-\d/u,
      /\b[0-9a-f]{7,40}\b/u,
      /\bv\d{3}\b/u,
      /宿主|模擬隨機|存檔語義|原子提交|處理器|渲染器/u,
      /stableRemake|legacyStrict|\[(?:OF|DD|SR|H|TBD)\]/u,
      /(?:src|reverse|design|docs)\/|\.(?:ts|md|json)\b/u,
    ];
    for (const text of playerTexts()) {
      for (const pattern of forbidden) expect(text, `${pattern} in「${text}」`).not.toMatch(pattern);
    }
  });
});
