import { describe, expect, it } from "vitest";
import { assess, empty, type Assessment, type Answer } from "../core/assess.ts";
import { ITEMS, SECTIONS, TRAITS, type CheckId, type Trait } from "../core/checklist.ts";
import { open, serialise } from "../core/file.ts";
import { markdown } from "../core/report.ts";
import { CHECK_NAMES, type Outcome, type ScanFile } from "../core/scan.ts";

const everything = Object.keys(TRAITS) as Trait[];
const scan = (results: Partial<Record<CheckId, Outcome>>): ScanFile => ({
  tool: "preflight-scan",
  version: 1,
  target: "https://example.com/",
  at: "2026-12-30T10:00:00.000Z",
  results: Object.entries(results).map(([check, outcome]) => ({
    check,
    outcome,
    detail: `${check} ${outcome}`,
  })),
});
const answered = (answer: Answer, change: Partial<Assessment> = {}): Assessment => ({
  ...empty(),
  traits: everything,
  responses: Object.fromEntries(ITEMS.map((i) => [i.id, { answer }])),
  ...change,
});
const line = (a: Assessment, id: string) => assess(a).lines.find((l) => l.item.id === id);

describe("the checklist", () => {
  it("has unique ids, and every section and scanner check is used", () => {
    expect(new Set(ITEMS.map((i) => i.id)).size).toBe(ITEMS.length);
    expect(new Set(ITEMS.map((i) => i.section))).toEqual(new Set(Object.keys(SECTIONS)));
    expect(new Set(ITEMS.flatMap((i) => i.checks ?? []))).toEqual(new Set(Object.keys(CHECK_NAMES)));
  });
});

describe("verdict", () => {
  it("is unknown at the start, not a failure and not a pass", () => {
    expect(assess(empty())).toMatchObject({ verdict: "open", score: 0, tested: 0, stated: 0 });
  });

  it("is complete when everything is done, but calls it stated, not tested", () => {
    const r = assess(answered("yes"));
    expect(r).toMatchObject({ verdict: "clear", score: 100, tested: 0, stated: ITEMS.length });
  });

  it("is not ready when a single stop item fails, however high the score", () => {
    const a = answered("yes");
    a.responses["restore"] = { answer: "no" };
    const r = assess(a);
    expect(r.score).toBeGreaterThan(90);
    expect(r.verdict).toBe("not-ready");
    expect(r.blockers.map((l) => l.item.id)).toEqual(["restore"]);
  });

  it("is ready with risks when only smaller items are left", () => {
    const a = answered("yes");
    a.responses["rollback"] = { answer: "no" };
    expect(assess(a).verdict).toBe("at-your-risk");
    delete a.responses["rollback"];
    expect(assess(a).verdict).toBe("at-your-risk");
  });

  it("puts failures before gaps, and stop items before the rest", () => {
    const a = answered("yes");
    a.responses["rollback"] = { answer: "no" };
    a.responses["sql"] = {};
    a.responses["backup"] = { answer: "no" };
    expect(assess(a).blockers.map((l) => l.item.id)).toEqual(["backup", "sql", "rollback"]);
  });

  it("never rounds up to 100", () => {
    const a = answered("yes");
    a.responses["security-contact"] = { answer: "no" };
    expect(assess(a).score).toBe(99);
  });
});

describe("stated and tested are kept apart", () => {
  const yes = (id: string, s: ScanFile | null) => ({
    ...empty(),
    responses: { [id]: { answer: "yes" as const } },
    scan: s,
  });

  it("needs every check to pass before it says tested", () => {
    const all = { "https-redirect": "pass", certificate: "pass" } as const;
    expect(line(yes("https", scan(all)), "https")?.basis).toBe("tested");
    expect(line(yes("https", scan({ "https-redirect": "pass" })), "https")?.basis).toBe("stated");
    expect(line(yes("https", scan({ ...all, certificate: "skip" })), "https")?.basis).toBe("stated");
    expect(line(yes("https", null), "https")?.basis).toBe("stated");
  });

  it("shows when the scan disagrees with you, and counts it as failing", () => {
    const a = yes("hsts", scan({ hsts: "fail" }));
    expect(line(a, "hsts")?.basis).toBe("disputed");
    expect(assess(a).points.got).toBe(0);
  });

  it("doesn't call something tested when a scan sees only part of it", () => {
    expect(line(yes("privacy-page", scan({ "privacy-link": "pass" })), "privacy-page")?.basis).toBe("stated");
    expect(line(yes("privacy-page", scan({ "privacy-link": "fail" })), "privacy-page")?.basis).toBe(
      "disputed",
    );
  });

  it("doesn't answer for you when a scan passes", () => {
    expect(line({ ...empty(), scan: scan({ hsts: "pass" }) }, "hsts")?.basis).toBe("open");
  });
});

