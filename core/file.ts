import { z } from "zod";
import type { Assessment } from "./assess.ts";
import { ITEMS, TRAITS, type Trait } from "./checklist.ts";
import { ScanFile } from "./scan.ts";

const Saved = z.object({
  tool: z.literal("preflight"),
  version: z.literal(1),
  name: z.string().max(200),
  traits: z.array(z.enum(Object.keys(TRAITS) as [Trait, ...Trait[]])),
  responses: z.record(
    z.string(),
    z.object({ answer: z.enum(["yes", "no", "skip"]).optional(), note: z.string().max(2_000).optional() }),
  ),
  scan: ScanFile.nullable(),
});

export const serialise = (a: Assessment) => JSON.stringify({ tool: "preflight", version: 1, ...a }, null, 2);

export type Opened = { kind: "assessment"; assessment: Assessment } | { kind: "scan"; scan: ScanFile };

/** Opens a saved checklist or a scan result. Throws an Error with a message meant for the person. */
export function open(content: string): Opened {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    throw new Error("This file is not JSON. Choose a saved checklist or a scan result");
  }
  const tool = typeof raw === "object" && raw !== null && "tool" in raw ? raw.tool : null;
  if (tool === "preflight-scan") {
    const scan = ScanFile.safeParse(raw);
    if (scan.success) return { kind: "scan", scan: scan.data };
  } else if (tool === "preflight") {
    const saved = Saved.safeParse(raw);
    if (saved.success) {
      const known = new Set(ITEMS.map((i) => i.id));
      const { name, traits, responses, scan } = saved.data;
      // The list can change between versions. Answers to items that are gone are dropped.
      const kept = Object.fromEntries(Object.entries(responses).filter(([id]) => known.has(id)));
      return { kind: "assessment", assessment: { name, traits, responses: kept, scan } };
    }
  } else throw new Error("This file was not made by Preflight");
  throw new Error("This file is damaged, or was made by a newer version of Preflight");
}
