/**
 * Setup: builds every tab, formats it, and loads playbook presets.
 * A blank Google Sheet + these files + "Set up or repair the sheet" = a working product.
 */
const BASE_RECIPE_ = [
  ['Website page', '/', 'Company blurb', ''],
  ['Website page', '/about', 'Company blurb', ''],
  ['Website page', '/news', 'Recent trigger', 'opened, acquired, launched, expands, hiring, award, partnership'],
  ['Website page', '/blog', 'Recent trigger', 'announce, launch, new'],
  ['Web search', '{company} news', 'Recent trigger', 'announces, opens, acquires, raises, expands'],
];

// blocks: [name, Fixed | By segment | AI, text or AI instruction, max words]
// segs:   [name, title keywords, { block name: text }]
const PRESETS_ = {
  sales: {
    name: 'Sales (B2B)', goal: '[What you want, e.g. book a 15-minute call about your service]',
    subject: '[Short subject, e.g. Quick question about {company}]',
    fu1: 'Hi {first}, bumping this in case it got buried. Happy to keep it to 10 minutes.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Signal', 'AI', 'One sentence on a specific recent fact about this contact or their company that makes this email timely.', 25],
      ['Problem', 'By segment'], ['Proof', 'By segment'],
      ['Ask', 'Fixed', '[One easy question, e.g. Worth a 15-minute call next week?]']],
    segs: [['Owner / Executive', 'owner, founder, co-founder, ceo, president, partner, principal, managing director',
        { Problem: '[The problem leaders at companies like theirs feel, in one sentence]', Proof: '[Your proof for leaders: a result, a number or a similar customer]' }],
      ['Department head', 'vp, vice president, head, director',
        { Problem: '[The problem department heads feel]', Proof: '[Your proof for department heads]' }],
      ['Manager', 'manager, lead, supervisor, coordinator',
        { Problem: '[The day-to-day problem managers feel]', Proof: '[Your proof for managers]' }]],
    recipe: BASE_RECIPE_,
  },
  job: {
    name: 'Job seeker', goal: '[e.g. get a 15-minute advice call with people on teams I want to join]',
    subject: '[e.g. Question about the team at {company}]',
    fu1: 'Hi {first}, bumping this in case it got buried. Even a couple of pointers would help a lot.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Observation', 'AI', 'One sentence on something specific this person or their team shipped, wrote, said or announced.', 25],
      ['Relevance', 'By segment'],
      ['Ask', 'Fixed', '[e.g. Would you be open to a 15-minute chat about how your team works? I would value your advice.]']],
    segs: [['Team leader', 'head, director, vp, lead, manager, principal, partner', { Relevance: '[One line on why your background fits this kind of team]' }],
      ['Peer', 'analyst, associate, engineer, designer, specialist, consultant', { Relevance: '[One line on your background, peer to peer]' }],
      ['Recruiter', 'recruiter, talent, recruiting, sourcer', { Relevance: '[One line on the role you are targeting and why you fit]' }]],
    recipe: BASE_RECIPE_.concat([['Website page', '/careers', 'Recent trigger', 'hiring, join our team, open roles']]),
  },
  partner: {
    name: 'Partnerships', goal: '[e.g. set up a small co-marketing pilot with businesses that serve the same customers]',
    subject: '[e.g. {company} x your brand]',
    fu1: 'Hi {first}, bumping this in case it got buried. Happy to send a one-page pilot outline instead.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Overlap', 'AI', 'One sentence on the overlap between their customers and ours, using a fact about them.', 25],
      ['Joint upside', 'By segment'],
      ['Ask', 'Fixed', '[e.g. Open to a 20-minute call to see if a small pilot makes sense?]']],
    segs: [['Owner / Founder', 'owner, founder, co-founder, ceo, president', { 'Joint upside': '[What both businesses gain, for an owner]' }],
      ['Marketing / Partnerships', 'marketing, partnerships, partner, community, brand, growth', { 'Joint upside': '[What both gain, for a marketer]' }],
      ['Operations', 'operations, ops, general manager, manager, director', { 'Joint upside': '[What both gain, for an operator]' }]],
    recipe: BASE_RECIPE_,
  },
  network: {
    name: 'Networking', goal: '[e.g. meet people in my field for coffee and build relationships]',
    subject: '[e.g. Hello from a fellow {title}]',
    fu1: 'Hi {first}, bumping this in case it got buried. No pressure at all if the timing is not right.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Common ground', 'AI', 'One sentence on genuine common ground, or something they made or said that you admire.', 25],
      ['Why you', 'By segment'],
      ['Ask', 'Fixed', '[e.g. Would you be up for a 20-minute coffee in the next few weeks? Happy to come to you.]']],
    segs: [['Senior leader', 'vp, head, director, chief, founder, ceo, partner', { 'Why you': '[Why you want to learn from a leader like them]' }],
      ['Peer', 'manager, lead, senior, specialist, analyst, associate', { 'Why you': '[Why you want to meet a peer]' }],
      ['Community builder', 'community, events, organizer, host', { 'Why you': '[Why their community matters to you]' }]],
    recipe: [['Website page', '/', 'Company blurb', ''], ['Web search', '{first} {last} {company} podcast OR talk OR article', 'Recent trigger', 'spoke, podcast, wrote, article, panel']],
  },
  reactivate: {
    name: 'Customer reactivation', goal: '[e.g. win back past customers who have gone quiet]',
    subject: '[e.g. Catching up, {first}]',
    fu1: 'Hi {first}, bumping this in case it got buried.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Last touch', 'AI', 'One warm sentence about our last work together (from Common ground or Notes) or a recent change on their side.', 25],
      ['What\'s new', 'By segment'],
      ['Ask', 'Fixed', '[e.g. Can I send our new menu or price list, with a returning-customer discount?]']],
    segs: [['Buyer', 'manager, coordinator, buyer, purchasing, procurement, office, admin', { 'What\'s new': '[What is new that makes buying easier for them]' }],
      ['Decision maker', 'owner, director, vp, head, president', { 'What\'s new': '[What is new that matters to a decision maker]' }],
      ['Assistant', 'assistant', { 'What\'s new': '[What is new that saves an assistant time]' }]],
    recipe: BASE_RECIPE_,
  },
  example: {
    name: 'Worked example: roofing company', goal: 'Book a first call with commercial property decision-makers about roof inspections and maintenance.',
    subject: 'Roofs at {company}',
    fu1: 'Hi {first}, bumping this in case it got buried. Happy to start with one building if that is easier.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Signal', 'AI', 'One sentence on a specific recent fact that makes a roof conversation timely.', 25],
      ['Problem', 'By segment'], ['Proof', 'By segment'],
      ['Ask', 'Fixed', 'Would a free inspection on one of your buildings be worth 15 minutes this month?']],
    segs: [['Property Manager', 'property manager, property management, asset manager',
        { Problem: 'Most managers I talk to fight leak calls one tenant at a time each spring, and every call turns into a lease conversation nobody planned for.',
          Proof: 'We run twice-yearly inspections and send a one-page photo report per building, so you know what is coming before tenants do.' }],
      ['Facilities Lead', 'facilities, building operations, maintenance',
        { Problem: 'Most facilities teams only find out a roof is failing when a ceiling tile does, and emergency repairs cost far more than planned ones.',
          Proof: 'After every inspection we send a ranked repair list with photos, so small fixes happen before they become emergencies.' }],
      ['Owner / Investor', 'owner, principal, founder, president, partner',
        { Problem: 'On a portfolio, deferred roof work shows up later as capital spending nobody budgeted and tenants who do not renew.',
          Proof: 'We give owners a five-year roof plan per property with costs, so capital spending is planned instead of discovered.' }]],
    recipe: BASE_RECIPE_,
    contacts: [
      ['Priya', 'Natarajan', 'priya.natarajan@example.com', 'Senior Property Manager', 'Lakeview Properties', 'a manager of suburban retail plazas', '', 'added a third plaza in Mississauga', '', ''],
      ['Daniel', 'Okafor', 'daniel.okafor@example.com', 'Facilities Director', 'Harbourline Offices', '', 'leads facilities for 14 office buildings across the GTA', '', '', ''],
      ['Marie', 'Tremblay', 'marie.tremblay@example.com', 'Owner', 'Tremblay Holdings', '', '', '', '', ''],
      ['Kevin', 'Lau', 'kevin.lau@example.com', 'Asset Manager', 'Bayfront Retail Trust', '', '', '', 'we both came through the same commercial real estate mentorship program', ''],
      ['Sofia', 'Alvarez', 'sofia.alvarez@example.com', 'Building Operations Manager', 'Midtown Medical Centre', '', '', '', '', 'heard the east wing had a roof leak in October'],
      ['James', 'Whitfield', 'james.whitfield@example.com', 'President', 'Whitfield Group', '', '', '', '', ''],
    ],
  },
};

