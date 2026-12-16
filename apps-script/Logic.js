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
