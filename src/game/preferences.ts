export interface PresentationPreferences {
  battlePresentation: "map" | "full";
  gridEnabled: boolean;
  edgeScrollEnabled: boolean;
  portraitsEnabled: boolean;
  aiDialogueEnabled: boolean;
}

export interface SoundPreferences {
  soundEffectVolume: SoundEffectVolume;
  speechEnabled: boolean;
  movementSoundEnabled: boolean;
  combatSoundEnabled: boolean;
  keySoundEnabled: boolean;
}

export type VolumeLevel = 0 | 1 | 2 | 3 | 4;
export type MusicVolume = VolumeLevel;
export type SoundEffectVolume = VolumeLevel;
/**
 * `REMAKE-181` 音樂風格：`orchestral` 把已有交響改編的曲目換成 `music/remix/` 的單檔循環，
 * 其餘曲目照播原版。只改表現，不進存檔。
 */
export type MusicStyle = "original" | "orchestral";

/**
 * How the 640x350 logical screen is resampled on its way to the host display.
 * This is a host-display preference in the same family as browser zoom: it never
 * reaches the simulation, the PRNG or the save payload, so it lives outside the
 * original sub-menu instead of inside it.
 *
 * - `sharp`   nearest neighbour, the original-faithful default.
 * - `smooth`  bilinear, even at fractional scales but soft.
 * - `integer` nearest neighbour with the scale snapped to a whole number of
 *             device pixels, so every source pixel keeps the same size.
 */
export type ImageScalingMode = "sharp" | "smooth" | "integer";

/**
 * 宿主介面的頁面縮放百分比。遊戲畫面（連同右下角的宿主選單）本來就會按 CSS 視窗等比
 * 放大填滿視窗，但三個參考面板是固定 px 的 DOM，桌面版在大螢幕上因此比原版自己的 16×15
 * 點陣字小上好幾倍。真頁面縮放才是對的解法：它等比縮小 CSS 視窗，遊戲會重新填滿，
 * 只有宿主介面變大——所以媒體查詢、`vw/vh` 與覆蓋層斷點都不必改。
 */
export type InterfaceZoom = 100 | 125 | 150 | 200;

/**
 * `REMAKE-192` 肖像風格：`hd` 把有高清版的肖像換成 AI 重繪的動態肖像（待機循環＋配合說話節奏的
 * 過渡嘴形）。和畫面縮放一樣是宿主顯示偏好，預設原版，不進模擬狀態、PRNG、規則身份或存檔。
 */
export type PortraitStyle = "original" | "hd";

/**
 * `REMAKE-223` 高清美術風格的游標大小。高清游標是固定的宿主尺寸（DIP），不跟遊戲倍率縮放；
 * 原版風格的游標仍與遊戲像素同倍率，不讀這個值。宿主顯示偏好，不進模擬狀態、PRNG 或存檔。
 */
export type PointerSize = "small" | "medium" | "large";

export interface DisplayPreferences {
  imageScaling: ImageScalingMode;
  interfaceZoom: InterfaceZoom;
  portraitStyle: PortraitStyle;
  pointerSize: PointerSize;
}

export interface MusicPreferences {
  musicVolume: MusicVolume;
  musicStyle: MusicStyle;
}

/**
 * `REMAKE-188` 劇情語音：設備級本地偏好，不進存檔。`voiceVolume` 為 `0` 即「關」——
 * 不請求、不下載任何語音檔；`autoAdvance` 只在有語音的頁面於片段播完後代按一次推進。
 */
export interface VoicePreferences {
  voiceVolume: VoiceVolume;
  autoAdvance: boolean;
}

export type VoiceVolume = VolumeLevel;

/** 語音音量各檔的按鈕文字；遊戲內「音效開關」與調試中心共用。 */
export const VOICE_VOLUME_LABELS: Readonly<Record<VoiceVolume, string>> = {
  0: "關",
  1: "1",
  2: "2",
  3: "3",
  4: "最大",
};

/**
 * `REMAKE-191`：語音從「關」開啟時改回自動翻頁，其他音量變化保留原本的翻頁方式。開場方框、
 * 遊戲內「音效開關」與調試中心都經這裡寫入，才不會各自漂移。
 */
export function withVoiceVolume(current: VoicePreferences, voiceVolume: VoiceVolume): VoicePreferences {
  return {
    voiceVolume,
    autoAdvance: current.voiceVolume === 0 && voiceVolume > 0 ? true : current.autoAdvance,
  };
}

