import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // The scanner's own files run in a separate process in its test, so they are not counted here.
    coverage: { include: ["core/**", "scan/checks.ts"], thresholds: { lines: 95, branches: 90 } },
  },
});
