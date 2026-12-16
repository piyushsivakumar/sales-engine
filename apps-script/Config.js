/**
 * Outreach Engine v1 — settings, constants and small helpers.
 *
 * Architecture:
 *   PROCESS = this code. Same for every user. Reads numbers from the Settings tab.
 *   CONTEXT = the tabs the user (or the AI, during setup) fills in: Email Blocks, Segments,
 *             Research Recipe, Settings text fields, and the context columns on each contact.
 * The code never makes judgement calls; the AI never does repetitive work by hand.
 */
const APP_VERSION = '1.4.0';

const TAB = {
  START: 'Start Here', DASH: 'Dashboard', CONTACTS: 'Contacts', COMPANIES: 'Companies',
  BLOCKS: 'Email Blocks', SEGMENTS: 'Segments', RECIPE: 'Research Recipe', SETTINGS: 'Settings', DNC: 'Do Not Contact', ISSUES: 'Issues', LOG: 'Event Log',
};

const CONTEXT_FIELDS = ['Company blurb', 'LinkedIn headline', 'Recent trigger', 'Common ground', 'Notes'];
const NO_FACTS = '(no usable facts)';
// Statuses the quality gate recalculates. Anything else (Sent, Replied, Bounced, Done, Parked) is history.
const GATED = ['', 'New', 'Held', 'Ready', 'Waiting on test'];
const CLOSE_DAYS = 5; // business days after the last email before a contact is marked Done

const CONTACT_COLS = ['Contact ID', 'Status', 'Why held', 'First name', 'Last name', 'Email', 'Email source', 'Title',
  'Company', 'Segment', 'Segment override', 'Variant', 'Company blurb', 'LinkedIn headline', 'Recent trigger', 'Common ground',
  'Notes', 'Research status', 'Score', 'Approved', 'Email preview', 'Sent at', 'Follow-ups sent', 'Next follow-up',
  'Reply', 'Thread ID', 'Message ID', 'Last update'];
const COMPANY_COLS = ['Company', 'Domain', 'Website', 'Email pattern', 'Pattern status', 'Patterns tried', 'Mail server', 'Notes'];
const BLOCK_COLS = ['Order', 'Block', 'Source', 'Fixed text', 'AI instruction', 'Max words', 'Min score', 'Variant'];
const RECIPE_COLS = ['Step', 'Type', 'What to look at', 'Fills field', 'Keywords'];
const DNC_COLS = ['Email or domain', 'Company', 'Reason', 'Added'];
const ISSUE_COLS = ['Checked', 'Tab', 'Row', 'Contact ID', 'Problem', 'How to fix'];
const LOG_COLS = ['When', 'Contact ID', 'Type', 'Detail'];

// [Setting, default, what it does, allowed values]
const SETTINGS_DEF = [
  ['Your name', '', 'Sender name on every email.'],
  ['Signature', '', 'Leave blank to use your Gmail signature.'],
  ['Goal', '', 'One sentence: what you want from these emails. The AI reads this.'],
  ['Tone and voice', '', 'How the AI should sound.'],
  ['Phrases to avoid', '', 'The AI never uses these.'],
  ['Subject line', '', 'Tokens: {first} {company} {title} {segment}'],
  ['Subject line B', '', 'Optional. A second subject line to compare: half your contacts get this one (variant B), the rest get Subject line. Leave blank for no test.'],
  ['Footer', '', 'Added under your signature on every email and follow-up: company name, mailing address and an opt-out line. Tokens work.'],
  ['Require footer', 'Yes', 'Yes = emails are held until the Footer has an opt-out line and a mailing address.', ['Yes', 'No']],
  ['Max words per email', 120, 'Emails longer than this are held. 0 = no limit. The footer and signature are not counted.'],
  ['Max links per email', 2, 'Emails with more links (body and footer) are held. 0 = no limit.'],
  ['Follow-ups to send', 1, '0 to 3. Sent in the same thread, only if there is no reply.'],
  ['Follow-up gaps (business days)', '5, 7, 10', 'Business days before follow-up 1, 2 and 3.'],
  ['Follow-up 1 text', '', 'Tokens work here too.'],
  ['Follow-up 2 text', '', 'Blank = reuse follow-up 1.'],
  ['Follow-up 3 text', '', 'Blank = reuse follow-up 1.'],
  ['Daily send budget', 100, 'Most emails (first + follow-ups) per day. Free Gmail allows about 100, Workspace about 1,500.'],
  ['Follow-up reserve %', 10, 'Share of the daily budget kept for follow-ups.'],
  ['Follow-up reserve minimum', 10, 'At least this many slots a day stay free for follow-ups.'],
  ['First emails per day', '', 'Blank = as many as the budget allows. A number keeps volume flat.'],
  ['Max emails per company per day', 2, 'Stops one company getting a wave of emails.'],
  ['Max first emails per company in window', 0, 'Most first emails to one company within the window below, however many contacts it has. 0 = no limit. 3 is a good start. Waiting contacts stay Ready and go out when the window moves on.'],
  ['Company window (days)', 14, 'Calendar days used by the setting above.'],
  ['Skip dates', '', 'Days the engine will not send: holidays, closures. e.g. 2026-12-25, 2027-01-01 or a range 2027-07-01..2027-07-05.'],
  ['Send days', 'Mon-Fri', 'e.g. Mon-Fri or Mon,Tue,Thu'],
  ['Send window start', '08:00', '24-hour time in this sheet\'s time zone (File > Settings).'],
  ['Send window end', '11:00', 'Emails are spread across the window in batches.'],
  ['Batch size', 10, 'Emails per batch.'],
  ['Warm-up', 'Yes', 'Start low and ramp up on a new mailbox.', ['Yes', 'No']],
  ['Warm-up start per day', 20, ''],
  ['Warm-up increase per day', 8, 'Added each sending day until the budget is reached.'],
  ['Require approval', 'No', 'Yes = a contact only sends after you type Y in Approved.', ['Yes', 'No']],
  ['Auto-write new contacts', 'Yes', 'Autopilot writes personal lines for new contacts on its own.', ['Yes', 'No']],
  ['Test mode', 'Yes', 'Yes = every email goes to your own inbox. Switch to No to go live.', ['Yes', 'No']],
  ['Sending paused', 'No', 'Set to Yes automatically when too many emails bounce. Follow-ups still go.', ['Yes', 'No']],
  ['AI provider', 'Gemini', 'Gemini (free key), OpenAI, Anthropic, or Prompt pack (copy and paste, no key).', ['Gemini', 'OpenAI', 'Anthropic', 'Prompt pack']],
  ['AI model', '', 'Blank = provider default.'],
  ['AI batch size', 10, 'Contacts per AI request.'],
  ['Max AI requests per day', 200, 'Hard cap, so costs and free limits are never exceeded.'],
  ['Minimum line score', 2, '0 blank, 1 generic, 2 specific, 3 cites a recent fact or shared ground.'],
  ['Test wait (minutes)', 30, 'After the first email to a new company, wait this long for a bounce before trusting its email pattern.'],
  ['Tests before parking a company', 3, 'Email patterns to try before giving up on a company.'],
];
// Client-facing defaults (name, signature, goal, tone, subject, follow-up texts) come from config/settings.js.
SETTINGS_DEF.forEach(d => { if (Object.prototype.hasOwnProperty.call(CLIENT_SETTINGS, d[0])) d[1] = CLIENT_SETTINGS[d[0]]; });

