/**
 * Email finding (process): domain clean-up, pattern guessing, mail-server check,
 * one test email per new company, and the bounce ladder (try next pattern, park after N).
 */
const PATTERNS = ['first.last', 'firstlast', 'flast', 'first', 'f.last', 'firstl', 'first_last', 'last.first', 'lastf', 'last'];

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

/** true / false / null (could not check). Uses Google's public DNS-over-HTTPS. */
function hasMx_(domain) {
  try {
    const r = UrlFetchApp.fetch('https://dns.google/resolve?name=' + encodeURIComponent(domain) + '&type=MX', { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return null;
    const j = JSON.parse(r.getContentText());
    return !!(j.Answer && j.Answer.some(a => a.type === 15));
  } catch (e) { return null; }
}

/** Fills missing emails from each company's pattern; marks user-provided ones. */
function assignEmails_(ct, co, noNetwork) {
  let mxChecks = 0;
  ct.recs.forEach(r => {
    if (isBlankRow_(r) || GATED.indexOf(String(r['Status'] || '')) === -1) return;
    const email = String(r['Email'] || '').trim();
    if (email && !r['Email source']) r['Email source'] = 'Provided';
    const comp = r['Company'] ? co.ensure(r['Company']) : null;
    if (email || !comp) return;
    if (comp['Pattern status'] === 'Parked') return;
    const dom = domainOf_(comp['Domain'] || comp['Website']);
    if (!dom) return;
    if (!comp['Domain']) comp['Domain'] = dom;
    if (!comp['Mail server'] && !noNetwork && mxChecks < 25) {
      mxChecks++;
      const mx = hasMx_(dom);
      comp['Mail server'] = mx === true ? 'Yes' : mx === false ? 'No' : '';
    }
    if (comp['Mail server'] === 'No') return;
    if (!comp['Email pattern']) comp['Email pattern'] = 'first.last';
    if (!comp['Pattern status']) comp['Pattern status'] = 'Unknown';
    const guess = buildEmail_(comp['Email pattern'], r['First name'], r['Last name'], dom);
    if (!guess) return;
    r['Email'] = guess;
    r['Email source'] = comp['Pattern status'] === 'Verified' ? 'Verified' : 'Guess';
  });
}

/** A company's test email has had time to bounce and did not: trust the pattern. */
function resolveTests_(ct, co) {
  const wait = Math.max(1, sNum_('Test wait (minutes)')) * 60000, now = now_().getTime();
  co.t.recs.forEach(c => {
    if (c['Pattern status'] !== 'Testing') return;
    const k = key_(c['Company']);
    const atCo = ct.recs.filter(r => key_(r['Company']) === k);
    const test = atCo.find(r => r['Email source'] === 'Testing' && r['Status'] === 'Sent');
    if (!test) { // safety: a test that never went out must not block the company
      c['Pattern status'] = 'Unknown';
      atCo.forEach(r => { if (r['Email source'] === 'Testing') r['Email source'] = 'Guess'; if (r['Status'] === 'Waiting on test') r['Status'] = ''; });
      return;
    }
    const sentAt = test['Sent at'] instanceof Date ? test['Sent at'].getTime() : Date.parse(test['Sent at']);
    if (!sentAt || now - sentAt < wait) return;
    c['Pattern status'] = 'Verified';
    atCo.forEach(r => {
      if (r['Email source'] === 'Guess' || r['Email source'] === 'Testing') r['Email source'] = 'Verified';
      if (r['Status'] === 'Waiting on test') r['Status'] = '';
    });
    log_(test['Contact ID'], 'pattern-verified', c['Company'] + ': ' + c['Email pattern']);
  });
}

/* ---------- bounces ---------- */
function classifyBounce_(body) {
  const code = (String(body).match(/\b([245])\.(\d{1,3})\.(\d{1,3})\b/) || [''])[0];
  if (/^4\./.test(code)) return { kind: 'temporary', code };
  if (/^5\.1\.2$|^5\.4\.4$|^5\.4\.14$/.test(code) ||
      /domain (name )?(not found|couldn'?t be found|does not exist)|no such domain|DNS error|unrouteable/i.test(body)) return { kind: 'domain', code };
  return { kind: 'mailbox', code: code || '5xx' };
}

function processBounces_(ct, co) {
  const sent = {};
  ct.recs.forEach(r => { if (r['Status'] === 'Sent' && r['Email']) sent[String(r['Email']).toLowerCase().trim()] = r; });
  if (!Object.keys(sent).length) return;
  const props = props_(), seen = JSON.parse(props.getProperty('seenBounces') || '{}');
  let changed = false;
  const threads = GmailApp.search('from:(mailer-daemon OR postmaster) newer_than:3d', 0, 50);
  threads.forEach(th => th.getMessages().forEach(m => {
    const id = m.getId(); if (seen[id]) return;
    seen[id] = Date.now(); changed = true;
    const body = m.getPlainBody() || '';
    const low = body.toLowerCase();
    let addr = '';
    const mm = body.match(/Final-Recipient:\s*rfc822;\s*<?([^\s>]+@[^\s>]+)/i) ||
               body.match(/(?:wasn'?t delivered to|delivered to)\s+<?([^\s<>]+@[^\s<>]+?)>?[\s.,]/i);
    if (mm && sent[mm[1].toLowerCase()]) addr = mm[1].toLowerCase();
    if (!addr) addr = Object.keys(sent).find(e => low.indexOf(e) !== -1) || '';
    if (!addr) return;
    const cls = classifyBounce_(body);
    const r = sent[addr];
    if (cls.kind === 'temporary') { log_(r['Contact ID'], 'bounce-temporary', cls.code); return; }
    handleBounce_(r, cls, ct, co);
    delete sent[addr];
  }));
  if (changed) {
    const cutoff = Date.now() - 7 * 86400000;
    Object.keys(seen).forEach(k => { if (seen[k] < cutoff) delete seen[k]; });
    props.setProperty('seenBounces', JSON.stringify(seen));
  }
}

function handleBounce_(r, cls, ct, co) {
  const src = String(r['Email source'] || ''), cid = r['Contact ID'];
  const comp = co.get(r['Company']);
  const reason = cls.kind + ' ' + cls.code;
  if (cls.kind === 'domain') {
    r['Status'] = 'Bounced'; r['Why held'] = 'Bounced: the domain does not accept mail (' + cls.code + ')';
    if (comp) comp['Mail server'] = 'No';
    log_(cid, 'bounce-domain', src + ' | ' + reason);
    return;
  }
  log_(cid, 'bounce-mailbox', src + ' | ' + reason + ' | ' + r['Email']);
  if (src === 'Testing' && comp) {
    const tried = String(comp['Patterns tried'] || '').split(/[,\s]+/).filter(Boolean);
    const p = comp['Email pattern'] || 'first.last';
    if (tried.indexOf(p) === -1) tried.push(p);
    comp['Patterns tried'] = tried.join(', ');
    if (tried.length >= Math.max(1, sNum_('Tests before parking a company'))) {
      comp['Pattern status'] = 'Parked';
      r['Status'] = 'Parked'; r['Why held'] = 'Company parked after ' + tried.length + ' email patterns bounced';
      log_(cid, 'company-parked', comp['Company'] + ' | tried ' + comp['Patterns tried']);
      return;
    }
    const next = PATTERNS.find(x => tried.indexOf(x) === -1);
    comp['Email pattern'] = next; comp['Pattern status'] = 'Unknown';
    const k = key_(r['Company']), dom = domainOf_(comp['Domain'] || comp['Website']);
    ct.recs.forEach(x => {
      if (key_(x['Company']) !== k) return;
      const isThis = x === r;
      if (!isThis && x['Email source'] !== 'Guess') return;
      if (!isThis && GATED.indexOf(String(x['Status'] || '')) === -1) return;
      x['Email'] = buildEmail_(next, x['First name'], x['Last name'], dom);
      x['Email source'] = 'Guess';
      if (x['Status'] === 'Waiting on test') x['Status'] = '';
    });
    // retry this same person on the next pattern
    r['Status'] = ''; r['Sent at'] = ''; r['Thread ID'] = ''; r['Message ID'] = '';
    r['Follow-ups sent'] = ''; r['Next follow-up'] = ''; r['Why held'] = '';
    log_(cid, 'pattern-retry', comp['Company'] + ': next pattern ' + next);
    return;
  }
  // Provided or verified address bounced: the person has probably left.
  r['Status'] = 'Bounced'; r['Why held'] = 'Bounced: address not found (' + cls.code + ')';
}

/** Pauses first emails when too many verified addresses bounce in 24 hours. */
function checkBreaker_() {
  if (sYes_('Sending paused')) return;
  const ev = recentEvents_(24);
  // Test emails to new companies (source Testing) are part of the ladder and never count here.
  const sends = ev.filter(e => e.type === 'sent' && /^(Provided|Verified) \| live/.test(e.detail)).length;
  const bounces = ev.filter(e => e.type === 'bounce-mailbox' && /^(Provided|Verified)/.test(e.detail)).length;
  if (bounces >= 3 && sends >= 20 && bounces / sends >= 0.3) {
    setSetting_('Sending paused', 'Yes');
    log_('', 'paused', bounces + ' bounces out of ' + sends + ' sends in 24h');
    try {
      MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Outreach Engine paused first emails',
        bounces + ' of your last ' + sends + ' emails to known addresses bounced in 24 hours, so first emails are paused to protect your Gmail.\n\n' +
        'Follow-ups still go out. Check the Event Log, fix the list, then use Outreach > Resume sending.');
    } catch (e) { /* quota */ }
  }
}