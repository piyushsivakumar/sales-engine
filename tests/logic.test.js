// Tests the engine's rules: Do Not Contact, reply handling, email checks, skip dates, out-of-office return dates.
// Gmail and the sheet are faked, nothing is sent. Run: npm test
const vm = require('vm'), assert = require('assert');
const { build } = require('../scripts/build.js');
let passed = 0;
const empty = a => assert.strictEqual(JSON.stringify(a), '[]'); // arrays made inside the VM have another prototype
const test = (name, fn) => { try { fn(); passed++; } catch (e) { e.message = name + ': ' + e.message; throw e; } };

/* ---------- a fake Google environment ---------- */
function env(todayYmd) {
  const dncRows = [];
  const RealDate = Date;
  const box = {
    Utilities: { formatDate: (d, tz, p) => {
      const iso = d.toISOString();
      return p === 'yyyy-MM-dd' ? iso.slice(0, 10) : p === 'u' ? String(d.getUTCDay() || 7) : p === 'H' ? String(d.getUTCHours()) : p === 'm' ? String(d.getUTCMinutes()) : iso;
    } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'sender@example.com' }), getScriptTimeZone: () => 'UTC' },
    PropertiesService: (() => { const store = {}; return { getScriptProperties: () => ({ getProperty: k => store[k] || null, setProperty: (k, v) => { store[k] = v; }, getProperties: () => store, deleteProperty: k => { delete store[k]; } }) }; })(),
    SpreadsheetApp: {}, GmailApp: {}, MailApp: {},
  };
  vm.createContext(box);
  // "today" is fixed so date rules are repeatable: new Date() inside the engine returns noon UTC on todayYmd.
  box.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(todayYmd + 'T12:00:00Z'); } };
  vm.runInContext(build() + '\n;this.X = { TAB, SETTINGS_DEF, evaluate_, processReplies_, refreshContacts_, isSuppressed_, classifyReply_, emailProblems_, isSkipDate_, parseReturnDate_, isSendDay_, newText_, buildEmail_, domainOf_, classifyBounce_, parseDays_, classify_, scoreLine_, breakerTripped_, dailyBudget_, followUpReserve_, spreadTarget_, firstEmailCap_, addBiz_, bizBetween_, findProblems_, checkIntegrity_, integrityText_, updateDashboard_, sendDue_, companyRecentCounts_, companyCapOk_, variantsOf_, blockApplies_, pickVariant_, statsBy_ };', box);
  // A fake spreadsheet: only what the code touches on these paths.
  box.SpreadsheetApp.getActive = () => ({
    getSpreadsheetTimeZone: () => 'UTC',
    getSheetByName: n => n === 'Do Not Contact' ? { appendRow: r => dncRows.push(r), getLastRow: () => 1, getLastColumn: () => 4, getRange: () => ({ getValues: () => [['Email or domain', 'Company', 'Reason', 'Added']] }) } : null,
  });
  vm.runInContext('DNC_ = null; SET_ = null;', box);
  const setSettings = o => { box.__o = o; vm.runInContext('SET_ = Object.assign({}, ...SETTINGS_DEF.map(d => ({ [d[0]]: d[1] })), __o);', box); };
  setSettings({});
  return { box, X: box.X, setSettings, dncRows };
}
const E = env('2026-12-15'), X = E.X;

/* ---------- 1. Do Not Contact ---------- */
test('suppression: exact address, @domain, bare domain, company only', () => {
  const dnc = [{ email: 'a@acme.example', company: '' }, { email: '@big.example', company: '' }, { email: 'small.example', company: '' }, { email: '', company: 'Bayfront Retail Trust, Inc.' }];
  assert.ok(X.isSuppressed_('A@acme.example', 'x', dnc));
  assert.ok(!X.isSuppressed_('b@acme.example', 'x', dnc));
  assert.ok(X.isSuppressed_('anyone@big.example', 'x', dnc));
  assert.ok(X.isSuppressed_('anyone@small.example', 'x', dnc));
  assert.ok(X.isSuppressed_('z@other.example', 'Bayfront Retail Trust', dnc));
  assert.ok(!X.isSuppressed_('z@other.example', 'Other Co', dnc));
  assert.ok(!X.isSuppressed_('z@other.example', '', [{ email: '', company: '' }]));
});
test('unsubscribe replies are recognised, quoted footer text is not', () => {
  assert.strictEqual(X.classifyReply_('Re: hello', 'Please remove me from your list.\n\nOn Mon, Jan 5, 2026 at 9:00 AM Jo <jo@x.example> wrote:\n> hi'), 'unsubscribe');
  assert.strictEqual(X.classifyReply_('Re: hello', 'Not interested, please stop emailing me'), 'unsubscribe');
  assert.strictEqual(X.classifyReply_('Re: hello', 'Sounds interesting, call me Tuesday.\n\nOn Mon, Jan 5, 2026 at 9:00 AM Jo <jo@x.example> wrote:\n> Reply "stop" and I will not email you again. Unsubscribe any time.'), 'reply');
  assert.strictEqual(X.classifyReply_('Automatic reply: hello', 'I am away'), 'auto-reply');
  assert.strictEqual(X.classifyReply_('Re: hello', 'Thanks, send details'), 'reply');
});

