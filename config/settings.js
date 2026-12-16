/**
 * CONFIG: the sender and writing defaults a client changes. Loaded before the engine by scripts/build.js.
 *
 * These become the starting values in the sheet's Settings tab the first time "Set up or repair the sheet" runs.
 * After that the Settings tab is what is live: change it there, and keep this file in step so the repo stays true.
 *
 * Lines marked CHANGE ME must be filled in for each client. Blank is allowed: you can also type them in the sheet.
 */
const CLIENT_SETTINGS = {
  // --- SENDER ---
  'Your name': '',            // CHANGE ME: sender name on every email, e.g. 'Jordan Rivera'
  'Signature': '',            // CHANGE ME (optional): blank uses the Gmail signature of the sending account

  // --- WHAT THE EMAILS ARE FOR ---
  'Goal': '',                 // CHANGE ME: one sentence on what you want from these emails. The AI reads this.

  // --- TEMPLATES ---
  'Subject line': '',         // CHANGE ME: tokens {first} {company} {title} {segment}, e.g. 'Quick question about {company}'
  'Follow-up 1 text': 'Hi {first}, bumping this in case it got buried.',
  'Follow-up 2 text': '',     // blank = reuse follow-up 1
  'Follow-up 3 text': '',     // blank = reuse follow-up 1

  // --- TONE RULES ---
  'Tone and voice': 'Plain, warm, short sentences. No hype.',
  'Phrases to avoid': 'I hope this email finds you well; synergy; game-changer',
};
