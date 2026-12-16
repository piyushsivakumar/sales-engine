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
  vm.runInContext(build() + '\n;this.X = { TAB, SETTINGS_DEF, evaluate_, processReplies_, refreshContacts_, isSuppressed_, classifyReply_, emailProblems_, isSkipDate_, parseReturnDate_, isSendDay_, newText_, buildEmail_, domainOf_, classifyBounce_, parseDays_, classify_, scoreLine_, breakerTripped_, dailyBudget_, followUpReserve_, spreadTarget_, firstEmailCap_, addBiz_, bizBetween_ };', box);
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

console.log(passed + ' logic tests passed');