/* ---------- fake Gmail for processReplies_ ---------- */
function replyWorld(msg) {
  const e = env('2026-12-15');
  e.box.GmailApp.search = () => [{ getId: () => 'T1', getMessages: () => [{ getId: () => 'M' + Math.random(), getFrom: () => 'contact@example.com', getSubject: () => msg.subject, getPlainBody: () => msg.body }] }];
  const rec = { _row: 2, 'Contact ID': 'C0001', 'Status': 'Sent', 'Thread ID': 'T1', 'Email': 'contact@example.com', 'Company': 'Example Co', 'Next follow-up': '2026-12-18', 'Reply': '' };
  e.rec = rec; e.ct = { recs: [rec] };
  e.run = () => { e.box.__ct = e.ct; vm.runInContext('processReplies_(__ct)', e.box); };
  return e;
}
test('an unsubscribe reply stops the contact and adds them to Do Not Contact', () => {
  const w = replyWorld({ subject: 'Re: hello', body: 'Please unsubscribe me.' }); w.run();
  assert.strictEqual(w.rec.Status, 'Unsubscribed');
  assert.strictEqual(w.dncRows.length, 1);
  assert.strictEqual(w.dncRows[0][0], 'contact@example.com');
});
test('a normal reply still just marks Replied', () => {
  const w = replyWorld({ subject: 'Re: hello', body: 'Yes, let us talk.' }); w.run();
  assert.strictEqual(w.rec.Status, 'Replied'); assert.strictEqual(w.dncRows.length, 0);
});
test('out of office with a return date delays the follow-up to that day', () => {
  const w = replyWorld({ subject: 'Automatic reply: hello', body: 'I am out of the office and will be back on January 4.' }); w.run();
  assert.strictEqual(w.rec['Next follow-up'], '2027-01-04');
  assert.ok(/back 2027-01-04/.test(w.rec.Reply));
  assert.strictEqual(w.rec.Status, 'Sent');
});
test('out of office without a date waits 3 business days (as before)', () => {
  const w = replyWorld({ subject: 'Automatic reply: hello', body: 'I am out of the office with limited access.' }); w.run();
  assert.strictEqual(w.rec['Next follow-up'], '2026-12-23'); // Fri 2026-12-18 + 3 business days = Mon, Tue, Wed
});
test('a return date earlier than the planned follow-up does not pull it forward', () => {
  const w = replyWorld({ subject: 'Automatic reply', body: 'Out of office, back on December 16.' }); w.rec['Next follow-up'] = '2026-12-22'; w.run();
  assert.strictEqual(w.rec['Next follow-up'], '2026-12-22');
});

/* ---------- 2. email checks ---------- */
test('email checks: words, links, html, footer', () => {
  const ok = 'Hello there. '.repeat(10);
  empty(X.emailProblems_(ok, 'Acme, 1 Main St. Reply "stop" and I will not email you again.', { maxWords: 120, maxLinks: 2, requireFooter: true }));
  assert.ok(X.emailProblems_('word '.repeat(130), '', { maxWords: 120 })[0].includes('130 words'));
  assert.ok(X.emailProblems_('see https://a.example and https://b.example', 'https://c.example', { maxLinks: 2 })[0].includes('3 links'));
  assert.ok(X.emailProblems_('<b>hi</b>', '', {})[0].includes('HTML'));
  assert.ok(X.emailProblems_('hi', '', { requireFooter: true })[0].includes('Footer is empty'));
  assert.ok(X.emailProblems_('hi', 'Acme, 1 Main St', { requireFooter: true })[0].includes('no opt-out'));
  assert.ok(X.emailProblems_('hi', 'Acme. Reply stop to opt out', { requireFooter: true })[0].includes('no mailing address'));
  empty(X.emailProblems_('word '.repeat(500), '', { maxWords: 0, maxLinks: 0, requireFooter: false })); // 0 = off
});
function evalWith(settings, rec) {
  const w = env('2026-12-15'); w.setSettings(settings);
  w.box.__rec = Object.assign({ 'First name': 'Priya', 'Company': 'Lakeview Properties', 'Title': 'Manager', 'Email': 'priya@lakeview.example' }, rec || {});
  w.box.__pb = { segs: [{ name: 'S', kws: ['manager'], text: { Ask: 'Open to a call?' } }], blocks: [{ name: 'Greeting', src: 'fixed', text: 'Hi {first},' }, { name: 'Ask', src: 'segment', text: '', min: 0, max: 25 }], subject: 'Hello {company}' };
  return vm.runInContext('evaluate_(__rec, __pb)', w.box);
}
test('evaluate_ holds a clean email until the footer is set, then releases it', () => {
  assert.ok(evalWith({}).why.some(x => x.includes('Footer is empty')));
  const good = evalWith({ 'Footer': 'Acme Ltd, 12 King St. Reply "stop" and I will not email you again.' });
  empty(good.why);
  assert.ok(good.footer.includes('Acme Ltd'));
  empty(evalWith({ 'Require footer': 'No' }).why);
});
test('evaluate_ holds anyone on the Do Not Contact list', () => {
  const w = env('2026-12-15'); w.setSettings({ 'Require footer': 'No' });
  vm.runInContext("DNC_ = [{ email: '@lakeview.example', company: '' }]", w.box);
  w.box.__rec = { 'First name': 'P', 'Company': 'Lakeview', 'Title': 'Manager', 'Email': 'priya@lakeview.example' };
  w.box.__pb = { segs: [{ name: 'S', kws: ['manager'], text: { Ask: 'x' } }], blocks: [{ name: 'Ask', src: 'segment', text: '', min: 0, max: 25 }], subject: 'Hi' };
  assert.ok(vm.runInContext('evaluate_(__rec, __pb)', w.box).why.includes('On the Do Not Contact list'));
});
test('a sent contact who is later added to Do Not Contact gets no follow-ups', () => {
  const w = env('2026-12-15'); w.setSettings({});
  vm.runInContext("DNC_ = [{ email: 'gone@example.com', company: '' }]", w.box);
  w.box.__ct = { recs: [{ _row: 2, 'First name': 'G', 'Email': 'gone@example.com', 'Company': 'Co', 'Status': 'Sent', 'Follow-ups sent': 0, 'Next follow-up': '2026-12-20', 'Contact ID': 'C1' }] };
  vm.runInContext('refreshContacts_(__ct, { blocks: [], segs: [], subject: "" }, null)', w.box);
  assert.strictEqual(w.box.__ct.recs[0].Status, 'Done');
  assert.ok(/Do Not Contact/.test(w.box.__ct.recs[0]['Why held']));
});

