import { afterEach, describe, expect, it, vi } from "vitest";
import { DISPLAY_PREFERENCES_KEY } from "../../src/game/preferences";

class MemoryStorage implements Storage {
  readonly items = new Map<string, string>();
  get length(): number {
    return this.items.size;
  }
  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
  clear(): void {
    this.items.clear();
  }
}

// 模組把讀到的偏好快取在模組範圍內；每個用例重新載入，才看得到各自準備的儲存內容。
async function loadDisplaySettings(store: Storage | "throws") {
  vi.resetModules();
  vi.stubGlobal("window", store === "throws"
    ? Object.defineProperty({}, "localStorage", { get: () => { throw new DOMException("denied", "SecurityError"); } })
    : { localStorage: store });
  return import("../../src/game/display-settings");
}

const storedDisplay = (store: MemoryStorage): unknown => JSON.parse(store.getItem(DISPLAY_PREFERENCES_KEY) ?? "null");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("host display settings", () => {
  it("keeps 畫面縮放 and the REMAKE-223 游標大小 in one record without clobbering each other", async () => {
    const store = new MemoryStorage();
    store.setItem(DISPLAY_PREFERENCES_KEY, JSON.stringify({ imageScaling: "smooth", interfaceZoom: 125, portraitStyle: "hd" }));
    const settings = await loadDisplaySettings(store);

    // 舊記錄沒有 pointerSize：讀成預設的「中」。
    expect(settings.pointerSize()).toBe("medium");
    expect(settings.imageScalingMode()).toBe("smooth");

    settings.setPointerSize("large");
    expect(storedDisplay(store)).toEqual({ imageScaling: "smooth", interfaceZoom: 125, portraitStyle: "hd", pointerSize: "large" });

    settings.setImageScalingMode("integer");
    expect(storedDisplay(store)).toEqual({ imageScaling: "integer", interfaceZoom: 125, portraitStyle: "hd", pointerSize: "large" });

    // 重新載入後兩個選擇都還在。
    const reloaded = await loadDisplaySettings(store);
    expect(reloaded.pointerSize()).toBe("large");
    expect(reloaded.imageScalingMode()).toBe("integer");
  });

  it("notifies listeners once per real change and stops after unsubscribing", async () => {
    const store = new MemoryStorage();
    const settings = await loadDisplaySettings(store);
    const sizes: string[] = [];
    const modes: string[] = [];
    const stopSizes = settings.onPointerSizeChange((size) => sizes.push(size));
    const stopModes = settings.onImageScalingChange((mode) => modes.push(mode));

    settings.setPointerSize("medium");
    settings.setPointerSize("small");
    settings.setPointerSize("small");
    settings.setImageScalingMode("sharp");
    settings.setImageScalingMode("smooth");
    expect(sizes).toEqual(["small"]);
    expect(modes).toEqual(["smooth"]);

    stopSizes();
    stopModes();
    settings.setPointerSize("large");
    settings.setImageScalingMode("integer");
    expect(sizes).toEqual(["small"]);
    expect(modes).toEqual(["smooth"]);
  });

  it("falls back to the defaults in memory when localStorage access throws", async () => {
    const settings = await loadDisplaySettings("throws");
    expect(settings.pointerSize()).toBe("medium");
    expect(settings.imageScalingMode()).toBe("sharp");

    const sizes: string[] = [];
    settings.onPointerSizeChange((size) => sizes.push(size));
    settings.setPointerSize("small");
    settings.setImageScalingMode("smooth");
    expect(settings.pointerSize()).toBe("small");
    expect(settings.imageScalingMode()).toBe("smooth");
    expect(sizes).toEqual(["small"]);
  });

  it("offers the three 游標大小 steps in menu order", async () => {
    const settings = await loadDisplaySettings(new MemoryStorage());
    expect(settings.POINTER_SIZE_OPTIONS.map(({ size, label }) => `${size}:${label}`)).toEqual(["small:小", "medium:中", "large:大"]);
    expect(settings.IMAGE_SCALING_OPTIONS.map(({ mode }) => mode)).toEqual(["sharp", "smooth", "integer"]);
  });
});
