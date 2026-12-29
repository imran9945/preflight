# Contributing

Bug reports and small, focused pull requests are welcome. For anything larger, open an issue first so we can agree on the approach.

## Set up

```
npm ci
npm run dev
```

## Before you open a pull request

```
npm run lint
npm run typecheck
npm test
npm run e2e
```

CI runs the same commands. A bug fix should come with a test that fails without it.

## Changing the checklist

Every line is in `core/checklist.ts`. A new one needs a reason it matters, and a way to prove the answer wrong in a few minutes. If it can't be checked, it doesn't belong here.

Only mark a line as covered by a scan when the scan really settles it. Otherwise set `partly`.