/* ---------- 3. skip dates ---------- */
test('skip dates: single days and ranges', () => {
  const list = '2026-12-25, 2027-07-01..2027-07-05';
  assert.ok(X.isSkipDate_('2026-12-25', list)); assert.ok(!X.isSkipDate_('2026-12-24', list));
  assert.ok(X.isSkipDate_('2027-07-03', list)); assert.ok(!X.isSkipDate_('2027-07-06', list));
  assert.ok(!X.isSkipDate_('2026-12-25', ''));
});
test('a skip date is not a send day', () => {
  const w = env('2026-12-15'); w.setSettings({ 'Skip dates': '2026-12-16' });
  w.box.__wed = new w.box.Date('2026-12-16T15:00:00Z'); w.box.__thu = new w.box.Date('2026-12-17T15:00:00Z');
  assert.strictEqual(vm.runInContext('isSendDay_(__wed)', w.box), false);
  assert.strictEqual(vm.runInContext('isSendDay_(__thu)', w.box), true);
});

/* ---------- 4. out-of-office return dates ---------- */
test('return dates: formats', () => {
  const p = t => X.parseReturnDate_(t, '2026-12-15');
  assert.strictEqual(p('I am out of the office until January 4.'), '2027-01-04');
  assert.strictEqual(p('Back on 4 Jan 2027'), '2027-01-04');
  assert.strictEqual(p('I will be returning on Jan 4th, 2027.'), '2027-01-04');
  assert.strictEqual(p('Away, back 2027-01-04'), '2027-01-04');
  assert.strictEqual(p('Out of office through January 3'), '2027-01-04');           // through = back the next day
  assert.strictEqual(p('Back on Saturday, January 9'), '2027-01-11');               // weekend rolls to Monday
  assert.strictEqual(p('I will be back on December 22'), '2026-12-22');
});
test('return dates: ignored when unusable', () => {
  const p = t => X.parseReturnDate_(t, '2026-12-15');
  assert.strictEqual(p('Out of office, back soon'), '');
  assert.strictEqual(p('Back on December 14'), '');          // already past: would be next year, too far
  assert.strictEqual(p('Back on 2026-12-10'), '');
  assert.strictEqual(p('Back on 2027-09-01'), '');           // more than about 120 days away
  assert.strictEqual(p('Back on February 30'), '');
  assert.strictEqual(p('Back on 4/1/2027'), '');             // numeric: ambiguous, ignored
  assert.strictEqual(p(''), '');
});

