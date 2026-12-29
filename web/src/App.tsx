import { useMemo, useRef, useState } from "react";
import { assess, empty, VERDICTS, type Assessment, type Response, type Result } from "../../core/assess.ts";
import { TRAITS, type Trait } from "../../core/checklist.ts";
import { open, serialise } from "../../core/file.ts";
import { markdown } from "../../core/report.ts";
import { ItemRow } from "./ItemRow.tsx";
import { load, save } from "./store.ts";

export function App() {
  const [{ data, saved }, setState] = useState(() => ({ data: load(), saved: true }));
  const [message, setMessage] = useState("");
  const result = useMemo(() => assess(data), [data]);
  const file = useRef<HTMLInputElement>(null);

  const setData = (next: Assessment | ((old: Assessment) => Assessment)) =>
    setState((old) => {
      const changed = typeof next === "function" ? next(old.data) : next;
      return { data: changed, saved: save(changed) };
    });

  const respond = (id: string, change: Response) =>
    setData((old) => ({
      ...old,
      responses: { ...old.responses, [id]: { ...old.responses[id], ...change } },
    }));

  async function openFile(chosen: File | undefined) {
    if (!chosen) return;
    try {
      const opened = open(await chosen.text());
      if (opened.kind === "scan") {
        setData((old) => ({ ...old, scan: opened.scan }));
        setMessage(`Added the scan of ${opened.scan.target}`);
      } else {
        setData(opened.assessment);
        setMessage(`Opened ${opened.assessment.name || "the checklist"}`);
      }
    } catch (error) {
      setMessage((error as Error).message);
    }
  }
  const today = new Date().toLocaleDateString("en-CA");
  const fileName = (data.name || "launch").toLowerCase().replace(/[^a-z0-9]+/g, "-");

  return (
    <>
      <header>
        <div className="wrap head">
          <div>
            <h1>Is it ready to launch?</h1>
            <p>
              Answer each line out loud. Preflight keeps what you say apart from what was tested, and shows
              which is which.
            </p>
            <label className="name">
              App name
              <input
                value={data.name}
                maxLength={200}
                onChange={(e) => setData({ ...data, name: e.target.value })}
              />
            </label>
          </div>
          <Panel result={result} />
        </div>
      </header>

      <main className="wrap">
        <Verdict result={result} data={data} />

        <section className="setup">
          <fieldset>
            <legend>What does your app do?</legend>
            {(Object.keys(TRAITS) as Trait[]).map((trait) => (
              <label key={trait}>
                <input
                  type="checkbox"
                  checked={data.traits.includes(trait)}
                  onChange={(e) =>
                    setData({
                      ...data,
                      traits: e.target.checked
                        ? [...data.traits, trait]
                        : data.traits.filter((t) => t !== trait),
                    })
                  }
                />
                {TRAITS[trait]}
              </label>
            ))}
            <p>Lines that don't apply are left out.</p>
          </fieldset>
          <ScanBox
            data={data}
            onOpen={() => file.current?.click()}
            onRemove={() => setData({ ...data, scan: null })}
          />
        </section>

        {result.sections
          .filter((s) => result.lines.some((l) => l.item.section === s.section))
          .map((s) => (
            <section key={s.section} id={s.section} className="card" aria-labelledby={`${s.section}-title`}>
              <h2 id={`${s.section}-title`}>
                {s.name}
                <span>
                  {s.done} of {s.of} done
                </span>
              </h2>
              <ol>
                {result.lines
                  .filter((l) => l.item.section === s.section)
                  .map((line) => (
                    <ItemRow
                      key={line.item.id}
                      line={line}
                      response={data.responses[line.item.id] ?? {}}
                      onChange={(change) => respond(line.item.id, change)}
                    />
                  ))}
              </ol>
            </section>
          ))}

        <section className="keep">
          <h2>Keep it</h2>
          <p>
            {saved
              ? "Your answers are saved in this browser and are not sent anywhere."
              : "This browser doesn't allow saving, so save a file before you close the page."}
          </p>
          <div className="buttons">
            <button type="button" onClick={() => download(`${fileName}-checklist.md`, markdown(data, today))}>
              Download the report
            </button>
            <button
              type="button"
              className="plain"
              onClick={() => download(`${fileName}.json`, serialise(data))}
            >
              Save the checklist
            </button>
            <button type="button" className="plain" onClick={() => file.current?.click()}>
              Open a file
            </button>
            <button type="button" className="plain" onClick={() => window.print()}>
              Print
            </button>
            <StartOver onConfirm={() => setData(empty())} />
          </div>
          <p role="status" className="status">
            {message}
          </p>
        </section>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Open a file"
          onChange={(e) => {
            void openFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </main>
      <footer className="wrap">
        <p>
          A finished checklist doesn't prove that an app is secure, and this isn't legal advice. For anything
          that handles money or health, have someone independent look too.{" "}
          <a href="https://github.com/imran9945/preflight">See the code</a>
        </p>
      </footer>
    </>
  );
}

const LIGHTS = { red: "failing", amber: "not finished", green: "done", off: "not started" };

/** Like the warning panel in a cockpit: one light for each system, read at a glance. */
function Panel({ result }: { result: Result }) {
  return (
    <nav className="panel" aria-label="Sections">
      {result.sections.map((s) => (
        <a key={s.section} href={`#${s.section}`} data-light={s.of === 0 ? "none" : s.light}>
          <span>
            {s.name}
            <span className="hidden">, {s.of === 0 ? "not needed" : LIGHTS[s.light]}</span>
          </span>
          <small>{s.of === 0 ? "n/a" : `${s.done}/${s.of}`}</small>
        </a>
      ))}
    </nav>
  );
}
function Verdict({ result, data }: { result: Result; data: Assessment }) {
  const { title, text } = VERDICTS[result.verdict];
  const total = result.lines.filter((l) => l.basis !== "excluded").length;
  const next = result.blockers.slice(0, 3);
  return (
    <section className="verdict" data-verdict={result.verdict} aria-live="polite">
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
        {next.length > 0 && (
          <ul>
            {next.map((l) => (
              <li key={l.item.id}>
                <a href={`#item-${l.item.id}`}>{l.item.challenge}</a>
              </li>
            ))}
            {result.blockers.length > 3 && <li>and {result.blockers.length - 3} more</li>}
          </ul>
        )}
      </div>
      <div className="numbers">
        <div className="basis" aria-hidden="true">
          <i className="tested" style={{ flexGrow: result.tested }} />
          <i className="stated" style={{ flexGrow: result.stated }} />
          <i style={{ flexGrow: total - result.tested - result.stated }} />
        </div>
        <dl>
          <div>
            <dt>
              <i className="tested" /> Backed by a test
            </dt>
            <dd>{result.tested}</dd>
          </div>
          <div>
            <dt>
              <i className="stated" /> Only your word
            </dt>
            <dd>{result.stated}</dd>
          </div>
          <div>
            <dt>
              <i /> Not done or no answer
            </dt>
            <dd>{total - result.tested - result.stated}</dd>
          </div>
        </dl>
        <details>
          <summary>Score: {result.score} of 100</summary>
          <p>
            {result.points.got} of {result.points.of} points. A line that should stop a launch is worth 5, one
            to fix soon 2, and the rest 1. The score never decides the verdict: one failed stop line means not
            ready, even at 95.
          </p>
        </details>
        {data.scan && (
          <p className="scan-date">Scan of {new Date(data.scan.at).toLocaleDateString("en-GB")}</p>
        )}
      </div>
    </section>
  );
}

function ScanBox({ data, onOpen, onRemove }: { data: Assessment; onOpen: () => void; onRemove: () => void }) {
  if (data.scan) {
    const failed = data.scan.results.filter((r) => r.outcome === "fail").length;
    return (
      <div className="scan">
        <h2>Scan added</h2>
        <p>
          {data.scan.target} on {new Date(data.scan.at).toLocaleString("en-GB")}. {failed} of{" "}
          {data.scan.results.length} checks need attention. The results are next to the lines they belong to.
        </p>
        <div className="buttons">
          <button type="button" onClick={onOpen}>
            Open a newer scan
          </button>
          <button type="button" className="plain" onClick={onRemove}>
            Remove it
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="scan">
      <h2>Back it up with a scan</h2>
      <p>
        Some lines can be checked from outside. Run this for a site that is yours, then open the file it
        saves.
      </p>
      <pre>
        <code>
          npm run scan -- https://your-site.com{"\n"}
          {"  "}-o scan.json
        </code>
      </pre>
      <div className="buttons">
        <button type="button" onClick={onOpen}>
          Open scan results
        </button>
        <a href="https://github.com/imran9945/preflight#scan-your-site">How to get the scanner</a>
      </div>
    </div>
  );
}

/** Asks once more in place, because there is no way back. */
function StartOver({ onConfirm }: { onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="plain" onClick={() => setAsking(true)}>
        Start over
      </button>
    );
  }
  return (
    <button
      type="button"
      className="danger"
      onBlur={() => setAsking(false)}
      onClick={() => {
        onConfirm();
        setAsking(false);
      }}
    >
      Delete all answers
    </button>
  );
}

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
