import { empty, type Assessment } from "../../core/assess.ts";
import { open, serialise } from "../../core/file.ts";

const KEY = "preflight";

/** Browser storage can be turned off or hold something old, so every use may fail and none may break the page. */
export function load(): Assessment {
  try {
    const saved = localStorage.getItem(KEY);
    const opened = saved ? open(saved) : null;
    if (opened?.kind === "assessment") return opened.assessment;
  } catch {
    // Start with an empty checklist.
  }
  return empty();
}

export function save(assessment: Assessment): boolean {
  try {
    localStorage.setItem(KEY, serialise(assessment));
    return true;
  } catch {
    return false;
  }
}