/* ---------- 5. rules that decide who gets what, and how much (numbers worked out by hand) ---------- */
const j = v => JSON.stringify(v);
test('bounce breaker: at least 3 bounces, 20 sends and 30%', () => {
  assert.strictEqual(X.breakerTripped_(20, 6), true);    // exactly 30%
  assert.strictEqual(X.breakerTripped_(20, 5), false);   // 25%
  assert.strictEqual(X.breakerTripped_(19, 10), false);  // too few sends to judge
  assert.strictEqual(X.breakerTripped_(100, 2), false);  // fewer than 3 bounces
  assert.strictEqual(X.breakerTripped_(100, 30), true);
});
test('daily budget and warm-up', () => {
  assert.strictEqual(X.dailyBudget_(100, false, 20, 8, 3), 100);
  assert.strictEqual(X.dailyBudget_(100, true, 20, 8, 0), 20);
  assert.strictEqual(X.dailyBudget_(100, true, 20, 8, 3), 44);
  assert.strictEqual(X.dailyBudget_(100, true, 20, 8, 20), 100);   // never above the budget
  assert.strictEqual(X.dailyBudget_(0, true, 20, 8, 3), 0);
});
test('follow-up reserve', () => {
  assert.strictEqual(X.followUpReserve_(100, 10, 10), 10);
  assert.strictEqual(X.followUpReserve_(20, 10, 10), 10);          // the minimum wins
  assert.strictEqual(X.followUpReserve_(8, 10, 10), 8);            // never more than the budget
  assert.strictEqual(X.followUpReserve_(200, 10, 10), 20);         // the percentage wins
  assert.strictEqual(X.followUpReserve_(100, 10, 25), 25);
});
test('even spread across the send window', () => {
  assert.strictEqual(X.spreadTarget_(100, 10, 0), 10);
  assert.strictEqual(X.spreadTarget_(100, 10, 0.5), 60);
  assert.strictEqual(X.spreadTarget_(100, 10, 1), 100);            // capped at the budget
  assert.strictEqual(X.spreadTarget_(25, 10, 0), 9);
  assert.strictEqual(X.spreadTarget_(25, 10, 0.34), 17);
  assert.strictEqual(X.spreadTarget_(10, 0, 0), 1);                // a batch size of 0 counts as 1
});
test('first-email cap keeps the follow-up reserve until late in the window', () => {
  assert.strictEqual(X.firstEmailCap_(100, 10, 0, 0, false), 90);
  assert.strictEqual(X.firstEmailCap_(100, 10, 30, 0, false), 30); // a manual per-day number lowers it
  assert.strictEqual(X.firstEmailCap_(100, 10, 200, 0, false), 90);// but cannot raise it past the reserve
  assert.strictEqual(X.firstEmailCap_(100, 10, 0, 15, true), 85);  // late: unused reserve is released
});
test('business-day arithmetic', () => {
  assert.strictEqual(X.addBiz_('2026-12-18', 1), '2026-12-21');    // Fri + 1 = Mon
  assert.strictEqual(X.addBiz_('2026-12-18', 3), '2026-12-23');
  assert.strictEqual(X.bizBetween_('2026-12-15', '2026-12-22'), 5);
});
test('email address patterns', () => {
  assert.strictEqual(X.buildEmail_('first.last', 'Priya', 'Natarajan', 'x.example'), 'priya.natarajan@x.example');
  assert.strictEqual(X.buildEmail_('first.last', 'José', 'Núñez', 'x.example'), 'jose.nunez@x.example');
  assert.strictEqual(X.buildEmail_('flast', 'José', 'Núñez', 'x.example'), 'jnunez@x.example');
  assert.strictEqual(X.buildEmail_('lastf', 'José', 'Núñez', 'x.example'), 'nunezj@x.example');
  assert.strictEqual(X.buildEmail_('first.last', 'Priya', 'Van Der Berg', 'x.example'), 'priya.berg@x.example');
  assert.strictEqual(X.buildEmail_('first.last', 'Priya', 'Smith-Jones', 'x.example'), 'priya.smithjones@x.example');
  assert.strictEqual(X.buildEmail_('first.last', 'Priya', '', 'x.example'), '');       // no last name: only "first" can work
  assert.strictEqual(X.buildEmail_('first', 'Priya', '', 'x.example'), 'priya@x.example');
  assert.strictEqual(X.buildEmail_('first.last', 'Priya', 'Natarajan', ''), '');
});
test('domains', () => {
  assert.strictEqual(X.domainOf_('https://www.Acme.com/about'), 'acme.com');
  assert.strictEqual(X.domainOf_('jo@acme.com'), 'acme.com');
  assert.strictEqual(X.domainOf_('acme.com:8080/x'), 'acme.com');
  assert.strictEqual(X.domainOf_('nonsense'), '');
  assert.strictEqual(X.domainOf_(''), '');
});
test('bounce messages', () => {
  assert.strictEqual(j(X.classifyBounce_('550 5.1.1 The email account does not exist')), j({ kind: 'mailbox', code: '5.1.1' }));
  assert.strictEqual(j(X.classifyBounce_('452 4.2.2 Mailbox full')), j({ kind: 'temporary', code: '4.2.2' }));
  assert.strictEqual(j(X.classifyBounce_('550 5.1.2 Bad destination host')), j({ kind: 'domain', code: '5.1.2' }));
  assert.strictEqual(X.classifyBounce_('Remote server returned: DNS error').kind, 'domain');
  assert.strictEqual(j(X.classifyBounce_('Message rejected')), j({ kind: 'mailbox', code: '5xx' }));
});
test('send days', () => {
  const keys = s => j(Object.keys(X.parseDays_(s)));
  assert.strictEqual(keys('Mon-Fri'), j(['1', '2', '3', '4', '5']));
  assert.strictEqual(keys('Mon,Wed'), j(['1', '3']));
  assert.strictEqual(keys('Fri-Mon'), j(['1', '5', '6', '7']));   // wraps over the weekend
  assert.strictEqual(keys('Mon–Fri'), j(['1', '2', '3', '4', '5']));
  assert.strictEqual(keys('nonsense'), j(['1', '2', '3', '4', '5']));
});
test('segment matching: whole words only, override wins', () => {
  const segs = [{ name: 'Property Manager', kws: ['property manager'] }, { name: 'Head', kws: ['head', 'vp'] }];
  assert.strictEqual(X.classify_({ Title: 'Senior Property Manager' }, segs), 'Property Manager');
  assert.strictEqual(X.classify_({ Title: 'Head of Facilities' }, segs), 'Head');
  assert.strictEqual(X.classify_({ Title: 'Overhead Crane Operator' }, segs), 'Unassigned');   // "head" inside a word does not count
  assert.strictEqual(X.classify_({ Title: 'VP, Operations' }, segs), 'Head');
  assert.strictEqual(X.classify_({ Title: 'Chef', 'Segment override': 'Head' }, segs), 'Head');
});
test('personal line score: 0 blank, 1 generic, 2 specific fact, 3 recent trigger or common ground', () => {
  const rec = { 'Recent trigger': 'opened a third plaza in Mississauga', Notes: 'prefers email over calls' };
  assert.strictEqual(X.scoreLine_('', rec), 0);
  assert.strictEqual(X.scoreLine_('(no usable facts)', rec), 0);
  assert.strictEqual(X.scoreLine_('Congrats on opening your third plaza.', rec), 3);
  assert.strictEqual(X.scoreLine_('Happy to keep it to email, no calls.', { Notes: rec.Notes }), 2);
  assert.strictEqual(X.scoreLine_('Hope you are well.', rec), 1);
});

