import type { CheckResult } from "../core/scan.ts";

/** What was seen on the site. Kept apart from the network, so that every rule can be tested without one. */
export interface Seen {
  /** Final address after redirects. */
  url: string;
  status: number;
  headers: Headers;
  setCookies: string[];
  html: string;
  plainHttp: { reached: boolean; finalUrl: string | null };
  certificate: { validTo: Date; error: string | null } | null;
  missing: { status: number; body: string } | null;
  securityTxt: { status: number; body: string } | null;
}

const SIX_MONTHS = 15_552_000;
const DAY = 86_400_000;

export function runChecks(seen: Seen, now = new Date()): CheckResult[] {
  const h = (name: string) => seen.headers.get(name)?.trim() ?? "";
  const pass = (check: CheckResult["check"], detail: string): CheckResult => ({
    check,
    outcome: "pass",
    detail,
  });
  const fail = (check: CheckResult["check"], detail: string): CheckResult => ({
    check,
    outcome: "fail",
    detail,
  });
  const skip = (check: CheckResult["check"], detail: string): CheckResult => ({
    check,
    outcome: "skip",
    detail,
  });
  const https = seen.url.startsWith("https:");
  const csp = parsePolicy(h("content-security-policy"));

  const results: CheckResult[] = [];
  results.push(
    !seen.plainHttp.reached
      ? https
        ? pass("https-redirect", "Plain http doesn't answer at all")
        : skip("https-redirect", "Plain http could not be reached")
      : seen.plainHttp.finalUrl?.startsWith("https:")
        ? pass("https-redirect", "Plain http is redirected to https")
        : fail("https-redirect", "Plain http shows a page without redirecting"),
  );

  if (!seen.certificate) results.push(skip("certificate", "The site was not reached over https"));
  else if (seen.certificate.error)
    results.push(fail("certificate", `The certificate is not trusted: ${seen.certificate.error}`));
  else {
    const days = Math.floor((seen.certificate.validTo.getTime() - now.getTime()) / DAY);
    // Automatic renewal normally happens with 30 days left. Under 14 suggests that it has stopped working.
    if (days < 0) results.push(fail("certificate", `The certificate expired ${-days} days ago`));
    else if (days < 14) results.push(fail("certificate", `The certificate expires in ${days} days`));
    else results.push(pass("certificate", `Valid for another ${days} days`));
  }

  const age = Number(/max-age\s*=\s*"?(\d+)/i.exec(h("strict-transport-security"))?.[1] ?? NaN);
  if (!https) results.push(skip("hsts", "Only counts over https"));
  else if (Number.isNaN(age)) results.push(fail("hsts", "Strict-Transport-Security is not set"));
  else if (age < SIX_MONTHS) results.push(fail("hsts", `Set for only ${Math.round(age / 86_400)} days`));
  else results.push(pass("hsts", `Set for ${Math.round(age / 86_400)} days`));

  const scripts = csp.get("script-src") ?? csp.get("default-src");
  if (csp.size === 0) {
    results.push(
      fail(
        "csp",
        h("content-security-policy-report-only") ? "In report-only mode, so it blocks nothing" : "Not set",
      ),
    );
  } else if (!scripts) results.push(fail("csp", "Set, but it doesn't limit scripts"));
  else {
    // A nonce or hash makes modern browsers ignore 'unsafe-inline', so it is harmless beside one.
    const strict = scripts.some((s) => /^'(nonce-|sha(256|384|512)-)/i.test(s));
    const inline = scripts.includes("'unsafe-inline'") && !strict;
    const anywhere =
      scripts.some((s) => ["*", "http:", "https:", "data:"].includes(s)) &&
      !scripts.includes("'strict-dynamic'");
    if (inline || anywhere) {
      results.push(fail("csp", `Set, but allows ${inline ? "any inline script" : "scripts from anywhere"}`));
    } else results.push(pass("csp", "Set, and it limits scripts"));
  }

  results.push(
    h("x-content-type-options").toLowerCase() === "nosniff"
      ? pass("nosniff", "X-Content-Type-Options is nosniff")
      : fail("nosniff", "X-Content-Type-Options is not set to nosniff"),
  );

  const ancestors = csp.get("frame-ancestors");
  const frame = h("x-frame-options").toUpperCase();
  if (ancestors) {
    results.push(
      ancestors.includes("*")
        ? fail("framing", "frame-ancestors allows every site")
        : pass("framing", "Limited by frame-ancestors"),
    );
  } else if (frame === "DENY" || frame === "SAMEORIGIN")
    results.push(pass("framing", `X-Frame-Options is ${frame}`));
  else results.push(fail("framing", "Other sites can show this page inside theirs"));

  // The last policy a browser understands wins.
  const referrer = h("referrer-policy").toLowerCase().split(",").at(-1)?.trim() ?? "";
  if (referrer === "unsafe-url")
    results.push(fail("referrer", "Referrer-Policy sends full addresses to every site"));
  else if (!referrer)
    results.push(
      pass("referrer", "Not set. Browsers default to strict-origin-when-cross-origin, which is fine"),
    );
  else results.push(pass("referrer", `Referrer-Policy is ${referrer}`));

  results.push(cookies(seen.setCookies, pass, fail, skip));

  const versions = ["server", "x-powered-by", "x-aspnet-version"]
    .map((n) => h(n))
    .filter((v) => /\d+\.\d+/.test(v));
  results.push(
    versions.length > 0
      ? fail("disclosure", `Headers name exact versions: ${versions.join(", ")}`)
      : pass("disclosure", "No version numbers in headers"),
  );

  if (!seen.missing) results.push(skip("not-found", "The test page could not be requested"));
  else if (TRACE.test(seen.missing.body))
    results.push(fail("not-found", "The error page shows a stack trace"));
  else if (seen.missing.status < 400) {
    results.push(
      fail("not-found", `A page that doesn't exist answers ${seen.missing.status} instead of 404`),
    );
  } else
    results.push(
      pass("not-found", `A page that doesn't exist answers ${seen.missing.status} with no stack trace`),
    );

  if (/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*privacy|<a\b[^>]*href=["'][^"']*privacy/i.test(seen.html)) {
    results.push(pass("privacy-link", "The front page links to a privacy notice"));
  } else if (/<script/i.test(seen.html) && textLength(seen.html) < 200) {
    results.push(skip("privacy-link", "The page is built by JavaScript, which this scan doesn't run"));
  } else results.push(fail("privacy-link", "No link to a privacy notice on the front page"));

  const txt = seen.securityTxt;
  if (!txt) results.push(skip("security-txt", "Could not be requested"));
  else if (txt.status !== 200 || !/^contact:/im.test(txt.body))
    results.push(fail("security-txt", "There is no security.txt with a contact"));
  else {
    const expires = Date.parse(/^expires:\s*(.+)$/im.exec(txt.body)?.[1]?.trim() ?? "");
    if (Number.isNaN(expires))
      results.push(fail("security-txt", "security.txt has no Expires line, which the standard requires"));
    else if (expires < now.getTime()) results.push(fail("security-txt", "security.txt has expired"));
    else results.push(pass("security-txt", "security.txt has a contact and hasn't expired"));
  }
  return results;
}

const TRACE =
  /(\bat [\w.$<>]+ \([^)]*:\d+:\d+\)|Traceback \(most recent call last\)|\bat [\w.$]+\([\w]+\.java:\d+\)|Stack trace:|in \/[\w/.-]+\.php on line \d+)/;

type Make = (check: "cookies", detail: string) => CheckResult;

function cookies(list: string[], pass: Make, fail: Make, skip: Make): CheckResult {
  if (list.length === 0)
    return skip("cookies", "No cookies before signing in, so there was nothing to look at");
  const problems = list.flatMap((cookie) => {
    const [pair = "", ...rest] = cookie.split(";").map((p) => p.trim());
    const flags = new Set(rest.map((r) => r.split("=")[0]?.toLowerCase()));
    const missing = [
      flags.has("secure") ? "" : "Secure",
      // Some cookies are meant to be read by scripts, so HttpOnly only matters for ones that look like a session.
      flags.has("httponly") || !/sess|auth|token|sid\b/i.test(pair.split("=")[0] ?? "") ? "" : "HttpOnly",
      flags.has("samesite") ? "" : "SameSite",
    ].filter(Boolean);
    return missing.length ? [`${pair.split("=")[0]} lacks ${missing.join(", ")}`] : [];
  });
  return problems.length
    ? fail("cookies", problems.join(". "))
    : pass("cookies", `All ${list.length} have the right flags`);
}

function parsePolicy(header: string): Map<string, string[]> {
  const policy = new Map<string, string[]>();
  for (const part of header.split(";")) {
    const [name, ...values] = part.trim().split(/\s+/);
    // Browsers use the first of two directives with the same name.
    if (name && !policy.has(name.toLowerCase()))
      policy.set(
        name.toLowerCase(),
        values.map((v) => v.toLowerCase()),
      );
  }
  return policy;
}

const textLength = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim().length;
