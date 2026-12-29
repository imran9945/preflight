import { useId, useState } from "react";
import { BASIS, type Answer, type Line, type Response } from "../../core/assess.ts";

const WEIGHTS = { stop: "Stops a launch", fix: "Fix soon", improve: "Nice to have" };
const ANSWERS: [Answer, string][] = [
  ["yes", "Yes"],
  ["no", "No"],
  ["skip", "Leave out"],
];

interface Props {
  line: Line;
  response: Response;
  onChange: (change: Response) => void;
}

export function ItemRow({ line, response, onChange }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { item, basis, evidence } = line;
  const needsReason = response.answer === "skip" && !response.note?.trim();
  const showNote = open || response.answer === "skip" || Boolean(response.note);
  return (
    <li id={`item-${item.id}`} data-basis={basis}>
      <div className="line">
        <h3>{item.challenge}</h3>
        <span className="dots" aria-hidden="true" />
        <p className="response">{item.response}</p>
      </div>
      <div className="answer">
        <div className="choices" role="radiogroup" aria-label={`${item.challenge}: ${item.response}`}>
          {ANSWERS.map(([value, name]) => (
            <label key={value}>
              <input
                type="radio"
                name={id}
                checked={response.answer === value}
                onChange={() => onChange({ answer: value })}
                // A second click on the chosen answer takes it back.
                onClick={() => response.answer === value && onChange({ answer: undefined })}
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
        <span className="stamp">{BASIS[basis]}</span>
        <span className="weight">{WEIGHTS[item.weight]}</span>
        <button
          type="button"
          className="more"
          aria-expanded={open}
          aria-controls={`${id}-more`}
          onClick={() => setOpen(!open)}
        >
          {open ? "Close" : "How to check"}
        </button>
      </div>
      {evidence.length > 0 && (
        <ul className="evidence">
          {evidence.map((e) => (
            <li key={e.detail} data-outcome={e.outcome}>
              <b>{{ pass: "Scan passed", fail: "Scan failed", skip: "Not scanned" }[e.outcome]}</b> {e.detail}
            </li>
          ))}
        </ul>
      )}
      <div id={`${id}-more`} hidden={!open} className="explain">
        <p>{item.why}</p>
        <p>
          <b>Try it:</b> {item.prove}
        </p>
        {item.source && (
          <p>
            <a href={item.source}>
              Read more at {new URL(item.source).hostname.replace("cheatsheetseries.", "")}
            </a>
          </p>
        )}
      </div>
      {showNote && (
        <label className="note">
          {response.answer === "skip"
            ? "Why doesn't this apply? It counts as unanswered until you say"
            : "What did you see, and where?"}
          <textarea
            rows={2}
            maxLength={2000}
            value={response.note ?? ""}
            aria-invalid={needsReason || undefined}
            onChange={(e) => onChange({ note: e.target.value })}
          />
        </label>
      )}
    </li>
  );
}