/* ---------- 7. integrity check ---------- */
const healthy = () => ({
  contacts: [
    { _row: 2, 'Contact ID': 'C0001', 'First name': 'A', 'Email': 'a@x.example', 'Status': 'Sent', 'Thread ID': 't1', 'Message ID': 'm1', 'Sent at': '2026-01-02', 'Follow-ups sent': 0, 'Next follow-up': '2026-01-09', 'Segment override': 'Owner' },
    { _row: 3, 'Contact ID': 'C0002', 'First name': 'B', 'Email': 'b@x.example', 'Status': 'Held' },
    { _row: 4, 'Contact ID': 'C0003', 'First name': 'C', 'Email': 'c@x.example', 'Status': 'Done', 'Thread ID': 't3', 'Message ID': 'm3', 'Sent at': '2026-01-01', 'Follow-ups sent': 1 },
    { _row: 5 },                                                   // an empty row is ignored
  ],
  companies: [{ _row: 2, 'Company': 'Lakeview', 'Pattern status': 'Verified' }, { _row: 3, 'Company': 'Harbourline', 'Pattern status': '' }],
  segments: [{ name: 'Owner', kws: ['owner'], text: { Problem: 'p' } }, { name: 'Manager', kws: ['manager'], text: { Problem: 'q' } }],
  blocks: [{ name: 'Greeting', src: 'fixed' }, { name: 'Problem', src: 'segment' }],
  dnc: [{ email: 'jo@acme.example', _row: 2 }, { email: '@big.example', _row: 3 }, { email: 'small.example', _row: 4 }, { email: '', company: 'Some Co', _row: 5 }],
  fuCount: 1,
  settings: { aiProvider: 'Gemini', aiProviders: ['Gemini', 'OpenAI', 'Anthropic', 'Prompt pack'], windowStart: '08:00', windowEnd: '11:00', skipDates: '2026-12-25, 2027-07-01..2027-07-05' },
});
const problems = d => X.findProblems_(d).map(p => p.tab + ' ' + p.row + ': ' + p.problem);
test('a healthy sheet reports nothing', () => { empty(X.findProblems_(healthy())); });
test('duplicate Contact ID and duplicate email are reported on the second row', () => {
  const d = healthy(); d.contacts.push({ _row: 6, 'Contact ID': 'C0001', 'First name': 'Z', 'Email': 'A@x.example', 'Status': 'Held' });
  const p = problems(d);
  assert.strictEqual(p.length, 2);
  assert.ok(p.some(x => x.startsWith('Contacts 6') && x.includes('Contact ID C0001 is also on row 2')));
  assert.ok(p.some(x => x.startsWith('Contacts 6') && x.includes('could be emailed twice')));
});
test('unknown status, Sent without ids, without Sent at, and without a next follow-up', () => {
  const d = healthy();
  d.contacts.push({ _row: 6, 'Contact ID': 'C0004', 'First name': 'D', 'Email': 'd@x.example', 'Status': 'Sentt' });
  d.contacts.push({ _row: 7, 'Contact ID': 'C0005', 'First name': 'E', 'Email': 'e@x.example', 'Status': 'Sent', 'Follow-ups sent': 0 });
  const p = problems(d);
  assert.ok(p.some(x => x.startsWith('Contacts 6') && x.includes('"Sentt"')));
  assert.ok(p.some(x => x.startsWith('Contacts 7') && x.includes('no Message ID or Thread ID')));
  assert.ok(p.some(x => x.startsWith('Contacts 7') && x.includes('Sent at is empty')));
  assert.ok(p.some(x => x.startsWith('Contacts 7') && x.includes('Next follow-up is empty')));
  assert.strictEqual(p.length, 4);
});
test('no follow-ups configured means an empty Next follow-up is fine', () => {
  const d = healthy(); d.fuCount = 0; d.contacts[0]['Next follow-up'] = '';
  empty(X.findProblems_(d));
});
test('segment override that is not a segment', () => {
  const d = healthy(); d.contacts[1]['Segment override'] = 'Ownerr';
  assert.ok(problems(d)[0].includes('Segment override "Ownerr"'));
});
test('duplicate company and bad pattern status', () => {
  const d = healthy(); d.companies.push({ _row: 4, 'Company': 'LAKEVIEW', 'Pattern status': 'Verifed' });
  const p = problems(d);
  assert.strictEqual(p.length, 2);
  assert.ok(p.some(x => x.startsWith('Companies 4') && x.includes('listed twice (also row 2)')));
  assert.ok(p.some(x => x.includes('"Verifed"')));
});
test('Do Not Contact entries that can never match', () => {
  const d = healthy(); d.dnc.push({ email: 'acme', _row: 6 }, { email: 'jo at acme', _row: 7 });
  const p = problems(d);
  assert.strictEqual(p.length, 2);
  assert.ok(p.every(x => x.startsWith('Do Not Contact')));
});
test('playbook gaps: duplicate names, no keywords, missing segment text', () => {
  const d = healthy();
  d.segments.push({ name: 'Owner', kws: [], text: {} });
  d.blocks.push({ name: 'Greeting', src: 'fixed' });
  const p = problems(d);
  assert.ok(p.some(x => x.includes('Segment "Owner" appears more than once')));
  assert.ok(p.some(x => x.includes('has no title keywords')));
  assert.ok(p.some(x => x.includes('has no text for "Problem"')));
  assert.ok(p.some(x => x.includes('Block "Greeting" appears more than once')));
});
test('bad settings: AI provider, send window, skip dates', () => {
  const d = healthy(); Object.assign(d.settings, { aiProvider: 'Gemin', windowStart: 'soon', windowEnd: '7:00', skipDates: '2026-12-25, tomorrow, 2027-1-5' });
  const p = problems(d);
  assert.ok(p.some(x => x.includes('AI provider "Gemin"')));
  assert.ok(p.some(x => x.includes('Send window start "soon" is not a time')));
  assert.ok(p.some(x => x.includes('"tomorrow"')) && p.some(x => x.includes('"2027-1-5"')));
  const e = healthy(); Object.assign(e.settings, { windowStart: '11:00', windowEnd: '08:00' });
  assert.ok(problems(e)[0].includes('is not after the start'));
});

/* the engine side: read the tabs, write the Issues tab, remember the count (fake in-memory workbook) */
function fakeSheet(grid) {
  return {
    grid,
    getLastRow: () => grid.length,
    getLastColumn: () => Math.max(1, ...grid.map(r => r.length)),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, k) => { const v = (grid[r - 1 + i] || [])[c - 1 + k]; return v === undefined ? '' : v; })),
      setValues(v) { v.forEach((row, i) => row.forEach((x, k) => { (grid[r - 1 + i] = grid[r - 1 + i] || [])[c - 1 + k] = x; })); return this; },
    }),
    clearContents: () => { grid.length = 0; },
  };
}
function workbook(contactRows) {
  const w = env('2026-12-15');
  const tabs = {
    'Contacts': fakeSheet([['Contact ID', 'First name', 'Email', 'Company', 'Status', 'Message ID', 'Thread ID', 'Sent at', 'Follow-ups sent', 'Next follow-up', 'Segment override']].concat(contactRows)),
    'Companies': fakeSheet([['Company', 'Pattern status'], ['Lakeview', 'Verified']]),
    'Email Blocks': fakeSheet([['Order', 'Block', 'Source', 'Fixed text', 'AI instruction', 'Max words', 'Min score'], [1, 'Greeting', 'Fixed', 'Hi {first},', '', '', '']]),
    'Segments': fakeSheet([['Segment', 'Title keywords'], ['Owner', 'owner, founder']]),
    'Do Not Contact': fakeSheet([['Email or domain', 'Company', 'Reason', 'Added']]),
  };
  w.tabs = tabs;
  w.box.SpreadsheetApp.getActive = () => ({ getSpreadsheetTimeZone: () => 'UTC', getSheetByName: n => tabs[n] || null, insertSheet: n => (tabs[n] = fakeSheet([])) });
  w.check = () => vm.runInContext('checkIntegrity_()', w.box);
  return w;
}
test('checkIntegrity_ on a healthy workbook writes "No problems found" and remembers 0', () => {
  const w = workbook([['C0001', 'Ann', 'ann@x.example', 'Lakeview', 'Held', '', '', '', '', '', '']]);
  assert.strictEqual(vm.runInContext('integrityText_()', w.box), 'Not checked yet');
  assert.strictEqual(w.check(), 0);
  assert.strictEqual(j(w.tabs['Issues'].grid[0]), j(['Checked', 'Tab', 'Row', 'Contact ID', 'Problem', 'How to fix']));
  assert.strictEqual(w.tabs['Issues'].grid[1][4], 'No problems found');
  assert.strictEqual(vm.runInContext('integrityText_()', w.box), 'None');
});
test('checkIntegrity_ lists problems with their sheet row and rewrites the tab each time', () => {
  const w = workbook([
    ['C0001', 'Ann', 'ann@x.example', 'Lakeview', 'Held', '', '', '', '', '', ''],
    ['C0002', 'Ann', 'ANN@x.example', 'Lakeview', 'Held', '', '', '', '', '', ''],
    ['C0003', 'Bo', 'bo@x.example', 'Lakeview', 'Sent', '', '', '', 0, '', ''],
  ]);
  assert.strictEqual(w.check(), 4);                        // duplicate email; Sent with no ids, no Sent at, no Next follow-up
  const g = w.tabs['Issues'].grid;
  assert.strictEqual(g.length, 5);                         // header + 4
  assert.strictEqual(g[1][1], 'Contacts'); assert.strictEqual(g[1][2], 3);   // the duplicate is on sheet row 3
  assert.strictEqual(vm.runInContext('integrityText_()', w.box), '4: see the Issues tab');
  w.tabs['Contacts'].grid.splice(2, 2);                    // remove the two bad rows
  assert.strictEqual(w.check(), 0);
  assert.strictEqual(w.tabs['Issues'].grid.length, 2);     // old problems are gone
});

