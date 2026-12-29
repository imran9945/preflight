import { z } from "zod";
import type { CheckId } from "./checklist.ts";

/** What the scanner writes and the app reads. */
export const ScanFile = z.object({
  tool: z.literal("preflight-scan"),
  version: z.literal(1),
  target: z.url({ protocol: /^https?$/ }).max(2_000),
  at: z.iso.datetime(),
  results: z
    .array(
      z.object({
        check: z.string().max(40),
        /** `skip` means the check could not run. It is never counted as a pass. */
        outcome: z.enum(["pass", "fail", "skip"]),
        detail: z.string().max(500),
      }),
    )
    .max(100),
});
export type ScanFile = z.infer<typeof ScanFile>;
export type Outcome = ScanFile["results"][number]["outcome"];
export interface CheckResult {
  check: CheckId;
  outcome: Outcome;
  detail: string;
}

export const CHECK_NAMES: Record<CheckId, string> = {
  "https-redirect": "http redirects to https",
  certificate: "Certificate is valid and not about to expire",
  hsts: "Strict-Transport-Security",
  csp: "Content-Security-Policy",
  nosniff: "X-Content-Type-Options",
  framing: "Protection against framing",
  referrer: "Referrer-Policy",
  cookies: "Cookies set before signing in",
  disclosure: "No version numbers in headers",
  "not-found": "Missing pages",
  "privacy-link": "Link to a privacy notice",
  "security-txt": "security.txt",
};