function presetSales() { applyPreset_('sales', true); }
function presetJob() { applyPreset_('job', true); }
function presetPartner() { applyPreset_('partner', true); }
function presetNetwork() { applyPreset_('network', true); }
function presetReactivate() { applyPreset_('reactivate', true); }
function presetExample() { applyPreset_('example', true); }

function applyPreset_(key, ask) {
  const p = PRESETS_[key], ss = ss_();
  if (ask) {
    const ui = SpreadsheetApp.getUi();
    const a = ui.alert('Load the ' + p.name + ' playbook?', 'This replaces Email Blocks, Segments, Research Recipe, and the Goal, Subject and follow-up text in Settings.' + (p.contacts ? ' It also adds 6 sample contacts.' : ' Your contacts are not touched.'), ui.ButtonSet.YES_NO);
    if (a !== ui.Button.YES) return;
  }
  const bs = ss.getSheetByName(TAB.BLOCKS);
  bs.clearContents();
  const brows = p.blocks.map((b, i) => [i + 1, b[0], b[1], b[1] === 'Fixed' ? b[2] : '', b[1] === 'AI' ? b[2] : '', b[1] === 'AI' ? (b[3] || 25) : '', '']);
  bs.getRange(1, 1, 1, BLOCK_COLS.length).setValues([BLOCK_COLS]);
  bs.getRange(2, 1, brows.length, BLOCK_COLS.length).setValues(brows);

  const segBlocks = p.blocks.filter(b => b[1] === 'By segment').map(b => b[0]);
  const sg = ss.getSheetByName(TAB.SEGMENTS);
  sg.clearContents();
  const sh = ['Segment', 'Title keywords'].concat(segBlocks);
  sg.getRange(1, 1, 1, sh.length).setValues([sh]);
  const srows = p.segs.map(s => [s[0], s[1]].concat(segBlocks.map(n => s[2][n] || '')));
  sg.getRange(2, 1, srows.length, sh.length).setValues(srows);

  const rc = ss.getSheetByName(TAB.RECIPE);
  rc.clearContents();
  rc.getRange(1, 1, 1, RECIPE_COLS.length).setValues([RECIPE_COLS]);
  const rrows = p.recipe.map((x, i) => [i + 1].concat(x));
  rc.getRange(2, 1, rrows.length, RECIPE_COLS.length).setValues(rrows);

  setSetting_('Goal', p.goal); setSetting_('Subject line', p.subject);
  setSetting_('Follow-up 1 text', p.fu1); setSetting_('Follow-up 2 text', ''); setSetting_('Follow-up 3 text', '');

  if (p.contacts) {
    syncColumns_();
    const ct = readTable_(TAB.CONTACTS);
    p.contacts.forEach(c => newRec_(ct, {
      'First name': c[0], 'Last name': c[1], 'Email': c[2], 'Title': c[3], 'Company': c[4],
      'Company blurb': c[5], 'LinkedIn headline': c[6], 'Recent trigger': c[7], 'Common ground': c[8], 'Notes': c[9],
    }));
    assignIds_(ct); flushTable_(ct);
  }
  formatAll_();
  refreshAll_(true);
  updateDashboard_();
  if (ask) SpreadsheetApp.getActive().toast(p.name + ' loaded. Replace every [bracketed] part in Email Blocks and Segments with your own words.', 'Outreach', 10);
}

