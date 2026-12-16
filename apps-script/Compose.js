/**
 * Builds each email from the Email Blocks tab and runs the quality gate.
 * A block is Fixed text, a line chosen By segment, or one line the AI writes per contact.
 */
function normSrc_(v) {
  v = String(v || '').toLowerCase();
  if (/^ai/.test(v)) return 'ai';
  if (v.indexOf('segment') !== -1) return 'segment';
  return 'fixed';
}

function loadPlaybook_() {
  const bt = readTable_(TAB.BLOCKS);
  const blocks = bt.recs.filter(r => String(r['Block'] || '').trim()).map(r => ({
    name: String(r['Block']).trim(),
    src: normSrc_(r['Source']),
    text: String(r['Fixed text'] || ''),
    instr: String(r['AI instruction'] || '').trim() || 'One sentence using a specific fact from this contact\'s facts.',
    max: Number(r['Max words']) || 25,
    min: (r['Min score'] === '' || r['Min score'] == null) ? sNum_('Minimum line score') : Number(r['Min score']),
    order: Number(r['Order']) || 999,
  })).sort((a, b) => a.order - b.order);
  const st = readTable_(TAB.SEGMENTS);
  const segs = st.recs.filter(r => String(r['Segment'] || '').trim()).map(r => ({
    name: String(r['Segment']).trim(),
    kws: String(r['Title keywords'] || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
    text: blocks.filter(b => b.src === 'segment').reduce((o, b) => { o[b.name] = String(r[b.name] || ''); return o; }, {}),
  }));
  return { blocks, segs, subject: sStr_('Subject line') };
}

function reEsc_(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** First segment whose keyword appears as a whole word/phrase in the title. Override wins. */
function classify_(rec, segs) {
  const o = String(rec['Segment override'] || '').trim();
  if (o) return o;
  const t = String(rec['Title'] || '').toLowerCase();
  for (const s of segs) for (const k of s.kws) {
    if (new RegExp('(^|[^a-z0-9])' + reEsc_(k) + '($|[^a-z0-9])').test(t)) return s.name;
  }
  return 'Unassigned';
}

function fill_(str, rec, seg) {
  const m = {
    first: rec['First name'], last: rec['Last name'], company: rec['Company'], title: rec['Title'],
    segment: seg || rec['Segment'], sender: sStr_('Your name'),
  };
  return String(str || '').replace(/\{\s*(\w+)\s*\}/g, (x, k) => {
    k = k.toLowerCase();
    return k in m ? String(m[k] == null ? '' : m[k]).trim() : x;
  });
}

const STOP_ = {};
'that this with from your have been were about their there which would could just into some them they what when where while also very really since over the and for are you was our'
  .split(' ').forEach(w => { STOP_[w] = 1; });

/**
 * Quality score for an AI line, decided by code (consistent, free):
 * 0 blank · 1 generic · 2 reuses a contact-specific fact · 3 reuses a Recent trigger or Common ground.
 */
function scoreLine_(line, rec) {
  if (!String(line || '').trim() || line === NO_FACTS) return 0;
  const lw = {}; words_(line).forEach(w => { lw[w] = 1; });
  const hit = f => {
    const sig = Object.keys(words_(rec[f]).filter(w => w.length > 3 && !STOP_[w]).reduce((o, w) => { o[w] = 1; return o; }, {}));
    if (!sig.length) return false;
    return sig.filter(w => lw[w]).length >= Math.min(2, sig.length);
  };
  if (hit('Recent trigger') || hit('Common ground')) return 3;
  if (hit('LinkedIn headline') || hit('Company blurb') || hit('Notes')) return 2;
  return 1;
}

function evaluate_(rec, pb) {
  const seg = classify_(rec, pb.segs);
  const why = [], parts = [];
  let pending = false, minScore = 3, scored = false;
  if (!isEmail_(rec['Email'])) why.push(String(rec['Email'] || '').trim() ? 'Email address looks invalid' : 'No email address');
  pb.blocks.forEach(b => {
    if (b.src === 'fixed') { if (b.text.trim()) parts.push(fill_(b.text, rec, seg)); return; }
    if (b.src === 'segment') {
      if (seg === 'Unassigned') { why.push('No segment: set Segment override, or add a keyword for this title in Segments'); return; }
      const s = pb.segs.find(x => x.name === seg);
      if (!s) { why.push('Segment "' + seg + '" is not in the Segments tab'); return; }
      const t = s.text[b.name];
      if (!t || !t.trim()) { why.push('No "' + b.name + '" text for segment ' + seg); return; }
      parts.push(fill_(t, rec, seg)); return;
    }
    const line = String(rec['AI: ' + b.name] || '').trim();
    if (!line) { pending = true; return; }
    if (line === NO_FACTS) { why.push('No usable facts for the ' + b.name + ' line: add context or run research'); scored = true; minScore = 0; return; }
    const sc = scoreLine_(line, rec); scored = true; minScore = Math.min(minScore, sc);
    const n = words_(line).length;
    if (sc < b.min) why.push(b.name + ' line is generic (score ' + sc + '): add a Recent trigger or Common ground, or run research');
    if (n > b.max) why.push(b.name + ' line is ' + n + ' words (max ' + b.max + ')');
    parts.push(line);
  });
  const subject = fill_(pb.subject, rec, seg);
  const body = parts.join('\n\n');
  if (!subject) why.push('Subject line is empty (Settings)');
  const footer = fill_(sStr_('Footer'), rec, seg);
  if (/\[[^\]]*\]|\{[^}]*\}/.test(subject + '\n' + body + '\n' + footer)) why.push('A [placeholder] or {token} is still in the email: edit Email Blocks, Segments or the Footer');
  emailProblems_(body, footer, { maxWords: sNum_('Max words per email'), maxLinks: sNum_('Max links per email'), requireFooter: sYes_('Require footer') }).forEach(p => why.push(p));
  if (isSuppressed_(rec['Email'], rec['Company'], dnc_())) why.push('On the Do Not Contact list');
  return { seg, why, subject, body, footer, pending, score: scored ? minScore : '' };
}

