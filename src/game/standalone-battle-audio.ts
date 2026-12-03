import { AudioManager } from "./audio";
import type { GameController } from "./controller";
import { ASSETS } from "./content/stage0";
import { STAGE0_ACTION_AUDIO_ASSETS } from "./content/stage0-actions.generated";
import { STAGE1_ACTION_AUDIO_ASSETS } from "./content/stage1-actions.generated";
import { ResourcePackLoader } from "./resource-loader";
import { prepareSoundEffectBuffers } from "./sound-effect-cache";

let resources: ResourcePackLoader | undefined;

export function createStandaloneBattleAudio(controller: GameController, root: HTMLElement): AudioManager {
  return new AudioManager(controller, root, true, (urls) => {
    // 同一頁重開對局時沿用下載狀態；語音關閉時不建立資源載入器。
    resources ??= new ResourcePackLoader();
    return resources.ensureVoice(urls);
  });
}

/** 獨立戰鬥沒有戰役資源閘門，要先備妥音效（包含沒有語音的台詞所用的逐字聲）。 */
export function prepareStandaloneBattleSoundEffects(): void {
  // 開戰才啟用第 1 關內容，編成畫面直接從生成表準備兩批音效。
  void prepareSoundEffectBuffers([
    ASSETS.audio.confirm,
    ...Object.values(ASSETS.audio.effects),
    ...ASSETS.audio.speech,
    ...Object.values(STAGE0_ACTION_AUDIO_ASSETS),
    ...Object.values(STAGE1_ACTION_AUDIO_ASSETS),
  ]).catch((error: unknown) => {
    console.warn("standalone battle sound effect preload failed", error);
  });
}
