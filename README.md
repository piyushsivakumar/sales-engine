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
2. **Settings tab:** fill in Your name, Goal, Subject line and **Footer** (your company name, mailing address and an
   opt-out line). Emails are held until the footer has them. The sending numbers have safe defaults.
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

**A/B testing.** To compare two versions of an email, make the difference a pair of blocks and tag them:
on the **Email Blocks** tab put `A` in the **Variant** column of one block (for example "Ask A") and `B` on its
alternative ("Ask B"); blocks with no Variant are used by everyone. For subject lines, fill in **Subject line B** in
Settings (variant B uses it, variant A uses Subject line). Contacts are split evenly between the variants, once, and
stay in their variant (see the **Variant** column on Contacts). The **Dashboard** then shows "Replies by variant" next
to "Replies by segment", so you can see which wins. Notes: a Variant works on Fixed and By segment blocks, not AI
blocks (those are written once and shared); use single letters; give each alternative its own block name; the test
stops when no block has a Variant and Subject line B is blank, and contacts keep their old Variant for the stats.
Compare only once each variant has a fair number of sends: a handful of replies proves nothing.

**Issues.** Once a day, and any time from **Outreach > Check the sheet for problems**, the engine looks for things that
have drifted out of step and will not fix themselves, and lists each one on the **Issues** tab with its row and how
to fix it. It checks for: duplicate Contact IDs or email addresses (a person emailed twice), a Status the engine does
not know, a Sent email with no Message ID or Thread ID (follow-ups cannot find it), a Sent row with no Sent at or no
Next follow-up, a Segment override naming a segment that does not exist, duplicate companies or a bad Pattern status,
Do Not Contact entries that can never match, segments with no text for a block (those contacts are held), duplicate
segment or block names, and bad settings (AI provider, send window, skip dates). The Dashboard shows the count. The
check only reports; it never changes your data.

**Do Not Contact.** Anyone who replies asking to stop ("unsubscribe", "remove me", "stop emailing me") is marked
Unsubscribed and added to the **Do Not Contact** tab, and is never emailed again. You can add rows yourself: an
address (`jo@acme.com`), a whole domain (`@acme.com`), or a company name with no address. The list is checked
before every first email and every follow-up.

### How it protects the inbox

- Small batches across the send window, weekdays only, with a warm-up for new mailboxes.
- Always keeps room for follow-ups (the Follow-up reserve settings).
- Optional company limit: **Max first emails per company in window** and **Company window (days)** in Settings cap how
  many first emails one company gets in any rolling stretch, however many contacts it has (for example 3 in 14 days).
  It is off by default (0). Contacts over the limit stay Ready and go out as soon as the window moves on; the Dashboard
  shows how many are waiting. This sits on top of the per-day limit (Max emails per company per day).
- Guessed addresses: one test email per company first. On a bounce it tries the next pattern and parks the company
  after 3.
- Pauses first emails if too many known addresses bounce in a day.
- Holds any email that is over the word limit, has too many links, contains HTML tags, or has no footer with an
  opt-out line and mailing address (limits are in Settings: Max words per email, Max links per email, Require footer).
- Never sends on the dates in **Settings > Skip dates** (holidays, closures: `2026-12-25, 2027-07-01..2027-07-05`).
- An out-of-office reply that says when the person is back ("back on January 4", "until 2027-01-04") moves the
  follow-up to that day. Without a date it waits 3 business days. Numeric dates like 4/1/2027 are ignored because
  day and month order is ambiguous.

## Upgrading a sheet that already runs an older version

Version 1.1.0 added the Do Not Contact tab, the Footer, the email limits and Skip dates. Version 1.2.0 added the
Issues tab and the daily check. Version 1.3.0 added A/B variants (the Variant column and Subject line B). Version 1.4.0
added the company limit settings (off until you set them).

Before you start:
1. **Make a backup copy.** In the sheet: File > Make a copy. The copy brings its own Apps Script with it.
2. **Turn autopilot off:** Outreach > Turn off autopilot. Turn it back on at the end.
3. **Note your Settings** if you want a record. They are not overwritten, but it is good to have them.

Then:
4. `npm run build`, then in the sheet: Extensions > Apps Script.
5. **Delete the old files.** A sheet made from the original template has several files (AI, Compose, Config, Emails,
   Engine, Research, Send, Setup, Table). The new build is a single file, so if you leave the old ones in place both
   define the same names and the script stops with "has already been declared". Delete every old file, keep one
   `Code.gs`, and paste all of `dist/Code.gs` into it. Save. (The manifest is unchanged, so leave `appsscript.json` alone.)
6. Reload the sheet, then run **Outreach > 1. Set up or repair the sheet** once. It adds the new tabs, columns and
   Settings rows and leaves your contacts and playbook alone.
7. **Fill in the Footer setting.** **Require footer** defaults to Yes, so until the Footer has your company name,
   mailing address and an opt-out line, every email shows "Footer is empty" in Why held and none is sent. Also look at
   Why held for emails that are now over **Max words per email** (120) or **Max links per email** (2).
8. Run **Outreach > Check the sheet for problems**, read the Issues tab, then turn autopilot back on. Keep Test mode on
   for the first run.

## Changing a client's setup later

The live values are in the sheet's **Settings, Email Blocks, Segments and Research Recipe tabs**, and those win.
Re-pasting `dist/Code.gs` does not overwrite them. When you change them in the sheet, update `config/` to match so
the repository stays true. Pasting code is only needed when the code or the starting config changed.

## Automatic checks on GitHub

Every push and pull request runs `.github/workflows/test.yml`: `npm test`, `npm run build`, and a check that
`sheet-template/` matches the code. It needs no secrets and never touches Google. A red cross on a commit means
something above failed; open the run to see which step.

## Optional: deploy from GitHub

`.github/workflows/deploy.yml` can push the built script to a client's Apps Script project for you. It is **manual
only** (it never runs on push) and does the same as pasting `dist/Code.gs` yourself: it replaces the project's
code and manifest, and leaves the sheet's tabs, settings and contacts alone. Set it up once per client repository:

1. On your computer, sign in as the sending Google account: `clasp login`. This writes `~/.clasprc.json`.
2. Add the token as a repository secret (this keeps it out of the repo and out of logs):
   ```bash
   gh secret set CLASPRC_JSON < ~/.clasprc.json
   ```
3. Add the project's Script ID (Apps Script > Project Settings) as a repository variable:
   ```bash
   gh variable set SCRIPT_ID --body "PASTE-THE-SCRIPT-ID"
   ```
4. In GitHub: Settings > Environments > New environment, name it `apps-script-live`, and tick **Required reviewers**
   (add yourself). Every deploy then waits for your approval.
5. To deploy: Actions tab > "Deploy to Apps Script (manual)" > Run workflow > type `deploy`. It runs the tests, builds,
   waits for approval, then pushes.

The token lets GitHub edit that Google account's Apps Script projects, so use the sending account's own login and
treat the secret like a password. To cut access, delete the secret and remove the app at
myaccount.google.com/permissions.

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
  sheet you mean to update). Or use the manual deploy workflow above.
- Keep the GitHub test workflow green. If you add a command to `npm test`, it runs there automatically.