describe("leaving things out", () => {
  it("needs a reason", () => {
    expect(line(answered("skip"), "sql")?.basis).toBe("open");
    const a = { ...empty(), responses: { sql: { answer: "skip" as const, note: "No database" } } };
    expect(line(a, "sql")?.basis).toBe("excluded");
    expect(assess(a).points.of).toBe(assess(empty()).points.of - 5);
  });

  it("doesn't ask about payments when the app takes none", () => {
    expect(line(empty(), "card-data")).toBeUndefined();
    const lights = assess(empty()).sections;
    expect(lights.find((s) => s.section === "payments")).toMatchObject({ light: "off", of: 0 });
  });
});

describe("panel lights", () => {
  const light = (responses: Assessment["responses"]) =>
    assess({ ...empty(), responses }).sections.find((s) => s.section === "recovery")?.light;
  const all = (answer: Answer) =>
    Object.fromEntries(["backup", "restore", "rollback", "breach-plan"].map((id) => [id, { answer }]));

  it.each([
    [{}, "off"],
    [{ backup: { answer: "yes" as const } }, "amber"],
    [all("yes"), "green"],
    [{ ...all("yes"), rollback: { answer: "no" as const } }, "amber"],
    [{ ...all("yes"), backup: { answer: "no" as const } }, "red"],
  ])("%j is %s", (responses, expected) => expect(light(responses)).toBe(expected));
});

describe("files", () => {
  it("opens what it saved", () => {
    const a = answered("yes", { name: "Shop", scan: scan({ hsts: "pass" }) });
    a.responses["sql"] = { answer: "skip", note: "No database" };
    expect(open(serialise(a))).toEqual({ kind: "assessment", assessment: a });
  });

  it("knows a scan from a checklist, and drops answers to items that no longer exist", () => {
    expect(open(JSON.stringify(scan({ hsts: "pass" }))).kind).toBe("scan");
    const old = { ...answered("yes"), responses: { "old-item": { answer: "yes" as const } } };
    expect(open(serialise(old))).toMatchObject({ assessment: { responses: {} } });
  });

  it.each([
    ["not json", /not JSON/],
    ["[]", /not made by Preflight/],
    ['{"tool":"other"}', /not made by Preflight/],
    ['{"tool":"preflight","version":2}', /damaged/],
    ['{"tool":"preflight-scan","version":1,"target":"javascript:alert(1)","at":"x","results":[]}', /damaged/],
  ])("explains %s", (content, message) => expect(() => open(content)).toThrow(message));
});

describe("report", () => {
  it("says what it is, lists what is left, and keeps notes from breaking the table", () => {
    const a = answered("yes", { name: "Shop | <b>", scan: scan({ hsts: "fail" }) });
    a.responses["backup"] = { answer: "no", note: "Asked | the host\nno reply" };
    const md = markdown(a, "2026-12-30");
    expect(md).toContain("# Launch checklist: Shop \\| \\<b\\>");
    expect(md).toContain("**Not ready.**");
    expect(md).toContain("Neither one proves that the app is secure");
    expect(md).toContain("- [ ] Backups: Automatic, and stored away from the server (not done)");
    expect(md).toContain("| Not done | Asked \\| the host no reply |");
    expect(md).toContain("You said yes, the scan says no | Scan: hsts fail |");
    for (const row of md.split("\n").filter((l) => l.startsWith("| "))) {
      expect(row.replaceAll("\\|", "").split("|")).toHaveLength(5);
    }
  });

  it("doesn't mention a scan that wasn't run", () => {
    expect(markdown(empty(), "2026-12-30")).toContain("- Scan: none");
  });
});
