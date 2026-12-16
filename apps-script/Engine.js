/**
 * Autopilot loop, menu and dashboard.
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu(sYes_('Test mode') ? 'Outreach (test mode)' : 'Outreach')
    .addItem('1. Set up or repair the sheet', 'setupSheet')
    .addSubMenu(ui.createMenu('2. Load a playbook')
      .addItem('Sales (B2B)', 'presetSales').addItem('Job seeker', 'presetJob').addItem('Partnerships', 'presetPartner')
      .addItem('Networking', 'presetNetwork').addItem('Customer reactivation', 'presetReactivate').addSeparator()
      .addItem('Worked example with sample contacts (roofing company)', 'presetExample'))
    .addItem('3. Set AI key', 'setAiKey')
    .addSeparator()
    .addItem('Research contacts with little context', 'researchNow')
    .addItem('Write personal lines', 'writeLinesNow')
    .addItem('Rewrite lines for selected rows', 'rewriteSelected')
    .addItem('Prompt pack (free AI, copy and paste)', 'showPromptPack')
    .addSeparator()
    .addItem('Preview selected contact to my inbox', 'previewSelected')
    .addItem('Refresh statuses and dashboard', 'refreshNow')
    .addItem('Check the sheet for problems', 'checkSheet')
    .addSeparator()
    .addItem('Turn on autopilot', 'startAutopilot')
    .addItem('Turn off autopilot', 'stopAutopilot')
    .addItem('Resume sending after a pause', 'resumeSending')
    .addToUi();
}

/** Runs every 10 minutes once autopilot is on. */
function runEngine() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    SET_ = null; DNC_ = null;
    syncColumns_();
    const pb = loadPlaybook_(), co = readCompanies_(), ct = readTable_(TAB.CONTACTS);
    processBounces_(ct, co);
    processReplies_(ct);
    resolveTests_(ct, co);
    assignIds_(ct);
    assignEmails_(ct, co);
    refreshContacts_(ct, pb, co);
    if (inWindow_(now_())) sendDue_(ct, pb, co);
    refreshContacts_(ct, pb, co);
    flushTable_(ct); flushTable_(co.t); flushLog_();
    checkBreaker_(); flushLog_();
    if (sYes_('Auto-write new contacts') && aiReady_()) {
      try { generateLines_(2); } catch (e) { log_('', 'ai-error', e.message); flushLog_(); }
    }
    if (props_().getProperty('integrityDay') !== today_()) {
      try { log_('', 'integrity', checkIntegrity_() + ' problem(s) found'); } catch (e) { log_('', 'error', 'integrity check: ' + e.message); }
      flushLog_();
    }
    updateDashboard_();
  } finally { lock.releaseLock(); }
}

function refreshAll_(noNetwork) {
  SET_ = null; DNC_ = null;
  syncColumns_();
  const pb = loadPlaybook_(), co = readCompanies_(), ct = readTable_(TAB.CONTACTS);
  assignIds_(ct);
  assignEmails_(ct, co, noNetwork);
  resolveTests_(ct, co);
  refreshContacts_(ct, pb, co);
  flushTable_(ct); flushTable_(co.t); flushLog_();
}

/** Simple trigger: keeps status, reason and preview current while you type. */
function onEdit(e) {
  try {
    const name = e.range.getSheet().getName();
    if ([TAB.CONTACTS, TAB.BLOCKS, TAB.SEGMENTS, TAB.SETTINGS, TAB.COMPANIES].indexOf(name) === -1) return;
    if (name === TAB.CONTACTS && e.range.getRow() < 2) return;
    const pb = loadPlaybook_(), co = readCompanies_(), ct = readTable_(TAB.CONTACTS);
    assignIds_(ct); assignEmails_(ct, co, true); refreshContacts_(ct, pb, co);
    flushTable_(ct); flushTable_(co.t);
  } catch (err) { /* never block editing */ }
}

