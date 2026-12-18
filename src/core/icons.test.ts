import { describe, expect, it } from "vitest";
import { attributeLetter, ICONS, passiveIcon } from "./icons";

describe("passive icons", () => {
  it("picks an icon from the stats", () => {
    expect(passiveIcon(["+30 to maximum Life"])).toBe("life");
    expect(passiveIcon(["Minions have 10% increased maximum Life"])).toBe("minion");
    expect(passiveIcon(["+15% to Fire Resistance"])).toBe("fire");
    expect(passiveIcon(["20% increased Critical Damage Bonus for Spells"])).toBe("crit");
    expect(passiveIcon(["8% increased Attack Speed"])).toBe("speed");
    expect(passiveIcon(["3% reduced Movement Speed", "15% increased Area of Effect for Attacks"])).toBe("speed");
    expect(passiveIcon(["12% increased maximum Energy Shield"])).toBe("energyShield");
    expect(passiveIcon(["15% increased Armour"])).toBe("shield");
    expect(passiveIcon(["10% increased Spell Damage"])).toBe("spell");
    expect(passiveIcon(["Gain 5 Rage on Melee Hit"])).toBe("attack");
    expect(passiveIcon(["Something new and unheard of"])).toBeUndefined();
    expect(passiveIcon(undefined)).toBeUndefined();
  });

  it("letters attribute passives", () => {
    expect(attributeLetter("Dexterity")).toEqual({ letter: "D", colour: "#8fc46a" });
    expect(attributeLetter(undefined).letter).toBe("+");
  });

  it("has well-formed path data", () => {
    for (const [name, icon] of Object.entries(ICONS)) {
      expect(icon.d, name).toMatch(/^M[\d.\s,MLHVCSAZmlhvcsaz-]+$/);
    }
  });
});
