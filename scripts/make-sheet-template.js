// Writes sheet-template/*.csv: for every tab, the header row (read from the engine code) plus 3 INVENTED sample rows.
// Run from the repo root after code changes:  npm run sheet-template
// Headers, the Start Here text and the sample playbook come from the code and config. Sample people are the
// invented ones in config/presets.js ("example" preset): example.com addresses only. Never put real contacts here.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { build } = require('./build.js');
const root = path.join(__dirname, '..'), outDir = path.join(root, 'sheet-template');

const box = { Utilities: {}, SpreadsheetApp: {}, PropertiesService: {}, Session: {} };
vm.createContext(box);
vm.runInContext(build() + '\n;this.__x = { TAB, CONTACT_COLS, COMPANY_COLS, BLOCK_COLS, RECIPE_COLS, DNC_COLS, ISSUE_COLS, LOG_COLS, SETTINGS_DEF, PRESETS_, writeStartHere_ };', box);
const X = box.__x;

// Run writeStartHere_ against a fake sheet that just records the lines.
let startLines = [];
const fakeRange = new Proxy({}, { get: (t, k) => k === 'setValues' ? v => { startLines = v.map(r => r[0]); return fakeRange; } : () => fakeRange });
box.SpreadsheetApp.getActive = () => ({ getSheetByName: () => ({ clearContents() {}, getRange: () => fakeRange, setColumnWidth() {}, setTabColor() {} }) });
box.ss_ = () => box.SpreadsheetApp.getActive();
vm.runInContext('ss_ = function () { return SpreadsheetApp.getActive(); };', box);
X.writeStartHere_();

