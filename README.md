# Preflight

A launch checklist for web apps that keeps what you say apart from what was tested.

[![CI](https://github.com/imran9945/preflight/actions/workflows/ci.yml/badge.svg)](https://github.com/imran9945/preflight/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2f353b)](LICENSE)

**[Open the checklist](https://imran9945.github.io/preflight/)**. No account, and nothing leaves your browser.

![A panel of eight lights, one red, and the verdict "Not ready" with 3 lines backed by a test and 18 that are only your word](docs/screenshots/overview.png)

## The problem

Launch checklists have a weakness: ticking a box is easier than doing the work. Ten ticks later there is a score, and the score looks like proof.

Preflight never mixes the two:

| It says                            | It means                                                  |
| ---------------------------------- | --------------------------------------------------------- |
| **Tested**                         | You said yes, and a scan from outside confirmed all of it |
| **You said yes**                   | Nobody has checked                                        |
| **You said yes, the scan says no** | One of you is wrong                                       |
| **Not done**, **No answer**        | What they say. No answer is never counted as a yes        |

![Lines of the checklist. One reads "You said yes, the scan says no", with the reason under it](docs/screenshots/lines.png)

A finished checklist still doesn't prove that an app is secure, and the app says so.

## What it does

- **38 lines in eight sections:** accounts, access, input, transport, privacy, payments, running it and recovery. Lines about payments, uploads or teams only show up if your app has them.
- **A way to prove yourself wrong.** Every line comes with something to try in a few minutes, such as "Copy a request as cURL, sign out, and run it again."
- **A verdict you can explain.** One failed line that should stop a launch means "Not ready", even with a score of 95.
- **No free passes.** Leaving a line out needs a reason, or it counts as unanswered.
- **A report** in Markdown for a pull request or a wiki, a file to share with your team, and a print view.

Most lines link to the matching [OWASP cheat sheet](https://cheatsheetseries.owasp.org/).

## Scan your site

You need Node 22 or newer.

```
git clone https://github.com/imran9945/preflight.git
cd preflight
npm ci
npm run scan -- https://your-site.com -o scan.json
```

Then choose **Open scan results** in the checklist.

```
FAIL  Content-Security-Policy
      Set, but allows any inline script
ok    Certificate is valid and not about to expire
      Valid for another 61 days
-     Cookies set before signing in
      No cookies before signing in, so there was nothing to look at
```

It looks at redirects, the certificate, security headers, cookie flags, error pages, the privacy link and `security.txt`. It makes only requests an ordinary visitor could make: it sends no attacks and guesses no hidden addresses. Even so, only scan sites that are yours or that you may scan. The exit code is 1 when something needs attention, so it works in CI.

Some results only cover part of a line. A link to a privacy notice doesn't show that the notice is true, so that line stays "You said yes" even when the scan passes.

## How the score works

A line that should stop a launch is worth 5 points, one to fix soon 2, and the rest 1. The score is the share you have, rounded down. It is there to show progress. The verdict comes from the lines themselves.

## How it fits together

```mermaid
flowchart LR
  L["core/checklist.ts<br>the lines"] --> A["core/assess.ts<br>verdict, score, basis"]
  S["scan/look.ts<br>makes the requests"] --> C["scan/checks.ts<br>judges what was seen"]
  C -->|scan.json| A
  P["your answers"] --> A
  A --> W["web app"]
  A --> M["Markdown report"]
```

The rules are plain functions with no network and no screen, which is why every scanner rule can be tested against a made-up site, down to a policy where `'unsafe-inline'` is harmless because a nonce sits beside it.

| Path                | What it holds                          |
| ------------------- | -------------------------------------- |
| `core/checklist.ts` | Every line, its reason and its proof   |
| `core/assess.ts`    | How answers and scans become a verdict |
| `scan/`             | The scanner                            |
| `web/`              | The app, in React                      |

## Develop

```
npm run dev                                          # http://localhost:5173
npm test                                             # rules, files, and a scan of a real local server
npx playwright install chromium && npm run e2e       # in a browser, with accessibility checks
```

`npm run build` writes a static site to `web/dist`. CI publishes it to GitHub Pages. There are no environment variables.

## Limits

- The scanner doesn't run JavaScript or sign in, so it can't see session cookies set after signing in.
- The app trusts the scan file you open. Someone could edit it.
- The list is a starting point for small teams, not a standard, and not legal advice.

## Contributing and licence

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems [privately](SECURITY.md). [MIT licence](LICENSE).

A personal project by [Muhammad Imran](https://github.com/imran9945).
