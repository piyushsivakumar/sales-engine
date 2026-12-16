/**
 * Scheduler and sending (process).
 * Every run: follow-ups that are due go first, then first emails, inside the daily budget,
 * spread across the send window in batches, always leaving the follow-up reserve free.
 */

/* ---------- window & budget ---------- */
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
function hm_(v, dflt) {
  if (v instanceof Date) return Number(fmt_(v, 'H')) * 60 + Number(fmt_(v, 'm'));
  const m = String(v || '').match(/(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm)?/i);
  if (!m) return dflt;
  let h = Number(m[1]) % 24; const mi = Number(m[2] || 0);
  if (m[3] && /pm/i.test(m[3]) && h < 12) h += 12;
  if (m[3] && /am/i.test(m[3]) && h === 12) h = 0;
  return h * 60 + mi;
}
function windowMins_() {
  const a = hm_(settings_()['Send window start'], 480), b = hm_(settings_()['Send window end'], 660);
  return b > a ? [a, b] : [a, a + 180];
}
function nowMins_(d) { return Number(fmt_(d, 'H')) * 60 + Number(fmt_(d, 'm')); }
function isSendDay_(d) { return !!parseDays_(sStr_('Send days'))[Number(fmt_(d, 'u'))] && !isSkipDate_(fmt_(d, 'yyyy-MM-dd'), sStr_('Skip dates')); }
function inWindow_(d) { const w = windowMins_(), n = nowMins_(d); return isSendDay_(d) && n >= w[0] && n < w[1]; }
function windowFrac_(d) { const w = windowMins_(); return (nowMins_(d) - w[0]) / (w[1] - w[0]); }

function effBudget_() {
  const b = Math.max(0, Math.round(sNum_('Daily send budget')));
  if (!sYes_('Warm-up')) return b;
  const first = props_().getProperty('firstLiveDay');
  const days = first ? bizBetween_(first, today_()) : 0;
  return Math.min(b, Math.round(sNum_('Warm-up start per day') + sNum_('Warm-up increase per day') * days));
}
function reserve_(eff) {
  return Math.min(eff, Math.max(Math.round(sNum_('Follow-up reserve minimum')), Math.ceil(eff * sNum_('Follow-up reserve %') / 100)));
}