/* ---------- spreadsheet & time ---------- */
function ss_() { return SpreadsheetApp.getActive(); }
function tz_() { return ss_().getSpreadsheetTimeZone() || Session.getScriptTimeZone(); }
function now_() { return new Date(); }
function fmt_(d, p) { return Utilities.formatDate(d, tz_(), p); }
function today_() { return fmt_(now_(), 'yyyy-MM-dd'); }
function dstr_(v) {
  if (v instanceof Date) return fmt_(v, 'yyyy-MM-dd');
  const m = String(v || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : '';
}
function ymdToUTC_(ymd) { const p = ymd.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)); }
function addBiz_(ymd, n) {
  const d = ymdToUTC_(ymd); let k = Math.max(0, Math.round(Number(n) || 0));
  while (k > 0) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) k--; }
  return d.toISOString().slice(0, 10);
}
function bizBetween_(a, b) {
  const d = ymdToUTC_(a), e = ymdToUTC_(b); let n = 0;
  while (d < e) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}
function maxYmd_(a, b) { return !a ? b : !b ? a : (a > b ? a : b); }

/* ---------- settings ---------- */
let SET_ = null;
function settings_() {
  if (SET_) return SET_;
  const m = {};
  const sh = ss_().getSheetByName(TAB.SETTINGS);
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(r => { const k = String(r[0]).trim(); if (k) m[k] = r[1]; });
  }
  SETTINGS_DEF.forEach(d => { if (!(d[0] in m)) m[d[0]] = d[1]; });
  return (SET_ = m);
}
function sStr_(k) { const v = settings_()[k]; return v == null ? '' : String(v).trim(); }
function sNum_(k) {
  const v = settings_()[k];
  if (v === '' || v == null) { const d = SETTINGS_DEF.find(x => x[0] === k); return d && d[1] !== '' ? Number(d[1]) : 0; }
  const n = Number(String(v).replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? 0 : n;
}
function sYes_(k) { return isYes_(settings_()[k]); }
function setSetting_(k, v) {
  const sh = ss_().getSheetByName(TAB.SETTINGS); if (!sh) return;
  const vals = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
  const i = vals.findIndex(r => String(r[0]).trim() === k);
  if (i >= 0) sh.getRange(i + 2, 2).setValue(v); else sh.appendRow([k, v, '']);
  SET_ = null;
}
function gaps_() {
  const g = String(sStr_('Follow-up gaps (business days)') || '5').split(/[,;\s]+/).map(Number).filter(n => n > 0);
  while (g.length < 3) g.push(g[g.length - 1] || 5);
  return g;
}
function fuCount_() { return Math.max(0, Math.min(3, Math.round(sNum_('Follow-ups to send')))); }

/* ---------- small helpers ---------- */
function isYes_(v) { return v === true || /^(y|yes|true|1)$/i.test(String(v == null ? '' : v).trim()); }
function isEmail_(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim()); }
function key_(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toHtml_(t) { return esc_(t).replace(/\n/g, '<br>'); }
function htmlToText_(h) {
  return String(h).replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '$2: $1').replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\n{2,}/g, '\n').trim();
}
function words_(s) { return String(s || '').toLowerCase().match(/[a-z0-9]+/g) || []; }
function isReplyYes_(r) { return /^yes/i.test(String(r['Reply'] || '')); }
function props_() { return PropertiesService.getScriptProperties(); }