/** Keeps the Contacts tab in step with the blocks: one "AI: <block>" column per AI block. */
function syncColumns_() {
  const ss = ss_();
  const csh = ss.getSheetByName(TAB.CONTACTS), bsh = ss.getSheetByName(TAB.BLOCKS), ssh = ss.getSheetByName(TAB.SEGMENTS);
  if (!csh || !bsh) return;
  const blocks = readTable_(TAB.BLOCKS).recs.filter(r => String(r['Block'] || '').trim()).map(r => ({ name: String(r['Block']).trim(), src: normSrc_(r['Source']) }));
  let head = headers_(csh);
  CONTACT_COLS.forEach(c => { if (head.indexOf(c) === -1) { csh.getRange(1, head.length + 1).setValue(c); head.push(c); } });
  blocks.filter(b => b.src === 'ai').forEach(b => {
    const h = 'AI: ' + b.name;
    if (head.indexOf(h) !== -1) return;
    const si = head.indexOf('Score');
    if (si < 0) csh.getRange(1, head.length + 1).setValue(h);
    else { csh.insertColumnBefore(si + 1); csh.getRange(1, si + 1).setValue(h); }
    head = headers_(csh);
  });
  if (ssh) {
    const sh2 = headers_(ssh);
    blocks.filter(b => b.src === 'segment').forEach(b => { if (sh2.indexOf(b.name) === -1) { ssh.getRange(1, sh2.length + 1).setValue(b.name); sh2.push(b.name); } });
  }
}

