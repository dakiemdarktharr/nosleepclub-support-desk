// Release gate: exits 1 unless this exact commit read its records back across app restarts.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { evaluatePersistence, readPersistenceReceipt } from "./persistence-receipt.mjs";

const sourceRevision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const verdict = { sourceRevision, ...evaluatePersistence(readPersistenceReceipt(process.argv[2]), sourceRevision) };
console.log(JSON.stringify(verdict, null, 2));
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Persistence: ${verdict.status}\n\nRelease claim: **${verdict.releaseClaim}** for \`${sourceRevision}\`\n${verdict.reasons.map((reason) => `\n- ${reason}`).join("")}\n`);
if (verdict.releaseClaim !== "ALLOWED") process.exitCode = 1;
