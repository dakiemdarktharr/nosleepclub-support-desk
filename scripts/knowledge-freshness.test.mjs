import { test } from "node:test";
import assert from "node:assert/strict";
import { knowledgeFreshness } from "./knowledge-freshness.mjs";

const articles = [{ _id: "late", expiresAt: "2027-03-24T00:00:00.000Z" }, { _id: "soon", expiresAt: "2027-01-15T00:00:00.000Z" }];
const at = (now) => {
  const report = knowledgeFreshness(articles, Date.parse(now));
  return { expired: report.expired.map((row) => row.id), expiring: report.expiring.map((row) => row.id), next: report.nextExpiry };
};
test("warns 30 days ahead and counts an article as expired from the exact instant", () => {
  assert.deepEqual(at("2026-12-01T00:00:00Z"), { expired: [], expiring: [], next: "2027-01-15T00:00:00.000Z" });
  assert.deepEqual(at("2026-12-30T00:00:00Z"), { expired: [], expiring: ["soon"], next: "2027-01-15T00:00:00.000Z" });
  assert.deepEqual(at("2027-01-14T23:59:59.999Z").expired, []);
  assert.deepEqual(at("2027-01-15T00:00:00.000Z"), { expired: ["soon"], expiring: [], next: "2027-03-24T00:00:00.000Z" });
  assert.deepEqual(at("2028-01-01T00:00:00Z"), { expired: ["soon", "late"], expiring: [], next: null });
});