/** Recalculates status, reason and preview for every contact that has not been sent yet. */
function refreshContacts_(ct, pb, co) {
  const today = today_(), fuCount = fuCount_();
  const approval = sYes_('Require approval'), test = sYes_('Test mode');
  ct.recs.forEach(r => {
    if (isBlankRow_(r)) return;
    const st = String(r['Status'] || '').trim();
    if (st === 'Sent') {
      const n = Number(r['Follow-ups sent']) || 0, next = dstr_(r['Next follow-up']);
      if (isSuppressed_(r['Email'], r['Company'], dnc_())) { r['Status'] = 'Done'; r['Why held'] = 'On the Do Not Contact list: follow-ups stopped'; log_(r['Contact ID'], 'done', 'Added to Do Not Contact'); return; }
      if (n >= fuCount && next && next <= today) { r['Status'] = 'Done'; r['Why held'] = ''; log_(r['Contact ID'], 'done', 'No reply after ' + n + ' follow-up(s)'); }
      return;
    }
    if (GATED.indexOf(st) === -1) return;
    const comp = co ? co.get(r['Company']) : null;
    if (comp && comp['Pattern status'] === 'Parked' && r['Email source'] !== 'Provided') {
      r['Status'] = 'Parked'; r['Why held'] = 'Company parked: tried ' + (comp['Patterns tried'] || 'several') + ' and all bounced'; return;
    }
    const ev = evaluate_(r, pb);
    if (!String(r['Email'] || '').trim() && comp) {
      ev.why = ev.why.filter(w => w !== 'No email address');
      if (!domainOf_(comp['Domain'] || comp['Website'])) ev.why.unshift('No email: add the Domain for ' + r['Company'] + ' in Companies');
      else if (comp['Mail server'] === 'No') ev.why.unshift('No email: ' + domainOf_(comp['Domain'] || comp['Website']) + ' does not accept mail');
      else ev.why.unshift('No email: needs a last name to guess one');
    }
    r['Segment'] = ev.seg;
    r['Score'] = ev.score;
    r['Email preview'] = 'Subject: ' + ev.subject + '\n\n' + ev.body + (ev.footer ? '\n\n' + ev.footer : '');
    let status = ev.why.length ? 'Held' : ev.pending ? 'New' : 'Ready';
    if (status === 'Ready' && approval && !isYes_(r['Approved'])) { status = 'Held'; ev.why.push('Waiting for your approval: type Y in Approved'); }
    if (status === 'Ready' && !test && r['Email source'] === 'Guess' && comp && comp['Pattern status'] === 'Testing') status = 'Waiting on test';
    r['Status'] = status;
    r['Why held'] = status === 'Held' ? ev.why.join('; ')
      : status === 'New' ? 'Personal line not written yet'
      : status === 'Waiting on test' ? 'Waiting to see if the test email to ' + r['Company'] + ' bounces' : '';
  });
}

function isBlankRow_(r) { return !String(r['First name'] || '').trim() && !String(r['Email'] || '').trim() && !String(r['Company'] || '').trim(); }

/** Gives every contact a stable ID (C0001...). Repairs duplicates from copied rows. */
function assignIds_(ct) {
  const seen = {}; let max = 0;
  ct.recs.forEach(r => { const m = String(r['Contact ID'] || '').match(/^C(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
  ct.recs.forEach(r => {
    if (isBlankRow_(r)) return;
    let id = String(r['Contact ID'] || '').trim();
    if (!id || seen[id]) { max++; id = 'C' + String(max).padStart(4, '0'); r['Contact ID'] = id; }
    seen[id] = 1;
  });
}