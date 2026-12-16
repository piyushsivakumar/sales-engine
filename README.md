# Sales engine (template)

A cold-email outreach engine that runs inside a Google Sheet. You paste in contacts; it researches them, writes a
short personal line for each (with AI), builds the email from your own blocks, and sends in small batches from your
Gmail inside Google's limits. It follows up in the same thread and stops the moment someone replies.

This repository is a **template**. The code is the same for every client. Everything a client changes (sender,
email wording, targeting, tone rules) lives in `config/`.

> Using this for a client? Click **Use this template** on GitHub to make their own repository, then follow
> "Set up for a new client" below.

## What is where

| Folder | What |
|---|---|
| `config/` | **Start here.** Sender, goal, subject, follow-up text, tone rules (`settings.js`) and the starting playbooks: email blocks, segments, research recipe (`presets.js`). Plain-words guide in `config/README.md`. |
| `apps-script/` | The engine (generic; do not put client details here). One file per job: `Setup.js` builds the tabs, `Send.js` sends, `Compose.js` builds emails, `Emails.js` guesses and tests addresses, `AI.js` writes the personal lines, `Research.js` reads company websites, `Engine.js` is the menu and autopilot. |
| `sheet-template/` | The layout of every tab in the Google Sheet: the header row plus 3 invented sample rows, as CSV. |
| `scripts/` | `build.js` joins config and code into `dist/Code.gs`. `make-sheet-template.js` regenerates `sheet-template/`. |
| `tests/` | Checks that config and code fit together. |

## Set up for a new client

You need a Google account that will send the emails, and Node.js 18 or newer on your computer (to run the build).

1. **Fill in `config/`.** Open `config/settings.js` and set the lines marked `CHANGE ME` (sender name, goal, subject).
   Open `config/presets.js` and replace every `[bracketed placeholder]` in the playbook you will use. Read
   `config/README.md` first.
2. **Check and build.**
   ```bash
   npm test
   npm run build
   ```
   This writes `dist/Code.gs` and `dist/appsscript.json`.
3. **Make the sheet.** Sign in to Google as the account that will send the emails. Create a blank Google Sheet.
4. **Install the engine.** In the sheet: Extensions > Apps Script. Delete everything in `Code.gs`, paste all of
   `dist/Code.gs`, and save. Then Project Settings > tick "Show appsscript.json manifest file", open
   `appsscript.json`, paste `dist/appsscript.json` over it, and save. (The manifest turns on the Gmail service and
   the permissions the engine needs.)
5. **Reload the sheet.** An **Outreach** menu appears.
6. **Run the steps on the sheet's Start Here tab** (below). They take about 30 minutes.

### The Start Here steps

These are the same steps the sheet shows its user (the text comes from `apps-script/Setup.js`; a copy is in
`sheet-template/Start Here.csv`).

1. **Outreach > 1. Set up or repair the sheet.** Google asks for permission. If it says "Google hasn't verified this
   app", click Advanced > Go to Outreach Engine. This is your own copy, running in your own account.
2. **Settings tab:** fill in Your name, Goal and Subject line. The sending numbers have safe defaults.
3. **Outreach > 2. Load a playbook**, then edit the Email Blocks and Segments tabs. Replace every `[bracketed]` part
   with your own words. Emails with brackets left are held, never sent.
4. **Choose your AI** in Settings > AI provider: Gemini (free key from aistudio.google.com), OpenAI or Anthropic
   (paid key), or Prompt pack (any chatbot, copy and paste, no key). Then **Outreach > 3. Set AI key**. The key is
   stored in the sheet's script properties, not in this repository.
5. **Contacts tab:** paste your contacts. Needed: First name, Company, and either an Email or the company's Domain
   on the Companies tab (the engine then guesses the address and tests it). Fill any context columns you can: more
   context, better emails.
6. Optional: **Outreach > Research contacts with little context.** Then **Outreach > Write personal lines**.
7. Read a few **Email preview** cells and the **Why held** column. Then **Outreach > Turn on autopilot.**
   **Test mode** sends everything to you first. Set Test mode to No when you are happy.

### Day to day

Add contacts any time. Held contacts each say why. Replies stop follow-ups automatically. The Dashboard tab shows
today's sends, what is due and when the list will finish.

### How it protects the inbox

- Small batches across the send window, weekdays only, with a warm-up for new mailboxes.
- Always keeps room for follow-ups (the Follow-up reserve settings).
- Guessed addresses: one test email per company first. On a bounce it tries the next pattern and parks the company
  after 3.
- Pauses first emails if too many known addresses bounce in a day.

## Changing a client's setup later

The live values are in the sheet's **Settings, Email Blocks, Segments and Research Recipe tabs**, and those win.
Re-pasting `dist/Code.gs` does not overwrite them. When you change them in the sheet, update `config/` to match so
the repository stays true. Pasting code is only needed when the code or the starting config changed.

## Keys and privacy

The engine runs inside Google and needs no keys in this repository. Do not commit API keys, `.env` files, real
contacts or exports. See `.env.example` and `.gitignore`. The sample rows in `sheet-template/` are invented.

You are responsible for how you use this tool, including anti-spam and privacy laws where you and your contacts are
(for example CASL in Canada, CAN-SPAM in the US, GDPR in the EU).

## Maintainers

- `npm test` then `npm run build` after any change to `config/` or `apps-script/`.
- `npm run sheet-template` after changing tab columns or sample playbooks.
- Keep `APP_VERSION` in `apps-script/Config.js` and `version` in `package.json` in step.
- Link the code to Apps Script with clasp if you prefer: copy `.clasp.json.example` to `.clasp.json`, set the script
  ID, run `npm run build`, then `clasp push` (this replaces the project's files with `dist/`, so only do it on a
  sheet you mean to update).
