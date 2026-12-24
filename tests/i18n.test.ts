import { expect, test } from "vitest";
import { knownEnglish, toEnglish } from "../src/lib/i18n/translate";

test("words that name built-in object properties stay plain text", () => {
  for (const word of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
    expect(toEnglish(word)).toBe(word);
    expect(knownEnglish(word)).toBeUndefined();
  }
});

test("long repeated text is translated without stalling", () => {
  const started = performance.now();
  for (const piece of ["Bước ", "Nhân sự: ", "đ", "Chọn · ", "ế, "]) toEnglish(piece.repeat(6000 / piece.length));
  expect(performance.now() - started).toBeLessThan(1000);
});