export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const PRESENTATION_PREFERENCES_KEY = "angel2.preferences.presentation.v1";
export const SOUND_PREFERENCES_KEY = "angel2.preferences.sound.v1";
export const MUSIC_PREFERENCES_KEY = "angel2.preferences.music.v1";
export const DISPLAY_PREFERENCES_KEY = "angel2.preferences.display.v1";
export const VOICE_PREFERENCES_KEY = "angel2.preferences.voice.v1";

export const DEFAULT_PRESENTATION_PREFERENCES: Readonly<PresentationPreferences> = {
  battlePresentation: "full",
  gridEnabled: false,
  edgeScrollEnabled: true,
  portraitsEnabled: true,
  aiDialogueEnabled: true,
};

export const DEFAULT_SOUND_PREFERENCES: Readonly<SoundPreferences> = {
  soundEffectVolume: 2,
  speechEnabled: true,
  movementSoundEnabled: true,
  combatSoundEnabled: true,
  keySoundEnabled: true,
};

export const DEFAULT_MUSIC_PREFERENCES: Readonly<MusicPreferences> = {
  musicVolume: 4,
  musicStyle: "original",
};

/** `REMAKE-191`：語音預設關閉；一旦開啟，預設自動翻頁（用戶 2026-11-17）。 */
export const DEFAULT_VOICE_PREFERENCES: Readonly<VoicePreferences> = {
  voiceVolume: 0,
  autoAdvance: true,
};

export const DEFAULT_DISPLAY_PREFERENCES: Readonly<DisplayPreferences> = {
  imageScaling: "sharp",
  interfaceZoom: 100,
  portraitStyle: "original",
  pointerSize: "medium",
};

export const isImageScalingMode = (value: unknown): value is ImageScalingMode =>
  value === "sharp" || value === "smooth" || value === "integer";

export const isInterfaceZoom = (value: unknown): value is InterfaceZoom =>
  value === 100 || value === 125 || value === 150 || value === 200;

export const isPortraitStyle = (value: unknown): value is PortraitStyle =>
  value === "original" || value === "hd";

export const isPointerSize = (value: unknown): value is PointerSize =>
  value === "small" || value === "medium" || value === "large";

const isVolumeLevel = (value: unknown): value is VolumeLevel =>
  Number.isInteger(value) && typeof value === "number" && value >= 0 && value <= 4;

export const isMusicVolume = (value: unknown): value is MusicVolume => isVolumeLevel(value);

export const isMusicStyle = (value: unknown): value is MusicStyle =>
  value === "original" || value === "orchestral";

export const isSoundEffectVolume = (value: unknown): value is SoundEffectVolume =>
  isVolumeLevel(value);

export const isVoiceVolume = (value: unknown): value is VoiceVolume => isVolumeLevel(value);

export function loadPresentationPreferences(storage: PreferenceStorage): PresentationPreferences {
  const raw = storage.getItem(PRESENTATION_PREFERENCES_KEY);
  if (!raw) return { ...DEFAULT_PRESENTATION_PREFERENCES };
  try {
    const candidate = JSON.parse(raw) as Partial<PresentationPreferences>;
    return {
      battlePresentation: candidate.battlePresentation === "map" || candidate.battlePresentation === "full"
        ? candidate.battlePresentation
        : DEFAULT_PRESENTATION_PREFERENCES.battlePresentation,
      gridEnabled: typeof candidate.gridEnabled === "boolean"
        ? candidate.gridEnabled
        : DEFAULT_PRESENTATION_PREFERENCES.gridEnabled,
      edgeScrollEnabled: typeof candidate.edgeScrollEnabled === "boolean"
        ? candidate.edgeScrollEnabled
        : DEFAULT_PRESENTATION_PREFERENCES.edgeScrollEnabled,
      portraitsEnabled: typeof candidate.portraitsEnabled === "boolean"
        ? candidate.portraitsEnabled
        : DEFAULT_PRESENTATION_PREFERENCES.portraitsEnabled,
      aiDialogueEnabled: typeof candidate.aiDialogueEnabled === "boolean"
        ? candidate.aiDialogueEnabled
        : DEFAULT_PRESENTATION_PREFERENCES.aiDialogueEnabled,
    };
  } catch {
    return { ...DEFAULT_PRESENTATION_PREFERENCES };
  }
}

