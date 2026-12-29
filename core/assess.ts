import { ITEMS, SECTIONS, type Item, type Section, type Trait, type Weight } from "./checklist.ts";
import type { Outcome, ScanFile } from "./scan.ts";

export type Answer = "yes" | "no" | "skip";
export interface Response {
  answer?: Answer | undefined;
  /** What was seen, where, or who checked. Needed to leave an item out. */
  note?: string | undefined;
}
export interface Assessment {
  name: string;
  traits: Trait[];
  responses: Record<string, Response>;
  scan: ScanFile | null;
}

/**
 * Where an answer comes from. The whole point of the tool is that these are never mixed:
 * - `tested`: a scan saw it.
 * - `stated`: a person said so, and nothing has checked.
 * - `disputed`: a person said yes and a scan saw no.
 */
export type Basis = "tested" | "stated" | "disputed" | "failed" | "open" | "excluded";

export interface Line {
  item: Item;
  basis: Basis;
  note: string;
  /** Scan results for this item, in words. */
  evidence: { outcome: Outcome; detail: string }[];
}
export type Light = "red" | "amber" | "green" | "off";
export interface Result {
  lines: Line[];
  verdict: "not-ready" | "open" | "at-your-risk" | "clear";
  /** Everything that stands between here and a clear verdict, most serious first. */
  blockers: Line[];
  score: number;
  points: { got: number; of: number };
  tested: number;
  stated: number;
  sections: { section: Section; name: string; light: Light; done: number; of: number }[];
}

export const POINTS: Record<Weight, number> = { stop: 5, fix: 2, improve: 1 };

export const empty = (): Assessment => ({
  name: "",
  traits: ["accounts", "personal"],
  responses: {},
  scan: null,
});

export function assess(a: Assessment): Result {
  const lines = ITEMS.filter((item) => !item.when || a.traits.includes(item.when)).map((item) =>
    judge(item, a),
  );
  const counted = lines.filter((l) => l.basis !== "excluded");
  const good = (l: Line) => l.basis === "tested" || l.basis === "stated";
  const sum = (list: Line[]) => list.reduce((n, l) => n + POINTS[l.item.weight], 0);
  const points = { got: sum(counted.filter(good)), of: sum(counted) };

  const bad = counted.filter((l) => !good(l));
  const stops = bad.filter((l) => l.item.weight === "stop");
  // An unanswered item is not a "no", but it isn't a "yes" either.
  const verdict = stops.some((l) => l.basis !== "open")
    ? "not-ready"
    : stops.length > 0
      ? "open"
      : bad.some((l) => l.item.weight === "fix")
        ? "at-your-risk"
        : "clear";
  const order: Weight[] = ["stop", "fix", "improve"];
  const severity = (l: Line) => order.indexOf(l.item.weight) * 2 + (l.basis === "open" ? 1 : 0);

  return {
    lines,
    verdict,
    blockers: [...bad].sort((x, y) => severity(x) - severity(y)),
    // Rounded down, so that 100 means everything and not nearly everything.
    score: points.of === 0 ? 0 : Math.floor((points.got / points.of) * 100),
    points,
    tested: counted.filter((l) => l.basis === "tested").length,
    stated: counted.filter((l) => l.basis === "stated").length,
    sections: (Object.keys(SECTIONS) as Section[]).map((section) => {
      const own = counted.filter((l) => l.item.section === section);
      return {
        section,
        name: SECTIONS[section],
        light: light(own),
        done: own.filter(good).length,
        of: own.length,
      };
    }),
  };
}

function judge(item: Item, a: Assessment): Line {
  const { answer, note = "" } = a.responses[item.id] ?? {};
  const evidence = (item.checks ?? []).flatMap((check) => {
    const found = a.scan?.results.find((r) => r.check === check);
    return found ? [{ outcome: found.outcome, detail: found.detail }] : [];
  });
  const line = (basis: Basis): Line => ({ item, basis, note, evidence });
  const all = !item.partly && evidence.length > 0 && evidence.length === item.checks?.length;

  // Leaving an item out needs a reason. Otherwise it would be the easiest way to a good score.
  if (answer === "skip") return line(note.trim() ? "excluded" : "open");
  if (evidence.some((e) => e.outcome === "fail")) return line(answer === "yes" ? "disputed" : "failed");
  if (answer === "no") return line("failed");
  if (answer === "yes") return line(all && evidence.every((e) => e.outcome === "pass") ? "tested" : "stated");
  // A scan sees part of the picture from outside. A pass on its own doesn't answer for the person.
  return line("open");
}

function light(lines: Line[]): Light {
  if (lines.length === 0) return "off";
  const failing = lines.filter((l) => l.basis === "failed" || l.basis === "disputed");
  if (failing.some((l) => l.item.weight === "stop")) return "red";
  if (failing.length > 0 || lines.some((l) => l.basis === "open")) {
    return lines.every((l) => l.basis === "open") ? "off" : "amber";
  }
  return "green";
}

export const VERDICTS: Record<Result["verdict"], { title: string; text: string }> = {
  "not-ready": { title: "Not ready", text: "At least one item that should stop a launch is failing." },
  open: { title: "Not known yet", text: "Some items that should stop a launch have no answer." },
  "at-your-risk": {
    title: "Ready, with risks",
    text: "Nothing on this list should stop the launch. Set a date for what is left.",
  },
  clear: { title: "Checklist complete", text: "Every item is done or left out for a reason." },
};

export const BASIS: Record<Basis, string> = {
  tested: "Tested",
  stated: "You said yes",
  disputed: "You said yes, the scan says no",
  failed: "Not done",
  open: "No answer",
  excluded: "Left out",
};
