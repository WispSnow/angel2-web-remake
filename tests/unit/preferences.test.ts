import { describe, expect, test } from "vitest";
import {
  DEFAULT_DISPLAY_PREFERENCES,
  DEFAULT_MUSIC_PREFERENCES,
  DEFAULT_PRESENTATION_PREFERENCES,
  DEFAULT_RULE_PREFERENCES,
  DEFAULT_SOUND_PREFERENCES,
  DEFAULT_VOICE_PREFERENCES,
  DISPLAY_PREFERENCES_KEY,
  loadDisplayPreferences,
  loadMusicPreferences,
  loadPresentationPreferences,
  loadRulePreferences,
  loadSoundPreferences,
  loadVoicePreferences,
  MUSIC_PREFERENCES_KEY,
  PRESENTATION_PREFERENCES_KEY,
  RULE_PREFERENCES_KEY,
  saveDisplayPreferences,
  saveMusicPreferences,
  savePresentationPreferences,
  saveRulePreferences,
  saveSoundPreferences,
  saveVoicePreferences,
  SOUND_PREFERENCES_KEY,
  VOICE_PREFERENCES_KEY,
  VOICE_VOLUME_LABELS,
  withVoiceVolume,
  type PreferenceStorage,
} from "../../src/game/preferences";

class MemoryStorage implements PreferenceStorage {
  private values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("presentation preferences", () => {
  test("uses original-compatible first-run defaults and rejects malformed fields", () => {
    const storage = new MemoryStorage();
    expect(loadPresentationPreferences(storage)).toEqual(DEFAULT_PRESENTATION_PREFERENCES);
    storage.setItem(PRESENTATION_PREFERENCES_KEY, JSON.stringify({
      battlePresentation: "invalid",
      gridEnabled: "yes",
      edgeScrollEnabled: false,
      portraitsEnabled: false,
      aiDialogueEnabled: "yes",
    }));
    expect(loadPresentationPreferences(storage)).toEqual({
      battlePresentation: "full",
      gridEnabled: false,
      edgeScrollEnabled: false,
      portraitsEnabled: false,
      aiDialogueEnabled: true,
    });
    storage.setItem(PRESENTATION_PREFERENCES_KEY, "{");
    expect(loadPresentationPreferences(storage)).toEqual(DEFAULT_PRESENTATION_PREFERENCES);
  });

  test("round-trips device presentation settings independently from saves", () => {
    const storage = new MemoryStorage();
    const preferences = {
      battlePresentation: "map" as const,
      gridEnabled: true,
      edgeScrollEnabled: false,
      portraitsEnabled: false,
      aiDialogueEnabled: false,
    };
    savePresentationPreferences(storage, preferences);
    expect(loadPresentationPreferences(storage)).toEqual(preferences);
  });
});

describe("sound preferences", () => {
  test("uses a softer Web effect level with four enabled original-compatible gates", () => {
    const storage = new MemoryStorage();
    expect(loadSoundPreferences(storage)).toEqual(DEFAULT_SOUND_PREFERENCES);
    storage.setItem(SOUND_PREFERENCES_KEY, JSON.stringify({
      speechEnabled: false,
      movementSoundEnabled: "yes",
      combatSoundEnabled: false,
      keySoundEnabled: 1,
    }));
    expect(loadSoundPreferences(storage)).toEqual({
      soundEffectVolume: 2,
      speechEnabled: false,
      movementSoundEnabled: true,
      combatSoundEnabled: false,
      keySoundEnabled: true,
    });
    storage.setItem(SOUND_PREFERENCES_KEY, "{");
    expect(loadSoundPreferences(storage)).toEqual(DEFAULT_SOUND_PREFERENCES);
  });

  test("round-trips effect volume and sound categories independently from battle saves", () => {
    const storage = new MemoryStorage();
    const preferences = {
      soundEffectVolume: 3 as const,
      speechEnabled: false,
      movementSoundEnabled: true,
      combatSoundEnabled: false,
      keySoundEnabled: true,
    };
    saveSoundPreferences(storage, preferences);
    expect(loadSoundPreferences(storage)).toEqual(preferences);
  });

  test("rejects invalid effect levels and migrates the existing four-gate payload", () => {
    const storage = new MemoryStorage();
    for (const invalid of [-1, 5, 2.5, "3", null]) {
      storage.setItem(SOUND_PREFERENCES_KEY, JSON.stringify({ soundEffectVolume: invalid }));
      expect(loadSoundPreferences(storage).soundEffectVolume).toBe(2);
    }
    storage.setItem(SOUND_PREFERENCES_KEY, JSON.stringify({
      speechEnabled: false,
      movementSoundEnabled: true,
      combatSoundEnabled: false,
      keySoundEnabled: true,
    }));
    expect(loadSoundPreferences(storage)).toEqual({
      soundEffectVolume: 2,
      speechEnabled: false,
      movementSoundEnabled: true,
      combatSoundEnabled: false,
      keySoundEnabled: true,
    });
  });
});

describe("music preferences", () => {
  test("defaults to the native maximum selection and rejects invalid levels", () => {
    const storage = new MemoryStorage();
    expect(loadMusicPreferences(storage)).toEqual(DEFAULT_MUSIC_PREFERENCES);
    for (const invalid of [-1, 5, 2.5, "3", null]) {
      storage.setItem(MUSIC_PREFERENCES_KEY, JSON.stringify({ musicVolume: invalid }));
      expect(loadMusicPreferences(storage)).toEqual(DEFAULT_MUSIC_PREFERENCES);
    }
    storage.setItem(MUSIC_PREFERENCES_KEY, "{");
    expect(loadMusicPreferences(storage)).toEqual(DEFAULT_MUSIC_PREFERENCES);
  });

  test("round-trips each one-of-five music selection", () => {
    const storage = new MemoryStorage();
    for (const musicVolume of [0, 1, 2, 3, 4] as const) {
      saveMusicPreferences(storage, { musicVolume, musicStyle: "original" });
      expect(loadMusicPreferences(storage)).toEqual({ musicVolume, musicStyle: "original" });
    }
  });

  test("defaults the REMAKE-181 style to 原版 and keeps it beside the volume", () => {
    const storage = new MemoryStorage();
    expect(DEFAULT_MUSIC_PREFERENCES.musicStyle).toBe("original");
    // A payload written before the style existed keeps its volume.
    storage.setItem(MUSIC_PREFERENCES_KEY, JSON.stringify({ musicVolume: 2 }));
    expect(loadMusicPreferences(storage)).toEqual({ musicVolume: 2, musicStyle: "original" });
    for (const invalid of ["symphonic", 1, null, ""]) {
      storage.setItem(MUSIC_PREFERENCES_KEY, JSON.stringify({ musicVolume: 3, musicStyle: invalid }));
      expect(loadMusicPreferences(storage)).toEqual({ musicVolume: 3, musicStyle: "original" });
    }
    saveMusicPreferences(storage, { musicVolume: 1, musicStyle: "orchestral" });
    expect(loadMusicPreferences(storage)).toEqual({ musicVolume: 1, musicStyle: "orchestral" });
  });
});

describe("REMAKE-188 voice preferences", () => {
  test("default to 關, auto-advance once turned on (REMAKE-191), in their own device key", () => {
    const storage = new MemoryStorage();
    expect(VOICE_PREFERENCES_KEY).toBe("angel2.preferences.voice.v1");
    expect(DEFAULT_VOICE_PREFERENCES).toEqual({ voiceVolume: 0, autoAdvance: true });
    expect(loadVoicePreferences(storage)).toEqual(DEFAULT_VOICE_PREFERENCES);
    for (const invalid of [5, -1, 2.5, "4", null]) {
      storage.setItem(VOICE_PREFERENCES_KEY, JSON.stringify({ voiceVolume: invalid, autoAdvance: true }));
      expect(loadVoicePreferences(storage)).toEqual({ voiceVolume: 0, autoAdvance: true });
    }
    storage.setItem(VOICE_PREFERENCES_KEY, JSON.stringify({ voiceVolume: 3, autoAdvance: "yes" }));
    expect(loadVoicePreferences(storage)).toEqual({ voiceVolume: 3, autoAdvance: true });
    storage.setItem(VOICE_PREFERENCES_KEY, "{");
    expect(loadVoicePreferences(storage)).toEqual(DEFAULT_VOICE_PREFERENCES);
    saveVoicePreferences(storage, { voiceVolume: 4, autoAdvance: true });
    expect(loadVoicePreferences(storage)).toEqual({ voiceVolume: 4, autoAdvance: true });
    // The sound and music payloads are untouched by the voice preference.
    expect(storage.getItem(SOUND_PREFERENCES_KEY)).toBeNull();
    expect(storage.getItem(MUSIC_PREFERENCES_KEY)).toBeNull();
  });

  test("REMAKE-191: turning voice on from 關 restores auto-advance, other changes keep the choice", () => {
    expect(Object.values(VOICE_VOLUME_LABELS)).toEqual(["關", "1", "2", "3", "最大"]);
    expect(withVoiceVolume({ voiceVolume: 0, autoAdvance: false }, 4)).toEqual({ voiceVolume: 4, autoAdvance: true });
    expect(withVoiceVolume({ voiceVolume: 2, autoAdvance: false }, 4)).toEqual({ voiceVolume: 4, autoAdvance: false });
    expect(withVoiceVolume({ voiceVolume: 3, autoAdvance: false }, 0)).toEqual({ voiceVolume: 0, autoAdvance: false });
    expect(withVoiceVolume({ voiceVolume: 0, autoAdvance: false }, 0)).toEqual({ voiceVolume: 0, autoAdvance: false });
  });
});

describe("display preferences", () => {
  test("defaults to the original-faithful sharp filter and rejects unknown modes", () => {
    const storage = new MemoryStorage();
    expect(loadDisplayPreferences(storage)).toEqual(DEFAULT_DISPLAY_PREFERENCES);
    expect(DEFAULT_DISPLAY_PREFERENCES.imageScaling).toBe("sharp");
    storage.setItem(DISPLAY_PREFERENCES_KEY, JSON.stringify({ imageScaling: "bicubic" }));
    expect(loadDisplayPreferences(storage)).toEqual(DEFAULT_DISPLAY_PREFERENCES);
    storage.setItem(DISPLAY_PREFERENCES_KEY, "{");
    expect(loadDisplayPreferences(storage)).toEqual(DEFAULT_DISPLAY_PREFERENCES);
  });

  test("round-trips every supported mode under its own key", () => {
    const storage = new MemoryStorage();
    for (const imageScaling of ["sharp", "smooth", "integer"] as const) {
      saveDisplayPreferences(storage, { imageScaling, interfaceZoom: 100, portraitStyle: "original", pointerSize: "medium" });
      expect(loadDisplayPreferences(storage))
        .toEqual({ imageScaling, interfaceZoom: 100, portraitStyle: "original", pointerSize: "medium" });
    }
    // A host-display choice must not disturb the in-game presentation switches.
    expect(storage.getItem(PRESENTATION_PREFERENCES_KEY)).toBeNull();
  });

  test("keeps the desktop interface zoom beside the filter and rejects other factors", () => {
    const storage = new MemoryStorage();
    expect(DEFAULT_DISPLAY_PREFERENCES.interfaceZoom).toBe(100);
    for (const interfaceZoom of [100, 125, 150, 200] as const) {
      saveDisplayPreferences(storage, { imageScaling: "integer", interfaceZoom, portraitStyle: "original", pointerSize: "medium" });
      expect(loadDisplayPreferences(storage))
        .toEqual({ imageScaling: "integer", interfaceZoom, portraitStyle: "original", pointerSize: "medium" });
    }
    // 兩個偏好共用一筆記錄，任何一邊壞掉都只回退自己那一欄。
    for (const rejected of [110, 1.5, "150", null]) {
      storage.setItem(
        DISPLAY_PREFERENCES_KEY,
        JSON.stringify({ imageScaling: "smooth", interfaceZoom: rejected }),
      );
      expect(loadDisplayPreferences(storage)).toEqual({
        imageScaling: "smooth",
        interfaceZoom: DEFAULT_DISPLAY_PREFERENCES.interfaceZoom,
        portraitStyle: DEFAULT_DISPLAY_PREFERENCES.portraitStyle,
        pointerSize: DEFAULT_DISPLAY_PREFERENCES.pointerSize,
      });
    }
  });

  test("REMAKE-192 keeps the portrait style beside the other host choices, original by default", () => {
    const storage = new MemoryStorage();
    expect(DEFAULT_DISPLAY_PREFERENCES.portraitStyle).toBe("original");
    saveDisplayPreferences(storage, { imageScaling: "smooth", interfaceZoom: 125, portraitStyle: "hd", pointerSize: "medium" });
    expect(loadDisplayPreferences(storage))
      .toEqual({ imageScaling: "smooth", interfaceZoom: 125, portraitStyle: "hd", pointerSize: "medium" });
    // 舊記錄沒有這一欄、或值不認得時，只有這一欄回到原版。
    for (const rejected of [undefined, "HD", "remake", 1, null]) {
      storage.setItem(
        DISPLAY_PREFERENCES_KEY,
        JSON.stringify({ imageScaling: "smooth", interfaceZoom: 125, portraitStyle: rejected }),
      );
      expect(loadDisplayPreferences(storage))
        .toEqual({ imageScaling: "smooth", interfaceZoom: 125, portraitStyle: "original", pointerSize: "medium" });
    }
  });

  test("REMAKE-223 keeps the HD pointer size beside the other host choices, medium by default", () => {
    const storage = new MemoryStorage();
    expect(DEFAULT_DISPLAY_PREFERENCES.pointerSize).toBe("medium");
    for (const pointerSize of ["small", "medium", "large"] as const) {
      saveDisplayPreferences(storage, { imageScaling: "sharp", interfaceZoom: 100, portraitStyle: "hd", pointerSize });
      expect(loadDisplayPreferences(storage))
        .toEqual({ imageScaling: "sharp", interfaceZoom: 100, portraitStyle: "hd", pointerSize });
    }
    // 舊記錄沒有這一欄、或值不認得時，只有這一欄回到中。
    for (const rejected of [undefined, "huge", 32, null]) {
      storage.setItem(
        DISPLAY_PREFERENCES_KEY,
        JSON.stringify({ imageScaling: "smooth", interfaceZoom: 125, portraitStyle: "hd", pointerSize: rejected }),
      );
      expect(loadDisplayPreferences(storage))
        .toEqual({ imageScaling: "smooth", interfaceZoom: 125, portraitStyle: "hd", pointerSize: "medium" });
    }
  });
});

describe("REMAKE-215/216 rule preferences", () => {
  test("default both nostalgia switches off and fall back field by field", () => {
    const storage = new MemoryStorage();
    expect(DEFAULT_RULE_PREFERENCES).toEqual({ keepFailedAttemptGrowth: false, originalIce: false });
    expect(loadRulePreferences(storage)).toEqual(DEFAULT_RULE_PREFERENCES);
    storage.setItem(RULE_PREFERENCES_KEY, "{");
    expect(loadRulePreferences(storage)).toEqual(DEFAULT_RULE_PREFERENCES);
    storage.setItem(RULE_PREFERENCES_KEY, "null");
    expect(loadRulePreferences(storage)).toEqual(DEFAULT_RULE_PREFERENCES);
    storage.setItem(RULE_PREFERENCES_KEY, JSON.stringify({ keepFailedAttemptGrowth: "yes", originalIce: true }));
    expect(loadRulePreferences(storage)).toEqual({ keepFailedAttemptGrowth: false, originalIce: true });
  });

  test("round-trip under their own key without touching the other preferences", () => {
    const storage = new MemoryStorage();
    for (const keepFailedAttemptGrowth of [false, true]) {
      for (const originalIce of [false, true]) {
        saveRulePreferences(storage, { keepFailedAttemptGrowth, originalIce });
        expect(loadRulePreferences(storage)).toEqual({ keepFailedAttemptGrowth, originalIce });
      }
    }
    expect(storage.getItem(DISPLAY_PREFERENCES_KEY)).toBeNull();
    expect(storage.getItem(PRESENTATION_PREFERENCES_KEY)).toBeNull();
  });
});
