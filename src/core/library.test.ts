import { describe, expect, it } from "vitest";
import { describeBuild, inLibrary, makeEntry } from "./library";

describe("build library", () => {
  const info = { code: "eNrtabc", className: "Ranger", ascendancy: "Deadeye", level: 92, mainSkill: "Lightning Arrow" };

  it("names a build from its ascendancy, level and main skill", () => {
    expect(describeBuild(info)).toBe("Deadeye 92, Lightning Arrow");
    expect(describeBuild({ className: "Witch", level: 1 })).toBe("Witch 1");
  });

  it("remembers links, and treats anything else as a pasted code", () => {
    expect(makeEntry(info, "https://pobb.in/AbC").source).toBe("https://pobb.in/AbC");
    expect(makeEntry(info, "eNrtabc").source).toBe("pasted code");
    expect(makeEntry({ ...info, ascendancy: null }, "x").ascendancy).toBeUndefined();
  });

  it("spots a build that is already saved, by code or by link", () => {
    const list = [makeEntry(info, "https://pobb.in/AbC")];
    expect(inLibrary(list, "eNrtabc")).toBe(true);
    expect(inLibrary(list, " https://pobb.in/AbC ")).toBe(true);
    expect(inLibrary(list, "https://pobb.in/Other")).toBe(false);
  });
});
