import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";
import { build } from "vite";

it("builds one HTML file whose script the browser can read", async () => {
  const result = await build({ configFile: "standalone/vite.config.mts", build: { write: false } });
  const { output } = (Array.isArray(result) ? result[0] : result) as { output: Array<{ fileName: string; source?: unknown }> };
  expect(output.map((file) => file.fileName)).toEqual(["index.html"]);
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(String(output[0].source))?.[1] ?? "";
  expect(script.length).toBeGreaterThan(100_000);
  // Reads the script without running it, and fails on a syntax error.
  execFileSync(process.execPath, ["--input-type=module", "--check", "-"], { input: script, stdio: ["pipe", "pipe", "pipe"] });
}, 120_000);