export function savePresentationPreferences(
  storage: PreferenceStorage,
  preferences: PresentationPreferences,
): void {
  storage.setItem(PRESENTATION_PREFERENCES_KEY, JSON.stringify(preferences));
}

export function loadSoundPreferences(storage: PreferenceStorage): SoundPreferences {
  const raw = storage.getItem(SOUND_PREFERENCES_KEY);
  if (!raw) return { ...DEFAULT_SOUND_PREFERENCES };
  try {
    const candidate = JSON.parse(raw) as Partial<SoundPreferences>;
    return {
      soundEffectVolume: isSoundEffectVolume(candidate.soundEffectVolume)
        ? candidate.soundEffectVolume
        : DEFAULT_SOUND_PREFERENCES.soundEffectVolume,
      speechEnabled: typeof candidate.speechEnabled === "boolean"
        ? candidate.speechEnabled
        : DEFAULT_SOUND_PREFERENCES.speechEnabled,
      movementSoundEnabled: typeof candidate.movementSoundEnabled === "boolean"
        ? candidate.movementSoundEnabled
        : DEFAULT_SOUND_PREFERENCES.movementSoundEnabled,
      combatSoundEnabled: typeof candidate.combatSoundEnabled === "boolean"
        ? candidate.combatSoundEnabled
        : DEFAULT_SOUND_PREFERENCES.combatSoundEnabled,
      keySoundEnabled: typeof candidate.keySoundEnabled === "boolean"
        ? candidate.keySoundEnabled
        : DEFAULT_SOUND_PREFERENCES.keySoundEnabled,
    };
  } catch {
    return { ...DEFAULT_SOUND_PREFERENCES };
  }
}

export function saveSoundPreferences(
  storage: PreferenceStorage,
  preferences: SoundPreferences,
): void {
  storage.setItem(SOUND_PREFERENCES_KEY, JSON.stringify(preferences));
}

export function loadMusicPreferences(storage: PreferenceStorage): MusicPreferences {
  const raw = storage.getItem(MUSIC_PREFERENCES_KEY);
  if (!raw) return { ...DEFAULT_MUSIC_PREFERENCES };
  try {
    const candidate = JSON.parse(raw) as Partial<MusicPreferences>;
    return {
      musicVolume: isMusicVolume(candidate.musicVolume)
        ? candidate.musicVolume
        : DEFAULT_MUSIC_PREFERENCES.musicVolume,
      musicStyle: isMusicStyle(candidate.musicStyle)
        ? candidate.musicStyle
        : DEFAULT_MUSIC_PREFERENCES.musicStyle,
    };
  } catch {
    return { ...DEFAULT_MUSIC_PREFERENCES };
  }
}

export function saveMusicPreferences(
  storage: PreferenceStorage,
  preferences: MusicPreferences,
): void {
  storage.setItem(MUSIC_PREFERENCES_KEY, JSON.stringify(preferences));
}

export function loadVoicePreferences(storage: PreferenceStorage): VoicePreferences {
  const raw = storage.getItem(VOICE_PREFERENCES_KEY);
  if (!raw) return { ...DEFAULT_VOICE_PREFERENCES };
  try {
    const candidate = JSON.parse(raw) as Partial<VoicePreferences>;
    return {
      voiceVolume: isVoiceVolume(candidate.voiceVolume)
        ? candidate.voiceVolume
        : DEFAULT_VOICE_PREFERENCES.voiceVolume,
      autoAdvance: typeof candidate.autoAdvance === "boolean"
        ? candidate.autoAdvance
        : DEFAULT_VOICE_PREFERENCES.autoAdvance,
    };
  } catch {
    return { ...DEFAULT_VOICE_PREFERENCES };
  }
}

export function saveVoicePreferences(
  storage: PreferenceStorage,
  preferences: VoicePreferences,
): void {
  storage.setItem(VOICE_PREFERENCES_KEY, JSON.stringify(preferences));
}