/* ---------- menu actions ---------- */
function ui_() { return SpreadsheetApp.getUi(); }
function refreshNow() { refreshAll_(); updateDashboard_(); SpreadsheetApp.getActive().toast('Statuses and dashboard refreshed.', 'Outreach', 5); }
function researchNow() {
  try { ui_().alert(researchContacts_(40) + '\n\nRun it again for the next 40.'); updateDashboard_(); }
  catch (e) { ui_().alert(e.message); }
}
function writeLinesNow() {
  if (provider_() === 'Prompt pack') { showPromptPack(); return; }
  refreshAll_();
  try { ui_().alert(generateLines_(10)); updateDashboard_(); } catch (e) { ui_().alert(e.message); }
}
function rewriteSelected() {
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== TAB.CONTACTS) { ui_().alert('Select one or more rows in the Contacts tab first.'); return; }
  const rg = sh.getActiveRange(), first = Math.max(2, rg.getRow()), last = rg.getLastRow();
  const pb = loadPlaybook_(), ai = aiBlocks_(pb), ct = readTable_(TAB.CONTACTS);
  const ids = {};
  ct.recs.forEach(r => { if (r._row >= first && r._row <= last) { ai.forEach(b => { r['AI: ' + b.name] = ''; }); ids[r['Contact ID']] = 1; } });
  flushTable_(ct);
  if (provider_() === 'Prompt pack') { showPromptPack(); return; }
  try { ui_().alert(generateLines_(5, ids)); } catch (e) { ui_().alert(e.message); }
}
function previewSelected() {
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== TAB.CONTACTS) { ui_().alert('Select a row in the Contacts tab first.'); return; }
  const row = sh.getActiveRange().getRow();
  const pb = loadPlaybook_(), ct = readTable_(TAB.CONTACTS);
  const r = ct.recs.find(x => x._row === row); if (!r) return;
  const ev = evaluate_(r, pb), sig = signature_(), me = Session.getEffectiveUser().getEmail();
  GmailApp.sendEmail(me, '[PREVIEW] ' + ev.subject, ev.body + (sig.text ? '\n\n' + sig.text : '') + (ev.footer ? '\n\n' + ev.footer : ''), {
    htmlBody: '<p style="color:#888">Preview of the email to ' + esc_(r['Email']) + (ev.why.length ? '. Held: ' + esc_(ev.why.join('; ')) : '') + '</p>' + toHtml_(ev.body) + (sig.html ? '<br><br>' + sig.html : '') + (ev.footer ? '<br><br>' + toHtml_(ev.footer) : ''),
  });
  SpreadsheetApp.getActive().toast('Preview sent to ' + me, 'Outreach', 5);
}
function setAiKey() {
  const ui = ui_(), prov = provider_();
  if (prov === 'Prompt pack') { ui.alert('AI provider is "Prompt pack", which needs no key. To use a key, change AI provider in Settings first.'); return; }
  const help = { Gemini: 'Free key: aistudio.google.com > Get API key.', OpenAI: 'platform.openai.com > API keys (paid).', Anthropic: 'console.anthropic.com > API keys (paid).' }[prov];
  const r = ui.prompt('Set ' + prov + ' key', help + '\nThe key is stored in this script\'s private properties, never in the sheet. Leave blank to remove it.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const k = r.getResponseText().trim();
  if (k) props_().setProperty('AI_KEY_' + prov, k); else props_().deleteProperty('AI_KEY_' + prov);
  ui.alert(k ? prov + ' key saved.' : prov + ' key removed.');
}
function startAutopilot() {
  stopAutopilot(true);
  ScriptApp.newTrigger('runEngine').timeBased().everyMinutes(10).create();
  runEngine();
  const w = windowMins_(), pad = n => String(n).padStart(2, '0');
  ui_().alert('Autopilot is on. It checks every 10 minutes.\n\n' +
    (sYes_('Test mode') ? 'TEST MODE: every email goes to your own inbox. Set Test mode to No in Settings to go live.\n\n' : 'LIVE: emails go to your contacts.\n\n') +
    'Sends on ' + sStr_('Send days') + ' between ' + pad(Math.floor(w[0] / 60)) + ':' + pad(w[0] % 60) + ' and ' + pad(Math.floor(w[1] / 60)) + ':' + pad(w[1] % 60) + ' (' + tz_() + ').');
}
function stopAutopilot(silent) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'runEngine').forEach(t => ScriptApp.deleteTrigger(t));
  if (silent !== true) ui_().alert('Autopilot is off. Nothing will send until you turn it on again.');
}
function resumeSending() {
  setSetting_('Sending paused', 'No'); log_('', 'resumed', 'by user'); flushLog_();
  ui_().alert('First emails will resume on the next run.');
}

