# config/: everything a client changes

The rest of the repo is generic. To set the engine up for a different business, edit the files here and rebuild.
Search each file for `CHANGE ME` and `[bracketed]` text: those are the placeholders to replace.

| File | What it holds | Placeholders to replace |
|---|---|---|
| `settings.js` | **Sender:** name, signature, **footer** (company name, mailing address, opt-out line). **Goal.** **Templates:** subject line, follow-up 1 to 3 text. **Sending calendar:** skip dates. **Tone rules:** tone and voice, phrases to avoid. | `CHANGE ME` lines |
| `settings.js` (A/B) | Optional **Subject line B**: a second subject for an A/B test. Blocks are tagged A or B in the sheet's Email Blocks tab (a preset block can carry the letter as a fifth item). | none |
| `presets.js` | The starting playbooks (Sales, Job seeker, Partnerships, Networking, Customer reactivation, and a worked roofing example). Each has the **email blocks** (what the email says, in order), the **segments** (who you are writing to, matched by job-title keywords, with their own wording) and the **research recipe** (which pages to read for context). | every `[bracket]` |

## Rules

- Replace every `[bracket]` in the playbook you will use. The engine holds any email that still has a `[bracket]` or a
  `{token}` it could not fill, so nothing goes out with placeholder text.
- `{first}`, `{company}`, `{title}` and `{segment}` are tokens the engine fills in for each contact. Leave them as they are.
- Keep block names in `segs` identical to the names in `blocks` (`npm test` checks this).
- The footer is added under the signature on every email and follow-up. It must name the company, give a mailing
  address and offer an opt-out, or the engine holds the email (Settings > Require footer).
- Keep sample people invented: `.example` or `example.com` addresses only. Never put real contacts here.
- Tone rules are guidance the AI reads when it writes the personal line. The code never makes judgement calls.

## After the engine is running

The live values are on the sheet's Settings, Email Blocks, Segments and Research Recipe tabs, and those win. When you
change them there, change these files too.