export function loadDisplayPreferences(storage: PreferenceStorage): DisplayPreferences {
  const raw = storage.getItem(DISPLAY_PREFERENCES_KEY);
  if (!raw) return { ...DEFAULT_DISPLAY_PREFERENCES };
  try {
    const candidate = JSON.parse(raw) as Partial<DisplayPreferences>;
    return {
      imageScaling: isImageScalingMode(candidate.imageScaling)
        ? candidate.imageScaling
        : DEFAULT_DISPLAY_PREFERENCES.imageScaling,
      interfaceZoom: isInterfaceZoom(candidate.interfaceZoom)
        ? candidate.interfaceZoom
        : DEFAULT_DISPLAY_PREFERENCES.interfaceZoom,
      portraitStyle: isPortraitStyle(candidate.portraitStyle)
        ? candidate.portraitStyle
        : DEFAULT_DISPLAY_PREFERENCES.portraitStyle,
      pointerSize: isPointerSize(candidate.pointerSize)
        ? candidate.pointerSize
        : DEFAULT_DISPLAY_PREFERENCES.pointerSize,
    };
  } catch {
    return { ...DEFAULT_DISPLAY_PREFERENCES };
  }
}

export function saveDisplayPreferences(
  storage: PreferenceStorage,
  preferences: DisplayPreferences,
): void {
  storage.setItem(DISPLAY_PREFERENCES_KEY, JSON.stringify(preferences));
}

/**
 * `REMAKE-174`：原版Debug模式只由宿主選單裡的開關開啟，並按瀏覽器保存。它和畫面縮放一樣
 * 屬於宿主偏好，不進模擬狀態、PRNG、規則身份或存檔。
 */
export interface DebugPreferences {
  originalDebugMode: boolean;
}

export const DEBUG_PREFERENCES_KEY = "angel2.preferences.debug.v1";

export const DEFAULT_DEBUG_PREFERENCES: Readonly<DebugPreferences> = {
  originalDebugMode: false,
};

export function loadDebugPreferences(storage: PreferenceStorage): DebugPreferences {
  const raw = storage.getItem(DEBUG_PREFERENCES_KEY);
  if (!raw) return { ...DEFAULT_DEBUG_PREFERENCES };
  try {
    const candidate = JSON.parse(raw) as Partial<DebugPreferences>;
    return {
      originalDebugMode: typeof candidate.originalDebugMode === "boolean"
        ? candidate.originalDebugMode
        : DEFAULT_DEBUG_PREFERENCES.originalDebugMode,
    };
  } catch {
    return { ...DEFAULT_DEBUG_PREFERENCES };
  }
}

export function saveDebugPreferences(
  storage: PreferenceStorage,
  preferences: DebugPreferences,
): void {
  storage.setItem(DEBUG_PREFERENCES_KEY, JSON.stringify(preferences));
}

/**
 * `REMAKE-215`／`REMAKE-216` 懷舊規則選項：宿主選單裡的兩個開關，按瀏覽器保存，預設都關。
 *
 * 它們和上面的表現偏好不同，**會改變結算**：控制器在重建本關與每次結算時讀目前的值。
 * 用戶 2026-11-23 決定做成可隨時切換的設備級選項，不進存檔——讀檔一律沿用選單上的值，
 * 所以同一份存檔在兩種設定下各自確定，但不保證跨設定重現。
 */
export interface RulePreferences {
  /** `REMAKE-215`：戰敗或全面撤退後重打本關時，保留這次嘗試的經驗、升級與轉職（原版行為）。 */
  keepFailedAttemptGrowth: boolean;
  /** `REMAKE-216`：冰雪系技術改用原版機制。 */
  originalIce: boolean;
}

export const RULE_PREFERENCES_KEY = "angel2.preferences.rules.v1";

export const DEFAULT_RULE_PREFERENCES: Readonly<RulePreferences> = {
  keepFailedAttemptGrowth: false,
  originalIce: false,
};

export function loadRulePreferences(storage: PreferenceStorage): RulePreferences {
  const raw = storage.getItem(RULE_PREFERENCES_KEY);
  if (!raw) return { ...DEFAULT_RULE_PREFERENCES };
  try {
    const candidate = JSON.parse(raw) as Partial<RulePreferences> | null;
    return {
      keepFailedAttemptGrowth: typeof candidate?.keepFailedAttemptGrowth === "boolean"
        ? candidate.keepFailedAttemptGrowth
        : DEFAULT_RULE_PREFERENCES.keepFailedAttemptGrowth,
      originalIce: typeof candidate?.originalIce === "boolean"
        ? candidate.originalIce
        : DEFAULT_RULE_PREFERENCES.originalIce,
    };
  } catch {
    return { ...DEFAULT_RULE_PREFERENCES };
  }
}

export function saveRulePreferences(
  storage: PreferenceStorage,
  preferences: RulePreferences,
): void {
  storage.setItem(RULE_PREFERENCES_KEY, JSON.stringify(preferences));
}