/* ---------- daily counters ---------- */
function counters_() {
  const v = props_().getProperty('cnt:' + today_());
  return v ? JSON.parse(v) : { total: 0, first: 0, fu: 0 };
}
function saveCounters_(c) {
  const p = props_(); p.setProperty('cnt:' + today_(), JSON.stringify(c));
  const keep = addBiz_(today_(), 0);
  Object.keys(p.getProperties()).forEach(k => { if (/^cnt:/.test(k) && k.slice(4) < addDays_(keep, -7)) p.deleteProperty(k); });
}
function addDays_(ymd, n) { const d = ymdToUTC_(ymd); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/* ---------- main send step ---------- */
function sendDue_(ct, pb, co) {
  const now = now_(), today = today_(), test = sYes_('Test mode');
  const c = counters_();
  const eff = effBudget_(); if (eff <= 0) return;
  let quota = 100000; try { quota = MailApp.getRemainingDailyQuota(); } catch (e) { /* keep default */ }
  const frac = Math.max(0, Math.min(1, windowFrac_(now)));
  const batch = Math.max(1, Math.round(sNum_('Batch size')));
  const nb = Math.max(1, Math.ceil(eff / batch));
  const target = Math.min(eff, Math.ceil((Math.floor(frac * nb) + 1) * eff / nb)); // even spread across the window
  let room = Math.min(target - c.total, quota - 1, eff - c.total); // keep 1 for a pause notice
  if (room <= 0) return;
  const R = reserve_(eff);
  const manual = Math.round(sNum_('First emails per day'));
  const release = frac >= 0.8; // last part of the window: unused reserve goes to first emails
  const firstCap = Math.min(manual > 0 ? manual : eff, release ? eff - c.fu : eff - R);
  const fuCount = fuCount_();
  const deadline = Date.now() + 240000;

  // 1) follow-ups due
  const due = ct.recs.filter(r => r['Status'] === 'Sent' && !isReplyYes_(r) && r['Message ID'] && !isSuppressed_(r['Email'], r['Company'], dnc_()) &&
      (Number(r['Follow-ups sent']) || 0) < fuCount && dstr_(r['Next follow-up']) && dstr_(r['Next follow-up']) <= today)
    .sort((a, b) => (dstr_(a['Next follow-up']) < dstr_(b['Next follow-up']) ? -1 : 1));
  for (const r of due) {
    if (room <= 0 || Date.now() > deadline) break;
    try { sendFollowup_(r, fuCount); c.total++; c.fu++; room--; saveCounters_(c); }
    catch (e) { r['Why held'] = 'Follow-up failed: ' + e.message; log_(r['Contact ID'], 'error', 'follow-up: ' + e.message); }
  }
  if (sYes_('Sending paused')) { saveCounters_(c); return; }

  // 2) first emails
  const perCo = Math.max(1, Math.round(sNum_('Max emails per company per day')));
  const coToday = {};
  ct.recs.forEach(r => { if (r['Sent at'] && dstr_(r['Sent at']) === today) { const k = key_(r['Company']); coToday[k] = (coToday[k] || 0) + 1; } });
  const testing = {};
  co.t.recs.forEach(x => { if (x['Pattern status'] === 'Testing') testing[key_(x['Company'])] = 1; });
  for (const r of ct.recs.filter(x => x['Status'] === 'Ready')) {
    if (room <= 0 || c.first >= firstCap || Date.now() > deadline) break;
    const k = key_(r['Company']);
    if ((coToday[k] || 0) >= perCo) continue;
    let madeTest = false;
    if (!test && r['Email source'] === 'Guess') {
      const comp = co.get(r['Company']);
      if (testing[k]) { r['Status'] = 'Waiting on test'; r['Why held'] = 'Waiting to see if the test email to ' + r['Company'] + ' bounces'; continue; }
      if (comp && comp['Pattern status'] !== 'Verified') { comp['Pattern status'] = 'Testing'; r['Email source'] = 'Testing'; testing[k] = 1; madeTest = true; }
    }
    let ok = false;
    try { ok = sendFirst_(r, pb); }
    catch (e) { r['Status'] = 'Held'; r['Why held'] = 'Send failed: ' + e.message; log_(r['Contact ID'], 'error', 'send: ' + e.message); }
    if (ok) { c.total++; c.first++; room--; coToday[k] = (coToday[k] || 0) + 1; saveCounters_(c); }
    else if (madeTest) { const comp = co.get(r['Company']); comp['Pattern status'] = 'Unknown'; r['Email source'] = 'Guess'; delete testing[k]; }
  }
  saveCounters_(c);
}

/* ---------- sending ---------- */
let SIG_ = null;
function signature_() {
  if (SIG_) return SIG_;
  const s = sStr_('Signature');
  if (s) return (SIG_ = { text: s, html: toHtml_(s) });
  try {
    const list = Gmail.Users.Settings.SendAs.list('me').sendAs || [];
    const p = list.find(x => x.isPrimary) || list[0];
    if (p && p.signature) return (SIG_ = { html: p.signature, text: htmlToText_(p.signature) });
  } catch (e) { /* Gmail service off: no signature */ }
  return (SIG_ = { text: '', html: '' });
}

function sendFirst_(r, pb) {
  const ev = evaluate_(r, pb);
  if (ev.why.length || ev.pending) return false;
  const test = sYes_('Test mode');
  const me = Session.getEffectiveUser().getEmail();
  const sig = signature_();
  const real = String(r['Email']).trim();
  let to = real, subject = ev.subject, pre = '', preH = '';
  if (test && !/bouncetest/i.test(real)) {
    pre = '[TEST MODE: this would have gone to ' + real + ']\n\n';
    preH = '<p style="color:#888;font-size:12px">TEST MODE: this would have gone to ' + esc_(real) + '</p>';
    subject = '[TEST to ' + real + '] ' + subject; to = me;
  }
  const opts = { htmlBody: preH + toHtml_(ev.body) + (sig.html ? '<br><br>' + sig.html : '') + (ev.footer ? '<br><br>' + toHtml_(ev.footer) : '') };
  const name = sStr_('Your name'); if (name) opts.name = name;
  const msg = GmailApp.createDraft(to, subject, pre + ev.body + (sig.text ? '\n\n' + sig.text : '') + (ev.footer ? '\n\n' + ev.footer : ''), opts).send();
  const fuCount = fuCount_();
  r['Status'] = 'Sent'; r['Sent at'] = now_(); r['Why held'] = '';
  r['Thread ID'] = msg.getThread().getId(); r['Message ID'] = msg.getId();
  r['Follow-ups sent'] = 0;
  r['Next follow-up'] = addBiz_(today_(), fuCount > 0 ? gaps_()[0] : CLOSE_DAYS);
  r['Last update'] = now_();
  if (!test && !props_().getProperty('firstLiveDay')) props_().setProperty('firstLiveDay', today_());
  log_(r['Contact ID'], 'sent', (r['Email source'] || 'Provided') + ' | ' + (test ? 'test mode' : 'live') + ' | ' + real);
  return true;
}

function encodeHeader_(s) {
  return /^[\x20-\x7E]*$/.test(s) ? s : '=?UTF-8?B?' + Utilities.base64Encode(s, Utilities.Charset.UTF_8) + '?=';
}
function messageIdHeader_(m) {
  const raw = m.getRawContent();
  const x = raw.match(/^Message-ID:\s*(<[^>\r\n]+>)/im);
  return x ? x[1] : '';
}

/** Follow-up as a real reply in the same thread (Advanced Gmail service). */
function sendFollowup_(r, fuCount) {
  const n = Number(r['Follow-ups sent']) || 0;
  const tpl = sStr_('Follow-up ' + (n + 1) + ' text') || sStr_('Follow-up 1 text') || 'Hi {first}, bumping this in case it got buried.';
  const text = fill_(tpl, r, r['Segment']);
  const orig = GmailApp.getMessageById(String(r['Message ID']));
  const test = sYes_('Test mode'), me = Session.getEffectiveUser().getEmail();
  const real = String(r['Email']).trim();
  let to = real, banner = '';
  if (test && !/bouncetest/i.test(real)) { banner = '<p style="color:#888;font-size:12px">TEST MODE: follow-up ' + (n + 1) + ' would have gone to ' + esc_(real) + '</p>'; to = me; }
  const sig = signature_();
  const subj = orig.getSubject() || '';
  const replySubject = /^re:/i.test(subj) ? subj : 'Re: ' + subj;
  const name = sStr_('Your name');
  const mid = messageIdHeader_(orig);
  const headers = [
    'From: ' + (name ? encodeHeader_(name) + ' <' + me + '>' : me),
    'To: ' + to, 'Subject: ' + encodeHeader_(replySubject),
    'MIME-Version: 1.0', 'Content-Type: text/html; charset="UTF-8"',
  ];
  if (mid) headers.push('In-Reply-To: ' + mid, 'References: ' + mid);
  const footer = fill_(sStr_('Footer'), r, r['Segment']);
  const html = banner + toHtml_(text) + (sig.html ? '<br><br>' + sig.html : '') + (footer ? '<br><br>' + toHtml_(footer) : '');
  Gmail.Users.Messages.send({ raw: Utilities.base64EncodeWebSafe(headers.join('\r\n') + '\r\n\r\n' + html, Utilities.Charset.UTF_8), threadId: orig.getThread().getId() }, 'me');
  r['Follow-ups sent'] = n + 1;
  r['Next follow-up'] = addBiz_(today_(), n + 1 < fuCount ? gaps_()[n + 1] : CLOSE_DAYS);
  r['Last update'] = now_();
  log_(r['Contact ID'], 'followup', 'Follow-up ' + (n + 1) + (test ? ' | test mode' : ' | live'));
}

/* ---------- replies ---------- */
function processReplies_(ct) {
  const byThread = {};
  ct.recs.forEach(r => { if (r['Thread ID'] && (r['Status'] === 'Sent' || r['Status'] === 'Done')) byThread[String(r['Thread ID'])] = r; });
  if (!Object.keys(byThread).length) return;
  const me = Session.getEffectiveUser().getEmail().toLowerCase();
  const props = props_(), seen = JSON.parse(props.getProperty('seenReplies') || '{}');
  let changed = false;
  GmailApp.search('newer_than:3d -from:me', 0, 100).forEach(th => {
    const r = byThread[th.getId()]; if (!r) return;
    th.getMessages().forEach(m => {
      const id = m.getId(); if (seen[id]) return;
      const from = String(m.getFrom() || '').toLowerCase();
      if (from.indexOf(me) !== -1 || /mailer-daemon|postmaster/.test(from)) return;
      seen[id] = Date.now(); changed = true;
      const subj = m.getSubject() || '', full = (m.getPlainBody() || '').slice(0, 1500);
      const kind = classifyReply_(subj, full);
      if (kind === 'auto-reply') {
        if (!/^auto/i.test(String(r['Reply'] || ''))) {
          // Out of office: if the message says when they are back, follow up then. Otherwise wait 3 business days.
          const back = parseReturnDate_(subj + '\n' + newText_(full), today_());
          const next = dstr_(r['Next follow-up']);
          r['Reply'] = 'Auto-reply' + (back ? ' (back ' + back + ')' : '');
          r['Next follow-up'] = back ? maxYmd_(back, next) : addBiz_(maxYmd_(today_(), next), 3);
          log_(r['Contact ID'], 'auto-reply', (back ? 'back ' + back + ' | ' : '') + subj.slice(0, 120));
        }
      } else if (kind === 'unsubscribe') {
        r['Reply'] = 'Unsubscribed'; r['Status'] = 'Unsubscribed'; r['Why held'] = ''; r['Last update'] = now_();
        addDnc_(r['Email'], r['Company'], 'Asked to stop (reply on ' + today_() + ')');
        log_(r['Contact ID'], 'unsubscribe', subj.slice(0, 120));
      } else {
        r['Reply'] = 'Yes'; r['Status'] = 'Replied'; r['Why held'] = ''; r['Last update'] = now_();
        log_(r['Contact ID'], 'reply', subj.slice(0, 120));
      }
    });
  });
  if (changed) {
    const cutoff = Date.now() - 14 * 86400000;
    Object.keys(seen).forEach(k => { if (seen[k] < cutoff) delete seen[k]; });
    props.setProperty('seenReplies', JSON.stringify(seen));
  }
}