function setupSheet() {
  const ss = ss_();
  const order = [TAB.START, TAB.DASH, TAB.CONTACTS, TAB.COMPANIES, TAB.BLOCKS, TAB.SEGMENTS, TAB.RECIPE, TAB.SETTINGS, TAB.LOG];
  const cols = {};
  cols[TAB.CONTACTS] = CONTACT_COLS; cols[TAB.COMPANIES] = COMPANY_COLS; cols[TAB.BLOCKS] = BLOCK_COLS;
  cols[TAB.SEGMENTS] = ['Segment', 'Title keywords']; cols[TAB.RECIPE] = RECIPE_COLS;
  cols[TAB.SETTINGS] = ['Setting', 'Value', 'What it does']; cols[TAB.LOG] = LOG_COLS;
  order.forEach(n => {
    const sh = ss.getSheetByName(n) || ss.insertSheet(n);
    const c = cols[n]; if (!c) return;
    const h = headers_(sh);
    if (!h.length) sh.getRange(1, 1, 1, c.length).setValues([c]);
    else c.forEach(x => { if (h.indexOf(x) === -1) { sh.getRange(1, h.length + 1).setValue(x); h.push(x); } });
  });
  const st = ss.getSheetByName(TAB.SETTINGS);
  st.getRange('B:B').setNumberFormat('@');
  const have = st.getLastRow() > 1 ? st.getRange(2, 1, st.getLastRow() - 1, 1).getValues().map(r => String(r[0]).trim()) : [];
  const add = SETTINGS_DEF.filter(d => have.indexOf(d[0]) === -1).map(d => [d[0], String(d[1]), d[2]]);
  if (add.length) st.getRange(st.getLastRow() + 1, 1, add.length, 3).setValues(add);
  SET_ = null;
  writeStartHere_();
  if (ss.getSheetByName(TAB.BLOCKS).getLastRow() < 2) applyPreset_('sales', false);
  order.forEach((n, i) => { ss.setActiveSheet(ss.getSheetByName(n)); ss.moveActiveSheet(i + 1); });
  ss.getSheets().forEach(sh => {
    if (order.indexOf(sh.getName()) === -1 && sh.getLastRow() === 0 && /^(sheet|feuille|hoja|blatt)\s?\d+$/i.test(sh.getName())) ss.deleteSheet(sh);
  });
  ss.getSheetByName(TAB.LOG).hideSheet();
  formatAll_();
  refreshAll_(true);
  updateDashboard_();
  ss.setActiveSheet(ss.getSheetByName(TAB.START));
  SpreadsheetApp.getUi().alert('The sheet is ready.\n\nNext: fill in Settings, load a playbook (Outreach > Load a playbook), and follow the steps on Start Here. Reload the page once to see the full menu.');
}

function colOf_(sh, name) { return headers_(sh).indexOf(name) + 1; }

