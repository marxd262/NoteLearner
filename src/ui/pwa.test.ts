import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Width and height from a PNG's IHDR chunk; throws on anything that is not a PNG. */
function pngSize(path: string): [number, number] {
  const b = readFileSync(path);
  expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(b.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe("app icons", () => {
  it("icons exist in the sizes browsers need", () => {
    expect(pngSize("public/icons/icon-192.png")).toEqual([192, 192]);
    expect(pngSize("public/icons/icon-512.png")).toEqual([512, 512]);
    expect(pngSize("public/icons/icon-maskable-512.png")).toEqual([512, 512]);
  });
});
