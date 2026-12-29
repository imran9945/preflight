#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { CHECK_NAMES, type ScanFile } from "../core/scan.ts";
import { runChecks } from "./checks.ts";
import { look } from "./look.ts";

const HELP = `preflight: look at your site from the outside

  preflight https://your-site.com            show the results
  preflight https://your-site.com -o FILE    also save them, to open in the checklist

It makes the requests an ordinary visitor could make, and nothing more. Only scan sites that are yours,
or that you have permission to scan.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { output: { type: "string", short: "o" }, help: { type: "boolean", short: "h" } },
});
const [typed] = positionals;
if (values.help || !typed) {
  console.log(HELP);
  process.exit(values.help ? 0 : 2);
}
const target = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
if (!URL.canParse(target)) {
  console.error(`"${typed}" is not a web address`);
  process.exit(2);
}

try {
  const seen = await look(target);
  const results = runChecks(seen);
  const mark = { pass: "ok  ", fail: "FAIL", skip: "-   " };
  console.log(`${seen.url}\n`);
  for (const r of results) console.log(`${mark[r.outcome]}  ${CHECK_NAMES[r.check]}\n      ${r.detail}`);
  const failed = results.filter((r) => r.outcome === "fail").length;
  console.log(
    `\n${failed} of ${results.length} need attention. A clean scan does not mean that the app is secure.`,
  );
  if (values.output) {
    const file: ScanFile = {
      tool: "preflight-scan",
      version: 1,
      target: seen.url,
      at: new Date().toISOString(),
      results: results.map((r) => ({ ...r, detail: r.detail.slice(0, 500) })),
    };
    await writeFile(values.output, JSON.stringify(file, null, 2) + "\n");
    console.log(`Saved to ${values.output}. Open it in the checklist.`);
  }
  process.exitCode = failed > 0 ? 1 : 0;
} catch (error) {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
  console.error(`Could not reach ${target}. ${cause || (error as Error).message}`);
  process.exitCode = 2;
}
