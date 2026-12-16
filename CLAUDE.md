# CLAUDE.md: rules for working on this repo

Read `README.md` first, then `config/README.md`.

## What this repo is

A template for a Google Sheets + Apps Script email outreach engine. It is copied to a new repository per client
(GitHub "Use this template"). The code is the same for every client; each client's details live in `config/`.

## Where things go

- Anything specific to a client (names, domains, senders, templates, targeting, tone rules) goes in `config/`.
  Code in `apps-script/` must stay generic: it reads client values from `CLIENT_SETTINGS` (config/settings.js) and
  `PRESETS_` (config/presets.js), or from the sheet's own tabs. Do not hard-code a client's details in code.
- Pure rules with no Google calls live in `apps-script/Logic.js` so `tests/logic.test.js` can run them in Node: Do Not
  Contact matching, reply classification, email checks, skip dates, out-of-office dates, the daily budget, warm-up,
  follow-up reserve and send spreading, the bounce breaker, email patterns, domains, bounce codes, send days, segment
  matching, line scores and the company-window counts. Put new rules there as functions of plain values; the engine files read the sheet and
  settings, call them, and write the result back. Add a test for every new rule, with the expected value worked out by hand.
- `apps-script/*.js` share one global scope and are joined by `scripts/build.js` with config first. A new engine file
  must be added to the `FILES` list in `scripts/build.js` (`npm test` fails if one is missing).
- GitHub runs `npm test`, `npm run build` and a `sheet-template` drift check on every push (`.github/workflows/test.yml`).
  Keep it green.
- After changing code or config: `npm test` must pass, then `npm run build`. If tab columns or sample playbooks
  changed, run `npm run sheet-template` and commit the CSVs.
- Tab names and column lists are constants at the top of `apps-script/Config.js`. The sheet is read by header name,
  never by column number.

## Never

- Commit secrets (.env, API keys, passwords, OAuth tokens, `.clasprc.json`) or real contacts and exports. Sample
  rows are invented: `example.com` addresses, `(sample)` names.
- Make `.github/workflows/deploy.yml` run automatically (it must stay manual with a reviewer-approved environment), or put a
  token, Script ID or `.clasprc.json` in the repo. Deploy secrets live in GitHub secrets only.
- Run `clasp push`, or change a live sheet, its Apps Script, Gmail settings or Drive files, without asking the owner
  first. Pushing replaces the whole project. Never delete or overwrite live data or templates without their OK.
- Weaken a send safeguard to make something work: test mode default, held emails with leftover placeholders,
  daily budget and warm-up, one test email per guessed company, the bounce breaker, replies stopping follow-ups,
  the Do Not Contact check before every send, the footer and length checks, skip dates, the company limits.
- Skip, delete or loosen a test to get green.

## Working style

- Plain words, simple code, small commits with clear names, one change per commit.
- When the live sheet and the repo differ (settings, templates), the sheet is what is running: report the difference.
- Legal questions about email (CASL, CAN-SPAM, GDPR, privacy): flag them for a lawyer; do not decide them in code.
