import { assess, BASIS, POINTS, VERDICTS, type Assessment, type Line } from "./assess.ts";
import { SECTIONS, type Section } from "./checklist.ts";

const NOTICE =
  "This is a self-assessment. “You said yes” means nobody has checked. “Tested” means a scan looked from the outside, once. Neither one proves that the app is secure.";

/** The report as Markdown, ready for a pull request, a wiki or an investor's question. */
export function markdown(a: Assessment, today: string): string {
  const r = assess(a);
  const out = [
    `# Launch checklist: ${text(a.name || "Untitled app")}`,
    "",
    `**${VERDICTS[r.verdict].title}.** ${VERDICTS[r.verdict].text}`,
    "",
    `- Date: ${today}`,
    `- Score: ${r.score} of 100 (${r.points.got} of ${r.points.of} points. An item is worth ${POINTS.stop}, ${POINTS.fix} or ${POINTS.improve})`,
    `- Backed by a test: ${r.tested}. Stated only: ${r.stated}.`,
    a.scan ? `- Scan: ${text(a.scan.target)}, ${a.scan.at.slice(0, 10)}` : "- Scan: none",
    "",
    `> ${NOTICE}`,
  ];
  if (r.blockers.length > 0) {
    out.push("", "## Still to do", "", ...r.blockers.map((l) => `- [ ] ${row(l)}`));
  }
  for (const section of Object.keys(SECTIONS) as Section[]) {
    const lines = r.lines.filter((l) => l.item.section === section);
    if (lines.length === 0) continue;
    out.push("", `## ${SECTIONS[section]}`, "", "| Item | Status | Note |", "|---|---|---|");
    for (const l of lines) {
      const notes = [l.note, ...l.evidence.map((e) => `Scan: ${e.detail}`)].filter(Boolean).join(". ");
      out.push(
        `| ${text(l.item.challenge)}: ${text(l.item.response)} | ${BASIS[l.basis]} | ${text(notes)} |`,
      );
    }
  }
  return out.join("\n") + "\n";
}

const row = (l: Line) =>
  `${text(l.item.challenge)}: ${text(l.item.response)} (${BASIS[l.basis].toLowerCase()})`;
/** Notes are free text, so keep them from breaking the table or adding markup. */
const text = (s: string) => s.replace(/\s+/g, " ").replace(/([\\|<>`*_[\]])/g, "\\$1");