/* ---------- 8. A/B variants and reply stats ---------- */
test('which variants are in play', () => {
  const b = (v, src) => ({ variant: v, src: src || 'fixed' });
  assert.strictEqual(j(X.variantsOf_([b(''), b('')], '')), '[]');                   // nothing to compare
  assert.strictEqual(j(X.variantsOf_([b(''), b('B')], '')), '["A","B"]');           // blanks are the baseline A
  assert.strictEqual(j(X.variantsOf_([b('a'), b('b'), b('c')], '')), '["A","B","C"]');
  assert.strictEqual(j(X.variantsOf_([b('A')], '')), '[]');                         // one letter alone is not a test
  assert.strictEqual(j(X.variantsOf_([b('')], 'Another subject')), '["A","B"]');    // Subject line B alone is a test
  assert.strictEqual(j(X.variantsOf_([b('B', 'ai')], '')), '[]');                   // AI blocks are shared, so they cannot make a variant
});
test('which blocks a variant uses', () => {
  const none = [], ab = ['A', 'B'];
  assert.ok(X.blockApplies_({ variant: 'B', src: 'fixed' }, 'A', none));            // no test running: everything applies
  assert.ok(X.blockApplies_({ variant: '', src: 'fixed' }, 'A', ab));
  assert.ok(X.blockApplies_({ variant: 'B', src: 'fixed' }, 'B', ab));
  assert.ok(!X.blockApplies_({ variant: 'B', src: 'segment' }, 'A', ab));
  assert.ok(X.blockApplies_({ variant: 'B', src: 'ai' }, 'A', ab));                 // AI blocks are always shared
});
test('the least-used variant is picked, ties go to the first letter', () => {
  assert.strictEqual(X.pickVariant_(['A', 'B'], { A: 2, B: 1 }), 'B');
  assert.strictEqual(X.pickVariant_(['A', 'B'], { A: 1, B: 1 }), 'A');
  assert.strictEqual(X.pickVariant_(['A', 'B', 'C'], { A: 3, B: 3, C: 2 }), 'C');
  assert.strictEqual(X.pickVariant_(['A', 'B'], {}), 'A');
});
test('reply stats per variant and per segment', () => {
  const recs = [
    { Variant: 'A', Segment: 'Owner', Status: 'Sent' }, { Variant: 'A', Segment: 'Owner', Status: 'Replied' },
    { Variant: 'B', Segment: 'Owner', Status: 'Sent' }, { Variant: 'B', Segment: '', Status: 'Done' },
    { Variant: 'B', Segment: 'Owner', Status: 'Bounced' }, { Variant: '', Segment: 'Owner', Status: 'Sent' }, { Variant: 'A', Status: 'Held' },
  ];
  assert.strictEqual(j(X.statsBy_(recs, 'Variant')), j([{ key: 'A', sent: 2, replied: 1 }, { key: 'B', sent: 2, replied: 0 }]));
  assert.strictEqual(j(X.statsBy_(recs, 'Segment', 'Unassigned')), j([{ key: 'Owner', sent: 4, replied: 1 }, { key: 'Unassigned', sent: 1, replied: 0 }]));
  assert.strictEqual(j(X.statsBy_([], 'Variant')), '[]');
});
const abPlaybook = () => ({
  segs: [{ name: 'S', kws: ['manager'], text: {} }],
  blocks: [{ name: 'Greeting', src: 'fixed', text: 'Hi {first},', variant: '' }, { name: 'Ask A', src: 'fixed', text: 'Fancy a call?', variant: 'A' }, { name: 'Ask B', src: 'fixed', text: 'Ten minutes this week?', variant: 'B' }],
  subject: 'Subject A', subjectB: 'Subject B', variants: ['A', 'B'],
});
function evalAB(variant) {
  const w = env('2026-12-15'); w.setSettings({ 'Require footer': 'No' });
  w.box.__rec = { 'First name': 'Priya', 'Company': 'Lakeview', 'Title': 'Manager', 'Email': 'p@lakeview.example', 'Variant': variant };
  w.box.__pb = abPlaybook();
  return vm.runInContext('evaluate_(__rec, __pb)', w.box);
}
test('each variant gets its own blocks and subject', () => {
  const a = evalAB('A'), b = evalAB('B');
  assert.strictEqual(a.body, 'Hi Priya,\n\nFancy a call?'); assert.strictEqual(a.subject, 'Subject A'); assert.strictEqual(a.variant, 'A');
  assert.strictEqual(b.body, 'Hi Priya,\n\nTen minutes this week?'); assert.strictEqual(b.subject, 'Subject B'); assert.strictEqual(b.variant, 'B');
  assert.strictEqual(evalAB('').variant, 'A');         // not assigned yet: shown as the baseline
  assert.strictEqual(evalAB('Z').variant, 'A');        // a variant that no longer exists falls back to A
});
test('contacts are split evenly, once, and stay put; sent contacts count towards the balance', () => {
  const w = env('2026-12-15'); w.setSettings({ 'Require footer': 'No' });
  const mk = (n, extra) => Object.assign({ _row: n + 1, 'Contact ID': 'C' + n, 'First name': 'P' + n, 'Company': 'Co' + n, 'Title': 'Manager', 'Email': 'p' + n + '@x' + n + '.example', 'Status': '' }, extra);
  w.box.__ct = { recs: [mk(1, { Variant: 'A', Status: 'Sent', 'Follow-ups sent': 0, 'Next follow-up': '2027-01-01' }), mk(2, { Variant: 'A' }), mk(3), mk(4), mk(5)] };
  w.box.__pb = abPlaybook();
  vm.runInContext('refreshContacts_(__ct, __pb, null)', w.box);
  assert.strictEqual(j(w.box.__ct.recs.map(r => r.Variant)), '["A","A","B","B","A"]');   // A has 2, B has 0: B,B then A,A tie -> A
  vm.runInContext('refreshContacts_(__ct, __pb, null)', w.box);                          // a second pass changes nothing
  assert.strictEqual(j(w.box.__ct.recs.map(r => r.Variant)), '["A","A","B","B","A"]');
});
test('no test running: Variant stays blank', () => {
  const w = env('2026-12-15'); w.setSettings({ 'Require footer': 'No' });
  w.box.__ct = { recs: [{ _row: 2, 'Contact ID': 'C1', 'First name': 'P', 'Company': 'Co', 'Title': 'Manager', 'Email': 'p@x.example', 'Status': '' }] };
  w.box.__pb = Object.assign(abPlaybook(), { variants: [] });
  vm.runInContext('refreshContacts_(__ct, __pb, null)', w.box);
  assert.ok(!w.box.__ct.recs[0].Variant);
});
test('integrity: a bad Variant value and a Variant on an AI block are reported', () => {
  const d = healthy();
  d.blocks.push({ name: 'Ask A', src: 'fixed', variant: 'AB' }, { name: 'Signal', src: 'ai', variant: 'B' });
  const p = problems(d);
  assert.ok(p.some(x => x.includes('Block "Ask A" has Variant "AB"')));
  assert.ok(p.some(x => x.includes('AI block with Variant "B"')));
});

