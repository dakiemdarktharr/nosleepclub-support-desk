import { expect, test } from "vitest";
import { riskRules } from "../src/domain/policy-source";
import { sentimentFallbackMessages } from "../src/domain/sentiment-diagnostics";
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

test("the reason shown when the AI is down is translated", () => {
  const rule = riskRules.find((item) => item.signal === "MODEL_UNAVAILABLE")!;
  expect(toEnglish(rule.reason)).toMatch(/^Reason: The AI assistant isn't ready/);
});

test("a used-up daily model limit is explained as one", () => {
  expect(sentimentFallbackMessages.BUDGET_EXHAUSTED).toContain("hạn mức gọi model trong ngày");
  expect(toEnglish(sentimentFallbackMessages.BUDGET_EXHAUSTED)).toMatch(/^The app has used its model calls for today/);
});