/* ---------- dashboard ---------- */
function updateDashboard_() {
  SET_ = null;
  const sh = ss_().getSheetByName(TAB.DASH); if (!sh) return;
  const ct = readTable_(TAB.CONTACTS), today = today_();
  const recs = ct.recs.filter(r => !isBlankRow_(r));
  const count = {}; recs.forEach(r => { const s = String(r['Status'] || 'New'); count[s] = (count[s] || 0) + 1; });
  const c = counters_(), eff = effBudget_(), R = reserve_(eff);
  let quota = ''; try { quota = MailApp.getRemainingDailyQuota(); } catch (e) { quota = 'unknown'; }
  const fuCount = fuCount_();
  const dueToday = recs.filter(r => r['Status'] === 'Sent' && !isReplyYes_(r) && (Number(r['Follow-ups sent']) || 0) < fuCount && dstr_(r['Next follow-up']) && dstr_(r['Next follow-up']) <= today).length;
  const left = recs.filter(r => GATED.indexOf(String(r['Status'] || '')) !== -1).length;
  const manual = Math.round(sNum_('First emails per day'));
  const perDay = Math.max(1, Math.min(manual > 0 ? manual : eff, eff - R));
  const auto = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'runEngine');
  const capLimit = Math.max(0, Math.round(sNum_('Max first emails per company in window'))), capDays = Math.max(1, Math.round(sNum_('Company window (days)')));
  const coRecent = capLimit > 0 ? companyRecentCounts_(recs, today, capDays) : {};
  const capWaiting = capLimit > 0 ? recs.filter(r => r['Status'] === 'Ready' && !companyCapOk_(coRecent[key_(r['Company'])] || 0, capLimit)).length : 0;
  const why = {};
  recs.filter(r => r['Status'] === 'Held').forEach(r => { const k = String(r['Why held'] || '').split(';')[0].split(':')[0].replace(/\(score \d\)/, '').trim(); if (k) why[k] = (why[k] || 0) + 1; });
  const pct = x => Math.round(x.replied / x.sent * 100) + '%';
  const segStats = statsBy_(recs, 'Segment', 'Unassigned'), varStats = statsBy_(recs, 'Variant');
  const rows = [
    ['Outreach Engine', '', 'Updated ' + fmt_(now_(), 'EEE MMM d, HH:mm')],
    ['', '', ''],
    ['Sending', '', ''],
    ['Mode', sYes_('Test mode') ? 'TEST MODE: every email goes to you' : 'Live', ''],
    ['Autopilot', auto ? (sYes_('Sending paused') ? 'On, but first emails are PAUSED (bounces). Outreach > Resume sending' : 'On') : 'Off: Outreach > Turn on autopilot', ''],
    ['Sheet problems', integrityText_(), 'Checked once a day. Outreach > Check the sheet for problems'],
    ['Sent today', c.total + ' of ' + eff, c.first + ' first emails, ' + c.fu + ' follow-ups'],
    ['Kept for follow-ups each day', R, 'Unused slots go to first emails late in the window'],
    ['Gmail sends left today', quota, ''],
    ['Follow-ups due today', dueToday, ''],
    ...(capLimit > 0 ? [['Waiting on the company limit', capWaiting, 'Max ' + capLimit + ' first emails per company in ' + capDays + ' days']] : []),
    ['AI requests today', aiCount_() + ' of ' + sNum_('Max AI requests per day'), provider_()],
    ['', '', ''],
    ['Contacts', recs.length, ''],
  ];
  ['Ready', 'New', 'Held', 'Waiting on test', 'Sent', 'Replied', 'Done', 'Bounced', 'Unsubscribed', 'Parked'].forEach(s => rows.push(['   ' + s, count[s] || 0, '']));
  rows.push(['', '', ''], ['Forecast', '', ''],
    ['First emails still to send', left, ''],
    ['First emails per day (steady)', perDay, eff < sNum_('Daily send budget') ? 'Warm-up is on: rising each day' : ''],
    ['Sending days to finish first emails', Math.ceil(left / perDay), 'Follow-ups add about ' + (fuCount ? fuCount * 5 : 0) + '+ business days after that'],
    ['', '', ''], ['Why emails are held', '', '']);
  const whyRows = Object.keys(why).sort((a, b) => why[b] - why[a]).slice(0, 6);
  if (!whyRows.length) rows.push(['   Nothing held', '', '']);
  whyRows.forEach(k => rows.push(['   ' + k, why[k], '']));
  rows.push(['', '', ''], ['Replies by segment', 'Replied / sent', 'Reply rate']);
  if (!segStats.length) rows.push(['   Appears once emails go out', '', '']);
  segStats.forEach(x => rows.push(['   ' + x.key, x.replied + ' / ' + x.sent, pct(x)]));
  if (varStats.length) {
    rows.push(['', '', ''], ['Replies by variant (A/B test)', 'Replied / sent', 'Reply rate']);
    varStats.forEach(x => rows.push(['   ' + x.key, x.replied + ' / ' + x.sent, pct(x)]));
  }
  sh.clearContents();
  sh.getRange(1, 1, rows.length, 3).setValues(rows);
}
/* ---------- integrity check ---------- */
function integrityText_() {
  const n = props_().getProperty('integrityCount');
  return n === null ? 'Not checked yet' : Number(n) ? n + ': see the Issues tab' : 'None';
}