const csv = rows => rows.map(r => r.map(v => { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\n') + '\n';
const write = (tab, rows) => { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, tab + '.csv'), csv(rows)); };

const ex = X.PRESETS_.example;
const aiBlocks = ex.blocks.filter(b => b[1] === 'AI').map(b => 'AI: ' + b[0]);
const segBlocks = ex.blocks.filter(b => b[1] === 'By segment').map(b => b[0]);

// Start Here: one column of text, exactly what "Set up or repair the sheet" writes.
write(X.TAB.START, [['Start Here']].concat(startLines.map(l => [l])));

// Dashboard: the labels updateDashboard_ writes in Engine.js, with invented numbers.
write(X.TAB.DASH, [
  ['Outreach Engine', '', 'Updated Mon Jan 5, 09:30'], ['', '', ''], ['Sending', '', ''],
  ['Mode', 'TEST MODE: every email goes to you', ''], ['Autopilot', 'On', ''], ['Sheet problems', '2: see the Issues tab', 'Checked once a day. Outreach > Check the sheet for problems'],
  ['Sent today', '12 of 20', '9 first emails, 3 follow-ups'], ['Kept for follow-ups each day', 10, 'Unused slots go to first emails late in the window'],
  ['Gmail sends left today', 88, ''], ['Follow-ups due today', 3, ''], ['AI requests today', '4 of 200', 'Gemini'], ['', '', ''],
  ['Contacts', 6, ''], ['   Ready', 2, ''], ['   Held', 1, ''], ['   Sent', 3, ''], ['   Unsubscribed', 0, ''], ['', '', ''], ['Forecast', '', ''],
  ['First emails still to send', 3, ''], ['First emails per day (steady)', 10, 'Warm-up is on: rising each day'], ['', '', ''],
  ['Replies by segment', 'Replied / sent', 'Reply rate'], ['   Property Manager', '1 / 2', '50%'], ['', '', ''],
  ['Replies by variant (A/B test)', 'Replied / sent', 'Reply rate'], ['   A', '0 / 1', '0%'], ['   B', '1 / 1', '100%'],
]);

// Contacts: engine columns, with one "AI: <block>" column before Score per AI block (as syncColumns_ does).
const cc = X.CONTACT_COLS.slice(); cc.splice(cc.indexOf('Score'), 0, ...aiBlocks);
const contact = (p, extra) => { const o = Object.assign({ 'First name': p[0], 'Last name': p[1], 'Email': p[2], 'Title': p[3], 'Company': p[4], 'Company blurb': p[5], 'LinkedIn headline': p[6], 'Recent trigger': p[7], 'Common ground': p[8], 'Notes': p[9] }, extra); return cc.map(h => o[h] == null ? '' : o[h]); };
write(X.TAB.CONTACTS, [cc,
  contact(ex.contacts[0], { 'Contact ID': 'C0001', 'Status': 'Ready', 'Email source': 'Provided', 'Segment': 'Property Manager', 'Research status': 'Added Recent trigger (2026-01-05)', 'AI: Signal': 'Your third plaza in Mississauga is a good moment to look at roof plans.', 'Score': 3, 'Last update': '2026-01-05' }),
  contact(ex.contacts[1], { 'Contact ID': 'C0002', 'Status': 'Sent', 'Email source': 'Verified', 'Segment': 'Facilities Lead', 'AI: Signal': 'Looking after 14 office buildings means roof surprises add up quickly.', 'Score': 2, 'Approved': 'Y', 'Sent at': '2026-01-02 09:12', 'Follow-ups sent': 0, 'Next follow-up': '2026-01-09', 'Thread ID': 'sample-thread-1', 'Last update': '2026-01-02' }),
  contact(ex.contacts[2], { 'Contact ID': 'C0003', 'Status': 'Held', 'Why held': 'No usable personal line (score 0): add Recent trigger or Common ground', 'Email source': 'Guess', 'Segment': 'Owner / Investor', 'Score': 0, 'Last update': '2026-01-05' }),
]);

// Companies
write(X.TAB.COMPANIES, [X.COMPANY_COLS,
  ['Lakeview Properties', 'lakeviewproperties.example', 'https://lakeviewproperties.example', 'first.last', 'Verified', '', 'mx.lakeviewproperties.example', ''],
  ['Harbourline Offices', 'harbourline.example', '', '', 'Unknown', '', '', ''],
  ['Tremblay Holdings', 'tremblayholdings.example', '', 'flast', 'Testing', 'first.last', '', 'First pattern bounced; trying flast'],
]);

// Email Blocks, Segments, Research Recipe: the example playbook, 3 rows each.
write(X.TAB.BLOCKS, [X.BLOCK_COLS].concat(ex.blocks.slice(0, 3).map((b, i) => [i + 1, b[0], b[1], b[1] === 'Fixed' ? b[2] : '', b[1] === 'AI' ? b[2] : '', b[1] === 'AI' ? (b[3] || 25) : '', ''])));
write(X.TAB.SEGMENTS, [['Segment', 'Title keywords'].concat(segBlocks)].concat(ex.segs.map(s => [s[0], s[1]].concat(segBlocks.map(n => s[2][n] || '')))));
write(X.TAB.RECIPE, [X.RECIPE_COLS].concat(ex.recipe.slice(0, 3).map((r, i) => [i + 1].concat(r))));

// Settings: header + 3 settings rows from SETTINGS_DEF, with the example playbook's goal and subject.
const pick = { 'Your name': 'Jordan Rivera (sample)', 'Subject line': ex.subject, 'Footer': 'Sample Roofing Ltd, 100 Example St, Toronto ON. Not relevant? Reply "stop" and I will not email you again.' };
write(X.TAB.SETTINGS, [['Setting', 'Value', 'What it does']].concat(Object.keys(pick).map(k => [k, pick[k], X.SETTINGS_DEF.find(d => d[0] === k)[2]])));

// Do Not Contact: an address, a whole domain (@domain) and a company with no address.
write(X.TAB.DNC, [X.DNC_COLS,
  ['lena.park@example.com', 'Northgate Plaza (sample)', 'Asked to stop (reply on 2026-01-05)', '2026-01-05'],
  ['@oldclient.example', '', 'Existing client: do not cold email anyone here', '2026-01-02'],
  ['', 'Bayfront Retail Trust', 'Company asked not to be contacted', '2026-01-03'],
]);

// Issues: what the daily integrity check writes (invented rows).
write(X.TAB.ISSUES, [X.ISSUE_COLS,
  ['2026-01-06 09:00', 'Contacts', 7, 'C0005', 'priya.natarajan@example.com is also on row 2: this person could be emailed twice', 'Delete one of the two rows'],
  ['2026-01-06 09:00', 'Contacts', 9, 'C0008', 'Status is Sent but there is no Message ID or Thread ID: follow-ups and reply detection cannot find this email', 'If it was never sent, clear Status. If it was sent, follow up by hand and set Status to Done'],
  ['2026-01-06 09:00', 'Settings', '', '', 'Skip dates has "tomorrow", which is not YYYY-MM-DD or a range YYYY-MM-DD..YYYY-MM-DD', 'Fix or delete it; it is being ignored'],
]);

// Event Log
write(X.TAB.LOG, [X.LOG_COLS,
  ['2026-01-02 09:12', 'C0002', 'sent', 'First email to Daniel Okafor (sample)'],
  ['2026-01-05 09:30', 'C0001', 'research', 'Added Recent trigger'],
  ['2026-01-05 09:31', 'C0003', 'pattern-retry', 'Bounce at tremblayholdings.example; trying next pattern'],
]);
console.log('Wrote ' + fs.readdirSync(outDir).length + ' CSV files to sheet-template/');
