/**
 * Pure rules: no Google calls, so they can be tested in Node (npm test).
 * Do Not Contact matching, reply classification, email checks, skip dates, and out-of-office return dates.
 */

/* ---------- Do Not Contact ---------- */
function normCo_(s) { return String(s || '').toLowerCase().replace(/&/g, 'and').replace(/\b(inc|ltd|llc|corp|co|limited|incorporated)\b\.?/g, '').replace(/[^a-z0-9]/g, ''); }

/**
 * dnc: [{ email, company }] from the Do Not Contact tab. An entry blocks:
 *   - an exact address                      (jo@acme.com)
 *   - a whole domain                        (@acme.com, or just acme.com)
 *   - a whole company, when only the company is filled in
 */
function isSuppressed_(email, company, dnc) {
  const e = String(email || '').toLowerCase().trim();
  const dom = e.split('@')[1] || '';
  const co = normCo_(company);
  return (dnc || []).some(d => {
    const de = String(d.email || '').toLowerCase().trim();
    if (de) {
      if (de === e) return true;
      if (de.charAt(0) === '@' && de.slice(1) === dom) return true;
      if (de.indexOf('@') === -1 && de === dom) return true;
      return false;
    }
    return !!co && normCo_(d.company) === co;
  });
}

/* ---------- replies ---------- */
const AUTO_SUBJ_ = /automatic reply|auto[- ]?reply|autoreply|out of (the )?office|away from (the |my )?office|on (annual |parental |medical )?leave|vacation/i;
const AUTO_BODY_ = /out of (the )?office|automatic reply|auto[- ]?reply/i;
const STOP_WORDS_ = /\b(unsubscribe|remove me|take me off|stop (emailing|contacting|sending)|do not (contact|email)|don'?t (contact|email)|opt[ -]?out|no more emails|rather not hear|please stop)\b/i;

/** The new text of a reply: drops quoted lines and everything after "On <date> ... wrote:". */
function newText_(body) {
  const lines = [];
  for (const l of String(body || '').split(/\r?\n/)) {
    if (/^\s*>/.test(l)) continue;
    if (/^\s*On .{5,120}wrote:\s*$/i.test(l) || /^\s*-{2,}\s*(original message|forwarded)/i.test(l) || /^\s*From:\s.+@/i.test(l)) break;
    lines.push(l);
  }
  return lines.join('\n');
}

/** 'unsubscribe' | 'auto-reply' | 'reply'. Only the new text counts, so our own footer in a quote cannot trigger it. */
function classifyReply_(subject, body) {
  const fresh = newText_(body);
  const first = fresh.split('\n').filter(x => x.trim()).slice(0, 8).join(' ');
  if (AUTO_SUBJ_.test(String(subject || '')) || AUTO_BODY_.test(fresh.slice(0, 300))) return 'auto-reply';
  if (STOP_WORDS_.test(first)) return 'unsubscribe';
  return 'reply';
}

/* ---------- email checks ---------- */
function wordCount_(s) { return String(s || '').trim().split(/\s+/).filter(w => /[A-Za-z0-9]/.test(w)).length; }
function linkCount_(s) { return (String(s || '').match(/https?:\/\/\S+|\bwww\.\S+|\b[a-z0-9-]+\.(com|ca|io|org|net|co)\b\/?\S*/gi) || []).length; }

/**
 * Problems that must hold an email. opts: { maxWords, maxLinks, requireFooter } (0 or blank = no limit).
 * Words are counted in the body only. Links are counted in the body and footer, not the signature.
 */
function emailProblems_(body, footer, opts) {
  const o = opts || {}, out = [];
  const words = wordCount_(body), links = linkCount_(String(body || '') + '\n' + String(footer || ''));
  if (o.maxWords > 0 && words > o.maxWords) out.push('Email is ' + words + ' words (max ' + o.maxWords + ' in Settings)');
  if (o.maxLinks > 0 && links > o.maxLinks) out.push('Email has ' + links + ' links (max ' + o.maxLinks + ' in Settings)');
  if (/<[a-z][^>]*>/i.test(String(body || ''))) out.push('HTML tags found: emails are plain text');
  if (o.requireFooter) {
    const f = String(footer || '').trim();
    if (!f) out.push('Footer is empty: add your company name, mailing address and an opt-out line in Settings');
    else {
      if (!/unsubscribe|rather not hear|opt[ -]?out|reply\b.{0,40}\b(stop|no)\b|stop (emailing|hearing)/i.test(f)) out.push('Footer has no opt-out line (for example: reply "stop" and I will not email again)');
      if (!/\d/.test(f)) out.push('Footer has no mailing address');
    }
  }
  return out;
}

/* ---------- skip dates ---------- */
/** list: "2026-12-25, 2027-07-01..2027-07-05". True when ymd is inside any of them. */
function isSkipDate_(ymd, list) {
  return String(list || '').split(/[,;\s]+/).filter(Boolean).some(part => {
    const p = part.split('..');
    return p.length === 2 ? ymd >= p[0] && ymd <= p[1] : ymd === p[0];
  });
}

/* ---------- out-of-office return dates ---------- */
const MONTHS_ = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MONTH_RE_ = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const RETURN_RE_ = new RegExp('\\b(back|return(?:ing|s)?|until|till|through|thru)\\b[^.\\n]{0,40}?(?:' +
  '(\\d{4})-(\\d{2})-(\\d{2})' +                                                       // 2027-01-04
  '|' + MONTH_RE_ + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b' +      // January 4, 2027
  '|(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MONTH_RE_ + '\\b\\.?(?:,?\\s+(\\d{4}))?)', 'i'); // 4 January 2027
function pad2_(n) { return (n < 10 ? '0' : '') + n; }

/** First Monday-to-Friday on or after ymd. */
function nextBizOnOrAfter_(ymd) {
  const d = ymdToUTC_(ymd);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * The day to follow up after an out-of-office message ("back on Jan 4", "out until 2027-01-04",
 * "through Jan 3" = back the day after). Returns YYYY-MM-DD (a business day) or '' when there is no
 * usable date: none found, already past, or more than 120 days away. Numeric dates like 4/1/2027 are
 * ignored because day and month order is ambiguous.
 */
function parseReturnDate_(text, todayYmd) {
  const m = String(text || '').match(RETURN_RE_);
  if (!m) return '';
  const kw = m[1].toLowerCase();
  let y, mo, d;
  if (m[2]) { y = Number(m[2]); mo = Number(m[3]); d = Number(m[4]); }
  else if (m[5]) { mo = MONTHS_[m[5].slice(0, 3).toLowerCase()]; d = Number(m[6]); y = m[7] ? Number(m[7]) : 0; }
  else { d = Number(m[8]); mo = MONTHS_[m[9].slice(0, 3).toLowerCase()]; y = m[10] ? Number(m[10]) : 0; }
  if (!mo || d < 1 || d > 31) return '';
  const cur = Number(todayYmd.slice(0, 4));
  const make = yy => yy + '-' + pad2_(mo) + '-' + pad2_(d);
  let ymd = make(y || cur);
  if (!y && ymd < todayYmd) ymd = make(cur + 1);
  const chk = ymdToUTC_(ymd);
  if (chk.getUTCMonth() + 1 !== mo) return '';          // e.g. Feb 30
  if (/^(through|thru)$/.test(kw)) { chk.setUTCDate(chk.getUTCDate() + 1); ymd = chk.toISOString().slice(0, 10); }
  ymd = nextBizOnOrAfter_(ymd);
  if (ymd <= todayYmd) return '';
  if (bizBetween_(todayYmd, ymd) > 85) return '';       // about 120 calendar days
  return ymd;
}

/* ---------- moved here so Node can test them: names, domains, bounces, days, segments, line scores ---------- */

function normName_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
}

function buildEmail_(pattern, first, last, domain) {
  const f = normName_(String(first || '').split(/\s+/)[0]);
  const l = normName_(String(last || '').trim().split(/\s+/).pop());
  if (!f || !domain) return '';
  if (!l && pattern !== 'first') return '';
  const m = {
    'first.last': f + '.' + l, firstlast: f + l, flast: f[0] + l, first: f, 'f.last': f[0] + '.' + l,
    firstl: f + (l ? l[0] : ''), first_last: f + '_' + l, 'last.first': l + '.' + f, lastf: l + f[0], last: l,
  };
  return m[pattern] ? m[pattern] + '@' + domain : '';
}

function domainOf_(s) {
  s = String(s || '').trim().toLowerCase();
  if (!s) return '';
  if (s.indexOf('@') !== -1) s = s.split('@').pop();
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[\/?#:]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) ? s : '';
}

function classifyBounce_(body) {
  const code = (String(body).match(/\b([245])\.(\d{1,3})\.(\d{1,3})\b/) || [''])[0];
  if (/^4\./.test(code)) return { kind: 'temporary', code };
  if (/^5\.1\.2$|^5\.4\.4$|^5\.4\.14$/.test(code) ||
      /domain (name )?(not found|couldn'?t be found|does not exist)|no such domain|DNS error|unrouteable/i.test(body)) return { kind: 'domain', code };
  return { kind: 'mailbox', code: code || '5xx' };
}

function parseDays_(s) {
  const names = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  s = String(s || 'Mon-Fri').toLowerCase().replace(/\s*(-|–|to)\s*/g, '-');
  const out = {};
  s.split(/[,;\s]+/).filter(Boolean).forEach(part => {
    const m = part.split('-');
    if (m.length === 2) {
      const a = names.indexOf(m[0].slice(0, 3)), b = names.indexOf(m[1].slice(0, 3));
      if (a < 0 || b < 0) return;
      for (let i = a, g = 0; g < 7; i = (i + 1) % 7, g++) { out[i + 1] = 1; if (i === b) break; }
    } else { const i = names.indexOf(part.slice(0, 3)); if (i >= 0) out[i + 1] = 1; }
  });
  return Object.keys(out).length ? out : { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 };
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

const STOP_ = {};
'that this with from your have been were about their there which would could just into some them they what when where while also very really since over the and for are you was our'
  .split(' ').forEach(w => { STOP_[w] = 1; });

/* ---------- send budget, caps and the bounce breaker (numbers in, numbers out) ---------- */
/** True when too many known addresses bounced: at least 3 bounces, from at least 20 sends, and 30% or more. */
function breakerTripped_(sends, bounces) { return bounces >= 3 && sends >= 20 && bounces / sends >= 0.3; }

/** Emails allowed today. With warm-up: start + step per business day since the first live send, up to the budget. */
function dailyBudget_(budget, warmup, start, step, liveDays) {
  const b = Math.max(0, Math.round(budget));
  return warmup ? Math.min(b, Math.round(start + step * liveDays)) : b;
}

/** Slots kept free for follow-ups: the larger of the minimum and pct% of the budget, never more than the budget. */
function followUpReserve_(eff, minSlots, pct) { return Math.min(eff, Math.max(Math.round(minSlots), Math.ceil(eff * pct / 100))); }

/** How many emails should have gone by now when sending in batches evenly across the window (frac 0 to 1). */
function spreadTarget_(eff, batch, frac) {
  const nb = Math.max(1, Math.ceil(eff / Math.max(1, batch)));
  return Math.min(eff, Math.ceil((Math.floor(frac * nb) + 1) * eff / nb));
}

/** Most first emails today. Normally the budget minus the follow-up reserve; late in the window the unused reserve is released. */
function firstEmailCap_(eff, reserve, manual, followUpsSent, release) {
  return Math.min(manual > 0 ? manual : eff, release ? eff - followUpsSent : eff - reserve);
}

/* ---------- integrity check: things that have drifted out of step and will not fix themselves ---------- */
const STATUSES_ = ['', 'New', 'Held', 'Ready', 'Waiting on test', 'Sent', 'Replied', 'Done', 'Bounced', 'Unsubscribed', 'Parked'];
const PATTERN_STATUSES_ = ['', 'Unknown', 'Testing', 'Verified', 'Parked'];

/**
 * d = { contacts, companies, segments: [{name, kws, text}], blocks: [{name, src}], dnc: [{email, company, _row}],
 *       fuCount, settings: { aiProvider, aiProviders, windowStart, windowEnd, skipDates } }
 * Returns [{ tab, row, id, problem, fix }]. Rows are sheet row numbers (from `_row`). Empty list = healthy.
 */
function findProblems_(d) {
  const out = [];
  const add = (tab, row, id, problem, fix) => out.push({ tab, row, id: id || '', problem, fix });
  const segByName = {}; (d.segments || []).forEach(s => { segByName[s.name] = 1; });

  // Contacts
  const seenId = {}, seenEmail = {};
  (d.contacts || []).filter(r => !isBlankRow_(r)).forEach(r => {
    const id = String(r['Contact ID'] || '').trim(), st = String(r['Status'] || '').trim();
    const em = String(r['Email'] || '').trim().toLowerCase();
    const T = 'Contacts';
    if (id) {
      if (seenId[id]) add(T, r._row, id, 'Contact ID ' + id + ' is also on row ' + seenId[id], 'Clear this Contact ID cell; the engine gives it a new one on its next run');
      else seenId[id] = r._row;
    }
    if (em) {
      if (seenEmail[em]) add(T, r._row, id, em + ' is also on row ' + seenEmail[em] + ': this person could be emailed twice', 'Delete one of the two rows');
      else seenEmail[em] = r._row;
    }
    if (STATUSES_.indexOf(st) === -1) add(T, r._row, id, 'Status "' + st + '" is not one the engine knows', 'Clear the Status cell and the engine will work it out again');
    if (st === 'Sent') {
      if (!String(r['Message ID'] || '').trim() || !String(r['Thread ID'] || '').trim()) add(T, r._row, id, 'Status is Sent but there is no Message ID or Thread ID: follow-ups and reply detection cannot find this email', 'If it was never sent, clear Status. If it was sent, follow up by hand and set Status to Done');
      if (!r['Sent at']) add(T, r._row, id, 'Status is Sent but Sent at is empty', 'Fill in Sent at, or clear Status if it was never sent');
      if (d.fuCount > 0 && (Number(r['Follow-ups sent']) || 0) < d.fuCount && !dstr_(r['Next follow-up'])) add(T, r._row, id, 'A follow-up is still owed but Next follow-up is empty, so none will be sent', 'Type a date (YYYY-MM-DD) in Next follow-up');
    }
    const so = String(r['Segment override'] || '').trim();
    if (so && !segByName[so]) add(T, r._row, id, 'Segment override "' + so + '" is not in the Segments tab', 'Fix the spelling (use the dropdown) or add the segment');
  });

  // Companies
  const coSeen = {};
  (d.companies || []).forEach(c => {
    const name = String(c['Company'] || '').trim(); if (!name) return;
    const k = key_(name), ps = String(c['Pattern status'] || '').trim();
    if (coSeen[k]) add('Companies', c._row, '', 'Company "' + name + '" is listed twice (also row ' + coSeen[k] + '): the engine only uses the first', 'Delete or merge the duplicate row');
    else coSeen[k] = c._row;
    if (PATTERN_STATUSES_.indexOf(ps) === -1) add('Companies', c._row, '', 'Pattern status "' + ps + '" is not Unknown, Testing, Verified or Parked', 'Pick a value from the dropdown');
  });

  // Do Not Contact
  (d.dnc || []).forEach(x => {
    const e = String(x.email || '').trim();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !/^@?[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(e)) add('Do Not Contact', x._row, '', '"' + e + '" is not an address, an @domain or a domain, so it will never match anyone', 'Use jo@acme.com, @acme.com or acme.com, or leave it blank and fill in Company');
  });

  // Playbook: Segments and Email Blocks
  const names = {};
  (d.segments || []).forEach(s => {
    if (names[s.name]) add('Segments', '', '', 'Segment "' + s.name + '" appears more than once', 'Rename or delete the duplicate'); names[s.name] = 1;
    if (!s.kws || !s.kws.length) add('Segments', '', '', 'Segment "' + s.name + '" has no title keywords, so only Segment override can put someone in it', 'Add keywords such as "director, head"');
    (d.blocks || []).filter(b => b.src === 'segment').forEach(b => {
      if (!String((s.text || {})[b.name] || '').trim()) add('Segments', '', '', 'Segment "' + s.name + '" has no text for "' + b.name + '": its contacts will be held', 'Write the "' + b.name + '" line for this segment');
    });
  });
  const bnames = {};
  (d.blocks || []).forEach(b => {
    const v = String(b.variant || '').trim();
    if (v && !/^[A-Za-z]$/.test(v)) add('Email Blocks', '', '', 'Block "' + b.name + '" has Variant "' + v + '": use a single letter such as A or B', 'Fix the Variant cell or clear it');
    else if (v && b.src === 'ai') add('Email Blocks', '', '', 'Block "' + b.name + '" is an AI block with Variant "' + v + '": AI blocks are shared by all variants, so the Variant is ignored', 'Clear the Variant cell, or make this a Fixed or By segment block');
  });
  (d.blocks || []).forEach(b => { if (bnames[b.name]) add('Email Blocks', '', '', 'Block "' + b.name + '" appears more than once', 'Rename or delete the duplicate'); bnames[b.name] = 1; });

  // Settings
  const s = d.settings || {};
  if (s.aiProvider && (s.aiProviders || []).indexOf(s.aiProvider) === -1) add('Settings', '', '', 'AI provider "' + s.aiProvider + '" is not one of ' + (s.aiProviders || []).join(', '), 'Pick a value from the dropdown');
  const w0 = hm_(s.windowStart, -1), w1 = hm_(s.windowEnd, -1);
  if (w0 < 0) add('Settings', '', '', 'Send window start "' + s.windowStart + '" is not a time', 'Use 24-hour time such as 08:00');
  if (w1 < 0) add('Settings', '', '', 'Send window end "' + s.windowEnd + '" is not a time', 'Use 24-hour time such as 11:00');
  if (w0 >= 0 && w1 >= 0 && w1 <= w0) add('Settings', '', '', 'Send window end (' + s.windowEnd + ') is not after the start (' + s.windowStart + ')', 'Set an end time later than the start');
  String(s.skipDates || '').split(/[,;\s]+/).filter(Boolean).forEach(p => {
    if (!/^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(p)) add('Settings', '', '', 'Skip dates has "' + p + '", which is not YYYY-MM-DD or a range YYYY-MM-DD..YYYY-MM-DD', 'Fix or delete it; it is being ignored');
  });
  return out;
}

/* ---------- A/B variants and reply stats ---------- */
/**
 * Variants are letters in the Email Blocks "Variant" column (A, B, ...), plus "Subject line B" in Settings.
 * A block with a variant is used only for contacts in that variant; a block with none is used by everyone; AI blocks
 * are always shared. Returns the sorted list of variants in play, or [] when there is nothing to compare.
 */
function variantsOf_(blocks, subjectB) {
  const set = {};
  (blocks || []).forEach(b => { const v = String(b.variant || '').trim().toUpperCase(); if (v && b.src !== 'ai') set[v] = 1; });
  if (String(subjectB || '').trim()) { set.A = 1; set.B = 1; }
  if (Object.keys(set).length) set.A = 1;   // everything without a letter is the baseline, "A"
  const list = Object.keys(set).sort();
  return list.length >= 2 ? list : [];
}

function blockApplies_(block, variant, variants) {
  const v = String(block.variant || '').trim().toUpperCase();
  return !variants || !variants.length || !v || block.src === 'ai' || v === variant;
}

/** The variant with the fewest contacts so far (ties go to the earliest letter). counts: { A: 3, B: 2 } */
function pickVariant_(variants, counts) {
  let best = variants[0];
  variants.forEach(v => { if ((counts[v] || 0) < (counts[best] || 0)) best = v; });
  return best;
}

/**
 * Reply counts per value of `field` (Segment, Variant). Sent = Sent, Replied or Done. A blank value is skipped unless
 * blankLabel is given. Returns [{ key, sent, replied }] in first-seen order.
 */
function statsBy_(recs, field, blankLabel) {
  const out = [], idx = {};
  (recs || []).forEach(r => {
    if (['Sent', 'Replied', 'Done'].indexOf(r['Status']) === -1) return;
    const k = String(r[field] || '').trim() || blankLabel || '';
    if (!k) return;
    if (!(k in idx)) { idx[k] = out.length; out.push({ key: k, sent: 0, replied: 0 }); }
    out[idx[k]].sent++; if (r['Status'] === 'Replied') out[idx[k]].replied++;
  });
  return out;
}

/* ---------- company cap over a rolling window ---------- */
/**
 * First emails already sent to each company in the last windowDays calendar days (today included).
 * Counts every contact with a Sent at date, whatever their status now. Returns { companyKey: count }.
 */
function companyRecentCounts_(recs, todayYmd, windowDays) {
  const out = {}, today = ymdToUTC_(todayYmd);
  (recs || []).forEach(r => {
    const d = dstr_(r['Sent at']); if (!d) return;
    const age = Math.round((today - ymdToUTC_(d)) / 86400000);
    if (age < 0 || age >= windowDays) return;
    const k = key_(r['Company']); if (k) out[k] = (out[k] || 0) + 1;
  });
  return out;
}

/** True when one more first email to this company is allowed. limit 0 = no cap. */
function companyCapOk_(countSoFar, limit) { return !(limit > 0) || countSoFar < limit; }