/** Looks for things that drifted out of step (duplicates, orphans, bad values), writes them to the Issues tab. Returns the count. */
function checkIntegrity_() {
  SET_ = null; DNC_ = null;
  const ss = ss_();
  const ct = readTable_(TAB.CONTACTS), co = readTable_(TAB.COMPANIES), pb = loadPlaybook_();
  const dncT = ss.getSheetByName(TAB.DNC) ? readTable_(TAB.DNC) : { recs: [] };
  const ai = SETTINGS_DEF.find(x => x[0] === 'AI provider');
  const found = findProblems_({
    contacts: ct.recs, companies: co.recs, segments: pb.segs, blocks: pb.blocks, fuCount: fuCount_(),
    dnc: dncT.recs.map(r => ({ email: r['Email or domain'], company: r['Company'], _row: r._row })),
    settings: { aiProvider: sStr_('AI provider'), aiProviders: ai ? ai[3] : [], windowStart: sStr_('Send window start'), windowEnd: sStr_('Send window end'), skipDates: sStr_('Skip dates') },
  });
  const MAX = 200, when = now_();
  const rows = found.slice(0, MAX).map(f => [when, f.tab, f.row, f.id, f.problem, f.fix]);
  if (found.length > MAX) rows.push([when, '', '', '', '...and ' + (found.length - MAX) + ' more. Fix these first, then check again.', '']);
  if (!rows.length) rows.push([when, '', '', '', 'No problems found', '']);
  const sh = ss.getSheetByName(TAB.ISSUES) || ss.insertSheet(TAB.ISSUES);
  sh.clearContents();
  sh.getRange(1, 1, 1, ISSUE_COLS.length).setValues([ISSUE_COLS]);
  sh.getRange(2, 1, rows.length, ISSUE_COLS.length).setValues(rows);
  props_().setProperty('integrityDay', today_());
  props_().setProperty('integrityCount', String(found.length));
  return found.length;
}

function checkSheet() {
  let n;
  try { n = checkIntegrity_(); } catch (e) { ui_().alert('Could not check: ' + e.message); return; }
  updateDashboard_();
  ui_().alert(n ? n + ' problem(s) found. See the Issues tab for each one and how to fix it.' : 'No problems found.');
}