function formatAll_() {
  const ss = ss_(), ink = '#06222e';
  const listRule = (vals) => SpreadsheetApp.newDataValidation().requireValueInList(vals, true).setAllowInvalid(false).build();
  [TAB.CONTACTS, TAB.COMPANIES, TAB.BLOCKS, TAB.SEGMENTS, TAB.RECIPE, TAB.SETTINGS, TAB.LOG].forEach(n => {
    const sh = ss.getSheetByName(n); if (!sh) return;
    const lc = Math.max(1, headers_(sh).length);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, lc).setFontWeight('bold').setBackground(ink).setFontColor('#ffffff').setWrap(true).setVerticalAlignment('middle');
  });
  const ct = ss.getSheetByName(TAB.CONTACTS);
  if (ct) {
    ct.setFrozenColumns(4);
    const max = Math.max(ct.getMaxRows(), 2);
    const stc = colOf_(ct, 'Status');
    if (stc) {
      const rg = ct.getRange(2, stc, max - 1, 1);
      const rule = (t, bg, fg) => SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(t).setBackground(bg).setFontColor(fg).setRanges([rg]).build();
      ct.setConditionalFormatRules([rule('Ready', '#d9f4ea', '#0b6b4f'), rule('Held', '#ffe3ee', '#b0124f'), rule('Sent', '#e6f1fb', '#0c447c'),
        rule('Replied', '#c0dd97', '#27500a'), rule('Bounced', '#fcebeb', '#791f1f'), rule('Parked', '#f1efe8', '#444441'), rule('Waiting on test', '#faeeda', '#633806')]);
    }
    const ap = colOf_(ct, 'Approved'); if (ap) ct.getRange(2, ap, max - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Y', 'N'], true).setAllowInvalid(true).build());
    const so = colOf_(ct, 'Segment override'), sg = ss.getSheetByName(TAB.SEGMENTS);
    if (so && sg) ct.getRange(2, so, max - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(sg.getRange('A2:A'), true).setAllowInvalid(true).build());
    const pv = colOf_(ct, 'Email preview'); if (pv) { ct.setColumnWidth(pv, 380); ct.getRange(2, pv, max - 1, 1).setWrap(true).setFontSize(9); }
    const wh = colOf_(ct, 'Why held'); if (wh) { ct.setColumnWidth(wh, 260); ct.getRange(2, wh, max - 1, 1).setWrap(true).setFontColor('#b0124f'); }
    ct.setTabColor(ink);
  }
  const bl = ss.getSheetByName(TAB.BLOCKS);
  if (bl) {
    const max = Math.max(bl.getMaxRows(), 2);
    bl.getRange(2, 3, max - 1, 1).setDataValidation(listRule(['Fixed', 'By segment', 'AI']));
    bl.setColumnWidth(2, 140); bl.setColumnWidth(4, 360); bl.setColumnWidth(5, 380);
    bl.getRange(2, 4, max - 1, 2).setWrap(true);
    bl.setTabColor('#ff2e7e');
  }
  const sgs = ss.getSheetByName(TAB.SEGMENTS);
  if (sgs) { sgs.setColumnWidth(1, 170); sgs.setColumnWidth(2, 260); for (let c = 3; c <= Math.max(3, headers_(sgs).length); c++) sgs.setColumnWidth(c, 340); sgs.getRange(2, 2, Math.max(sgs.getMaxRows(), 2) - 1, Math.max(1, headers_(sgs).length - 1)).setWrap(true); sgs.setTabColor('#ff2e7e'); }
  const rc = ss.getSheetByName(TAB.RECIPE);
  if (rc) {
    const max = Math.max(rc.getMaxRows(), 2);
    rc.getRange(2, 2, max - 1, 1).setDataValidation(listRule(['Website page', 'Web search']));
    rc.getRange(2, 4, max - 1, 1).setDataValidation(listRule(CONTEXT_FIELDS.concat(['Any'])));
    rc.setColumnWidth(3, 320); rc.setColumnWidth(5, 340); rc.setTabColor('#ff2e7e');
  }
  const cp = ss.getSheetByName(TAB.COMPANIES);
  if (cp) {
    const max = Math.max(cp.getMaxRows(), 2);
    cp.getRange(2, colOf_(cp, 'Email pattern'), max - 1, 1).setDataValidation(listRule(PATTERNS));
    cp.getRange(2, colOf_(cp, 'Pattern status'), max - 1, 1).setDataValidation(listRule(['Unknown', 'Testing', 'Verified', 'Parked']));
    cp.setColumnWidth(1, 200); cp.setColumnWidth(2, 180);
  }
  const st = ss.getSheetByName(TAB.SETTINGS);
  if (st) {
    st.setColumnWidth(1, 240); st.setColumnWidth(2, 340); st.setColumnWidth(3, 460);
    st.getRange(2, 2, Math.max(st.getLastRow(), 2) - 1, 2).setWrap(true);
    const keys = st.getLastRow() > 1 ? st.getRange(2, 1, st.getLastRow() - 1, 1).getValues() : [];
    keys.forEach((k, i) => { const d = SETTINGS_DEF.find(x => x[0] === String(k[0]).trim()); if (d && d[3]) st.getRange(i + 2, 2).setDataValidation(listRule(d[3])); });
    st.setTabColor('#ff2e7e');
  }
  const ds = ss.getSheetByName(TAB.DASH);
  if (ds) { ds.setColumnWidth(1, 300); ds.setColumnWidth(2, 260); ds.setColumnWidth(3, 380); ds.setTabColor(ink); }
}

