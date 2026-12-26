import { describe, expect, it } from "vitest";
import { extractCode, formatBytes, isValidCode, makeCode, normalizeCode } from "@/lib/format";

describe("codes de session", () => {
  it("génère un code valide de 6 caractères", () => {
    for (let i = 0; i < 50; i++) expect(isValidCode(makeCode())).toBe(true);
  });
  it("normalise la saisie (minuscules, espaces, tirets)", () => {
    expect(normalizeCode(" abc-d2 3x")).toBe("ABCD23");
  });
  it("refuse un code incomplet ou ambigu", () => {
    expect(isValidCode("ABC")).toBe(false);
    expect(isValidCode("ABCDE0")).toBe(false);
  });
});

describe("formatBytes", () => {
  it("affiche les tailles en unités lisibles", () => {
    expect(formatBytes(0)).toBe("0 o");
    expect(formatBytes(1536)).toBe("1,5 Ko");
    expect(formatBytes(5 * 1024 ** 3)).toBe("5,0 Go");
  });
});

describe("lecture d'un QR code", () => {
  it("retrouve le code dans le lien de session", () => {
    expect(extractCode("https://transsi.lovable.app/s/AN8R6K")).toBe("AN8R6K");
    expect(extractCode("https://transsi.lovable.app/s/an8r6k?x=1")).toBe("AN8R6K");
  });
  it("accepte un code seul et refuse tout autre QR code", () => {
    expect(extractCode(" AN8R6K ")).toBe("AN8R6K");
    expect(extractCode("https://example.com/")).toBeNull();
    expect(extractCode("WIFI:S:maison;;")).toBeNull();
  });
});
