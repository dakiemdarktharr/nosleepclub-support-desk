// The tests run on a pinned date, so this is what tells people that a reviewed article is about to expire.
// It only reports. Renewing an article needs a source check and a new revision: docs/KNOWLEDGE-REVIEW.md.
import { pathToFileURL } from "node:url";

const day = 86_400_000;
export function knowledgeFreshness(articles, now = Date.now(), warnDays = 30) {
  const rows = articles.map(({ _id, expiresAt }) => ({ id: _id, expiresAt, daysLeft: Math.floor((Date.parse(expiresAt) - now) / day) }))
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  return {
    checkedAt: new Date(now).toISOString(), total: rows.length,
    expired: rows.filter((row) => Date.parse(row.expiresAt) <= now),
    expiring: rows.filter((row) => Date.parse(row.expiresAt) > now && row.daysLeft < warnDays),
    nextExpiry: rows.find((row) => Date.parse(row.expiresAt) > now)?.expiresAt ?? null,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { runnerImport } = await import("vite");
  const { module } = await runnerImport("./src/domain/knowledge.ts", { configFile: false, logLevel: "error" });
  const report = knowledgeFreshness(module.knowledgeSeed);
  console.log(JSON.stringify(report, null, 2));
  if (process.env.GITHUB_ACTIONS) {
    for (const row of report.expired) console.log(`::warning title=Help article expired::${row.id} expired on ${row.expiresAt} and is no longer used in answers.`);
    for (const row of report.expiring) console.log(`::warning title=Help article expires soon::${row.id} expires on ${row.expiresAt}.`);
  }
}
