import { describe, expect, it, vi } from "vitest";
import { requestPersistence } from "./persist";
import { defaultState } from "./store";

const storage = (persisted: boolean, grant: boolean) =>
  ({ persisted: vi.fn(async () => persisted), persist: vi.fn(async () => grant) }) as unknown as StorageManager;

describe("requestPersistence", () => {
  it("asks once when storage is not persistent yet and remembers that it asked", async () => {
    const st = defaultState();
    const s = storage(false, true);
    expect(await requestPersistence(s, st)).toBe(true);
    expect(s.persist).toHaveBeenCalledTimes(1);
    expect(st.settings.persistAsked).toBe(true);
    await requestPersistence(s, st);
    expect(s.persist).toHaveBeenCalledTimes(1);
  });
  it("does not ask when already persistent or unsupported", async () => {
    const st = defaultState();
    const s = storage(true, true);
    expect(await requestPersistence(s, st)).toBe(false);
    expect(s.persist).not.toHaveBeenCalled();
    expect(await requestPersistence(undefined, st)).toBe(false);
  });
});