test('the Dashboard shows reply rates by segment and by variant', () => {
  const w = workbook([]);
  w.tabs['Contacts'] = fakeSheet([['Contact ID', 'Email', 'Status', 'Segment', 'Variant']].concat([
    ['C1', 'a@x.example', 'Sent', 'Owner', 'A'], ['C2', 'b@x.example', 'Replied', 'Owner', 'A'], ['C3', 'c@x.example', 'Sent', 'Manager', 'B'],
    ['C4', 'd@x.example', 'Sent', 'Manager', 'B'], ['C5', 'e@x.example', 'Replied', 'Manager', 'B'], ['C6', 'f@x.example', 'Held', 'Owner', 'A'],
  ]));
  w.tabs['Dashboard'] = fakeSheet([]);
  w.box.MailApp.getRemainingDailyQuota = () => 90; w.box.ScriptApp = { getProjectTriggers: () => [] };
  vm.runInContext('updateDashboard_()', w.box);
  const text = w.tabs['Dashboard'].grid.map(r => r.join(' | ')).join('\n');
  assert.ok(/Replies by segment/.test(text));
  assert.ok(/   Owner \| 1 \/ 2 \| 50%/.test(text), text);
  assert.ok(/   Manager \| 1 \/ 3 \| 33%/.test(text), text);
  assert.ok(/Replies by variant \(A\/B test\)/.test(text));
  assert.ok(/   A \| 1 \/ 2 \| 50%/.test(text), text);
  assert.ok(/   B \| 1 \/ 3 \| 33%/.test(text), text);
  assert.ok(/Sheet problems \| Not checked yet/.test(text), text);
});
test('the Dashboard leaves out the variant block when no test has run', () => {
  const w = workbook([]);
  w.tabs['Contacts'] = fakeSheet([['Contact ID', 'Email', 'Status', 'Segment', 'Variant'], ['C1', 'a@x.example', 'Sent', 'Owner', '']]);
  w.tabs['Dashboard'] = fakeSheet([]);
  w.box.MailApp.getRemainingDailyQuota = () => 90; w.box.ScriptApp = { getProjectTriggers: () => [] };
  vm.runInContext('updateDashboard_()', w.box);
  assert.ok(!/variant/i.test(w.tabs['Dashboard'].grid.map(r => r.join(' ')).join('\n')));
});

