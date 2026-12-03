import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

/**
 * 「復刻說明」標題旁的版本號。`package.json` 是發行版本的唯一來源（`pnpm release:version` 與
 * Tauri 設定保持一致），構建時注入為常數，執行期不讀取任何檔案。
 */
const appVersion = String(
  (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: unknown }).version,
);

const developmentInputs = {
  game: "index.html",
  arena: "arena.html",
  classShowdown: "class-showdown.html",
  promotionLab: "promotion-lab.html",
  debug: "debug.html",
  portraitLab: "portrait-lab.html",
  combatLab: "combat-lab.html",
  deploymentLab: "deployment-lab.html",
  techniqueLab: "technique-lab.html",
};

export default defineConfig(({ mode }) => {
  const releaseBuild = mode === "release";
  return {
    define: { __APP_VERSION__: JSON.stringify(appVersion) },
    server: { port: 4173, strictPort: true },
    preview: { port: 4173, strictPort: true },
    build: {
      outDir: releaseBuild ? "release" : "dist",
      emptyOutDir: true,
      target: "es2022",
      chunkSizeWarningLimit: 1400,
      rolldownOptions: {
        input: releaseBuild ? { game: "index.html" } : developmentInputs,
      },
    },
  };
});
