import { afterEach, describe, expect, it } from "vitest";
import { setLocale, t } from "./i18n";
import { textPrompt } from "./text-prompt";

afterEach(() => setLocale({ lang: "de", naming: "en" }));
const first = () => 0.1;
const second = () => 0.9;

describe("text → name prompt", () => {
  it("German: string or fret first, open string without an order", () => {
    setLocale({ lang: "de", naming: "en" });
    expect(textPrompt(3, 5, first)).toBe("Saite 3 · Bund 5");
    expect(textPrompt(3, 5, second)).toBe("Bund 5 · Saite 3");
    expect(textPrompt(3, 0, first)).toBe("leere Saite 3");
    expect(textPrompt(3, 0, second)).toBe("leere Saite 3");
    expect(t().session.kinds.text2name).toBe("Text → Name");
  });
  it("English", () => {
    setLocale({ lang: "en", naming: "en" });
    expect(textPrompt(3, 5, first)).toBe("String 3 · fret 5");
    expect(textPrompt(3, 5, second)).toBe("Fret 5 · string 3");
    expect(textPrompt(3, 0, first)).toBe("open string 3");
    expect(t().session.kinds.text2name).toBe("Text → Name");
  });
});