/* ---------- 9. company cap over a rolling window ---------- */
test('recent first emails per company: inside the window only, today included', () => {
  const recs = [
    { Company: 'Acme', 'Sent at': '2026-12-15' },   // today: age 0
    { Company: 'ACME Inc', 'Sent at': '2026-12-08' }, // 7 days ago: normalised name differs from "Acme", counted separately
    { Company: 'Acme', 'Sent at': '2026-12-02' },   // 13 days ago: inside a 14-day window
    { Company: 'Acme', 'Sent at': '2026-12-01' },   // 14 days ago: outside (window is 0..13 days ago)
    { Company: 'Acme', 'Sent at': '' },             // never sent
    { Company: 'Zeta', 'Sent at': '2026-12-14' },
    { Company: 'Acme', 'Sent at': '2026-12-20' },   // in the future: ignored
  ];
  const c = X.companyRecentCounts_(recs, '2026-12-15', 14);
  assert.strictEqual(c.acme, 2);
  assert.strictEqual(c.zeta, 1);
  assert.strictEqual(X.companyRecentCounts_(recs, '2026-12-15', 1).acme, 1);     // a 1-day window is just today
  assert.strictEqual(j(X.companyRecentCounts_([], '2026-12-15', 14)), '{}');
});
test('company cap: 0 means no cap, otherwise strictly below the limit', () => {
  assert.strictEqual(X.companyCapOk_(99, 0), true);
  assert.strictEqual(X.companyCapOk_(2, 3), true);
  assert.strictEqual(X.companyCapOk_(3, 3), false);
});
// sendDue_ against a fake Gmail: who actually goes out?
function sendWorld(limit, contacts) {
  const w = env('2026-12-15');
  w.setSettings({ 'Require footer': 'No', 'Send window start': '00:00', 'Send window end': '23:59', 'Max first emails per company in window': limit, 'Company window (days)': 14, 'Subject line': 'Hi', 'Warm-up': 'No', 'Daily send budget': 100 });
  const sent = [];
  w.box.GmailApp.createDraft = (to, subject) => ({ send: () => { sent.push(to); return { getThread: () => ({ getId: () => 'T' + sent.length }), getId: () => 'M' + sent.length }; } });
  w.box.MailApp.getRemainingDailyQuota = () => 100;
  const mk = (id, co, extra) => Object.assign({ _row: Number(id.slice(1)) + 1, 'Contact ID': id, 'First name': id, 'Company': co, 'Title': 'Manager', 'Email': id.toLowerCase() + '@' + co.toLowerCase() + '.example', 'Email source': 'Provided', 'Status': 'Ready' }, extra);
  w.ct = { recs: contacts(mk) };
  w.box.__ct = w.ct; w.box.__co = { t: { recs: [] }, get: () => null };
  w.box.__pb = { segs: [{ name: 'S', kws: ['manager'], text: {} }], blocks: [{ name: 'Greeting', src: 'fixed', text: 'Hi {first},', variant: '' }], subject: 'Hi', variants: [] };
  w.sent = sent; w.run = () => vm.runInContext('sendDue_(__ct, __pb, __co)', w.box);
  return w;
}
const acmeHistory = mk => [
  mk('C1', 'Acme', { Status: 'Sent', 'Sent at': '2026-12-08', 'Message ID': 'm1', 'Thread ID': 't1', 'Follow-ups sent': 0, 'Next follow-up': '2026-12-20' }),
  mk('C2', 'Acme', { Status: 'Sent', 'Sent at': '2026-12-10', 'Message ID': 'm2', 'Thread ID': 't2', 'Follow-ups sent': 0, 'Next follow-up': '2026-12-22' }),
  mk('C3', 'Acme', { Status: 'Sent', 'Sent at': '2026-11-20', 'Message ID': 'm3', 'Thread ID': 't3', 'Follow-ups sent': 0, 'Next follow-up': '2026-12-30' }), // long ago: outside the window
  mk('C4', 'Acme'), mk('C5', 'Zeta'),
];
test('with a limit of 2 per 14 days, a company that is full waits and others still send', () => {
  const w = sendWorld(2, acmeHistory); w.run();
  const byId = id => w.ct.recs.find(r => r['Contact ID'] === id);
  assert.strictEqual(byId('C4').Status, 'Ready');           // Acme already has 2 in the window: waits
  assert.strictEqual(byId('C5').Status, 'Sent');            // Zeta is unaffected
  assert.strictEqual(w.sent.length, 1);
});
test('with a limit of 3, the one-long-ago email does not count and Acme can still send once', () => {
  const w = sendWorld(3, acmeHistory); w.run();
  assert.strictEqual(w.ct.recs.find(r => r['Contact ID'] === 'C4').Status, 'Sent');
  assert.strictEqual(w.sent.length, 2);
});
test('with no company limit (0), Acme sends too', () => {
  const w = sendWorld(0, acmeHistory); w.run();
  assert.strictEqual(w.sent.length, 2);
});
test('the limit also holds within one run: 5 ready contacts at one company, limit 2', () => {
  const w = sendWorld(2, mk => [1, 2, 3, 4, 5].map(n => mk('C' + n, 'Acme'))); w.run();
  assert.strictEqual(w.sent.length, 2);
  assert.strictEqual(w.ct.recs.filter(r => r.Status === 'Ready').length, 3);
});
test('the Dashboard counts contacts waiting on the company limit, and hides the row when there is no limit', () => {
  const dash = limit => {
    const w = workbook([]);
    w.tabs['Settings'] = fakeSheet([['Setting', 'Value', 'What it does'], ['Max first emails per company in window', limit, ''], ['Company window (days)', 14, '']]);
    w.tabs['Contacts'] = fakeSheet([['Contact ID', 'Email', 'Company', 'Status', 'Sent at']].concat([
      ['C1', 'a@x.example', 'Acme', 'Sent', '2026-12-10'], ['C2', 'b@x.example', 'Acme', 'Sent', '2026-12-12'],
      ['C3', 'c@x.example', 'Acme', 'Ready', ''], ['C4', 'd@x.example', 'Acme', 'Ready', ''], ['C5', 'e@x.example', 'Zeta', 'Ready', ''],
    ]));
    w.tabs['Dashboard'] = fakeSheet([]);
    w.box.MailApp.getRemainingDailyQuota = () => 90; w.box.ScriptApp = { getProjectTriggers: () => [] };
    vm.runInContext('updateDashboard_()', w.box);
    return w.tabs['Dashboard'].grid.map(r => r.join(' | ')).join('\n');
  };
  assert.ok(/Waiting on the company limit \| 2 \| Max 2 first emails per company in 14 days/.test(dash(2)), dash(2));
  assert.ok(!/company limit/.test(dash(0)));
});

console.log(passed + ' logic tests passed');
