import { describe, expect, it } from "vitest";
import type { CheckId } from "../core/checklist.ts";
import { CHECK_NAMES } from "../core/scan.ts";
import { runChecks, type Seen } from "../scan/checks.ts";

const now = new Date("2026-12-30T00:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
const good = (change: Partial<Omit<Seen, "headers">> & { headers?: Record<string, string> } = {}): Seen => ({
  url: "https://example.com/",
  status: 200,
  setCookies: [],
  html: '<p>Hello</p><a href="/legal">Privacy</a>',
  plainHttp: { reached: true, finalUrl: "https://example.com/" },
  certificate: { validTo: days(60), error: null },
  missing: { status: 404, body: "Not found" },
  securityTxt: { status: 200, body: "Contact: mailto:a@example.com\nExpires: 2027-06-01T00:00:00Z\n" },
  ...change,
  headers: new Headers({
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
    ...change.headers,
  }),
});
const outcome = (check: CheckId, seen: Seen) => runChecks(seen, now).find((r) => r.check === check);

it("runs every check once, and a good site passes", () => {
  const results = runChecks(good(), now);
  expect(results.map((r) => r.check).sort()).toEqual(Object.keys(CHECK_NAMES).sort());
  expect(results.filter((r) => r.outcome !== "pass").map((r) => r.check)).toEqual(["cookies"]);
});

describe.each<[CheckId, string, Seen, "pass" | "fail" | "skip", RegExp]>([
  [
    "https-redirect",
    "http shows a page",
    good({ plainHttp: { reached: true, finalUrl: "http://example.com/" } }),
    "fail",
    /without redirecting/,
  ],
  [
    "https-redirect",
    "http is closed",
    good({ plainHttp: { reached: false, finalUrl: null } }),
    "pass",
    /doesn't answer/,
  ],
  [
    "certificate",
    "about to expire",
    good({ certificate: { validTo: days(9), error: null } }),
    "fail",
    /in 9 days/,
  ],
  [
    "certificate",
    "expired",
    good({ certificate: { validTo: days(-2), error: null } }),
    "fail",
    /expired 2 days ago/,
  ],
  [
    "certificate",
    "self-signed",
    good({ certificate: { validTo: days(60), error: "DEPTH_ZERO" } }),
    "fail",
    /not trusted/,
  ],
  ["certificate", "not https", good({ certificate: null }), "skip", /not reached/],
  [
    "hsts",
    "a day",
    good({ headers: { "strict-transport-security": "max-age=86400" } }),
    "fail",
    /only 1 days/,
  ],
  ["hsts", "missing", good({ headers: { "strict-transport-security": "" } }), "fail", /not set/],
  [
    "csp",
    "inline scripts",
    good({ headers: { "content-security-policy": "script-src 'self' 'unsafe-inline'" } }),
    "fail",
    /any inline script/,
  ],
  [
    "csp",
    "inline with a nonce",
    good({ headers: { "content-security-policy": "script-src 'nonce-abc' 'unsafe-inline'" } }),
    "pass",
    /limits scripts/,
  ],
  [
    "csp",
    "any https host",
    good({ headers: { "content-security-policy": "default-src https:" } }),
    "fail",
    /from anywhere/,
  ],
  [
    "csp",
    "strict-dynamic beside https:",
    good({ headers: { "content-security-policy": "script-src 'nonce-a' 'strict-dynamic' https:" } }),
    "pass",
    /limits/,
  ],
  [
    "csp",
    "only styles",
    good({ headers: { "content-security-policy": "style-src 'self'" } }),
    "fail",
    /doesn't limit scripts/,
  ],
  [
    "csp",
    "report only",
    good({
      headers: { "content-security-policy": "", "content-security-policy-report-only": "default-src 'self'" },
    }),
    "fail",
    /blocks nothing/,
  ],
  [
    "csp",
    "the first of two directives wins",
    good({ headers: { "content-security-policy": "script-src *; script-src 'self'" } }),
    "fail",
    /anywhere/,
  ],
  ["nosniff", "missing", good({ headers: { "x-content-type-options": "" } }), "fail", /not set/],
  [
    "framing",
    "missing",
    good({ headers: { "content-security-policy": "default-src 'self'" } }),
    "fail",
    /inside theirs/,
  ],
  [
    "framing",
    "older header",
    good({ headers: { "content-security-policy": "", "x-frame-options": "sameorigin" } }),
    "pass",
    /SAMEORIGIN/,
  ],
  [
    "framing",
    "everyone allowed",
    good({ headers: { "content-security-policy": "frame-ancestors *" } }),
    "fail",
    /every site/,
  ],
  [
    "referrer",
    "unsafe-url",
    good({ headers: { "referrer-policy": "no-referrer, unsafe-url" } }),
    "fail",
    /full addresses/,
  ],
  [
    "cookies",
    "session without HttpOnly",
    good({ setCookies: ["session=1; Secure; SameSite=Lax"] }),
    "fail",
    /session lacks HttpOnly/,
  ],
  [
    "cookies",
    "a setting that scripts may read",
    good({ setCookies: ["theme=dark; Secure; SameSite=Lax"] }),
    "pass",
    /All 1/,
  ],
  ["cookies", "no flags", good({ setCookies: ["theme=dark"] }), "fail", /theme lacks Secure, SameSite/],
  ["disclosure", "a version", good({ headers: { server: "nginx/1.18.0" } }), "fail", /nginx\/1\.18\.0/],
  ["disclosure", "only a name", good({ headers: { server: "cloudflare" } }), "pass", /No version/],
  ["not-found", "answers 200", good({ missing: { status: 200, body: "" } }), "fail", /200 instead of 404/],
  [
    "not-found",
    "Node trace",
    good({ missing: { status: 404, body: "at next (/app/router.js:12:5)" } }),
    "fail",
    /stack trace/,
  ],
  [
    "not-found",
    "Python trace",
    good({ missing: { status: 500, body: "Traceback (most recent call last):" } }),
    "fail",
    /stack trace/,
  ],
  [
    "privacy-link",
    "found by address",
    good({ html: '<a class="x" href="/privacy-policy">Legal</a>' }),
    "pass",
    /links/,
  ],
  [
    "privacy-link",
    "only mentioned",
    good({ html: `<p>We value your privacy</p>${"text ".repeat(60)}<a href="/a">About</a>` }),
    "fail",
    /No link/,
  ],
  [
    "privacy-link",
    "empty shell",
    good({ html: '<div id="root"></div><script src="/a.js"></script>' }),
    "skip",
    /doesn't run/,
  ],
  [
    "security-txt",
    "a home page answers for everything",
    good({ securityTxt: { status: 200, body: "<html>" } }),
    "fail",
    /no security\.txt/,
  ],
  [
    "security-txt",
    "expired",
    good({ securityTxt: { status: 200, body: "Contact: x\nExpires: 2020-01-01T00:00:00Z" } }),
    "fail",
    /has expired/,
  ],
  [
    "security-txt",
    "no date",
    good({ securityTxt: { status: 200, body: "Contact: x" } }),
    "fail",
    /no Expires/,
  ],
])("%s: %s", (check, _, seen, expected, detail) => {
  it(`is ${expected}`, () => {
    const result = outcome(check, seen);
    expect(result?.outcome).toBe(expected);
    expect(result?.detail).toMatch(detail);
  });
});