function writeStartHere_() {
  const sh = ss_().getSheetByName(TAB.START); if (!sh) return;
  const lines = [
    'Outreach Engine',
    'Personal cold emails at volume: written in advance, sent in small batches inside Gmail\'s limits, with automatic follow-ups.',
    '',
    'Set up (about 30 minutes)',
    '1. Outreach > Set up or repair the sheet. Google asks for permission. If it says "Google hasn\'t verified this app", click Advanced > Go to Outreach Engine: this is your own copy, running in your own account.',
    '2. Settings: fill in Your name, Goal and Subject line. The sending numbers have safe defaults.',
    '3. Outreach > Load a playbook, then edit Email Blocks and Segments. Replace every [bracketed] part with your own words: emails with brackets left are held, never sent.',
    '4. Choose your AI in Settings > AI provider: Gemini (free key from aistudio.google.com), OpenAI or Anthropic (paid key), or Prompt pack (any chatbot, copy and paste, no key). Claude users can use the Outreach Engine skill instead. Then Outreach > Set AI key.',
    '5. Contacts: paste your contacts. Needed: First name, Company, and either an Email or the company\'s Domain in Companies (the engine then guesses and tests the address). Fill any context columns you can: more context, better emails.',
    '6. Outreach > Research contacts with little context (optional), then Outreach > Write personal lines.',
    '7. Read a few Email previews and the Why held column, then Outreach > Turn on autopilot. Test mode sends everything to you first. Set Test mode to No when you are happy.',
    '',
    'Day to day',
    'Add contacts any time. Held contacts each say why. Replies stop follow-ups automatically. The Dashboard shows today\'s sends, what is due and when the list will finish.',
    '',
    'How it protects your inbox',
    '- Small batches across your send window, weekdays only, with a warm-up for new mailboxes.',
    '- Always keeps room for follow-ups (Follow-up reserve in Settings).',
    '- Guessed addresses: one test email per company first; on a bounce it tries the next pattern, and parks the company after 3.',
    '- Pauses first emails if too many known addresses bounce in a day.',
    '',
    'Disclaimer: you are responsible for how you use this tool, including the anti-spam and privacy laws where you and your contacts are (for example CASL in Canada, CAN-SPAM in the US, GDPR in the EU). Use at your own risk.',
    'Version ' + APP_VERSION,
  ];
  sh.clearContents();
  sh.getRange(1, 1, lines.length, 1).setValues(lines.map(l => [l]));
  sh.setColumnWidth(1, 980);
  sh.getRange(1, 1, lines.length, 1).setWrap(true).setVerticalAlignment('top');
  sh.getRange(1, 1).setFontSize(20).setFontWeight('bold');
  [4, 13, 16].forEach(r => sh.getRange(r, 1).setFontWeight('bold').setFontSize(12));
  sh.setTabColor('#ff2e7e');
}