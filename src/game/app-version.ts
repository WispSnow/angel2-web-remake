/** 由 `vite.config.ts` 從 `package.json` 注入；Playwright 在 Node 裡直接載入原始碼模組時沒有這個常數。 */
declare const __APP_VERSION__: string | undefined;

/** 目前執行的發行版本號（例如 `1.4.0`）；沒有經過 Vite 構建時回傳 `undefined`。 */
export function appVersion(): string | undefined {
  return typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : undefined;
}
