/**
 * Research (process + context):
 *   code  = opens the pages the Research Recipe lists, strips them to text, keeps only relevant sentences;
 *   AI    = reads that text (and, with Gemini, runs the recipe's web searches) and fills context fields,
 *           leaving a field blank rather than guessing.
 */
const DEFAULT_TRIGGER_WORDS = ['acquire', 'acquired', 'acquisition', 'launch', 'launched', 'opened', 'opening', 'opens', 'expand',
  'expansion', 'hiring', 'raised', 'funding', 'partnership', 'partnered', 'announce', 'award', 'appointed', 'joins', 'new location', 'grand opening'];

function loadRecipe_() {
  const sh = ss_().getSheetByName(TAB.RECIPE); if (!sh) return [];
  return readTable_(TAB.RECIPE).recs.filter(r => String(r['What to look at'] || '').trim()).map(r => ({
    type: /search/i.test(String(r['Type'])) ? 'search' : 'page',
    look: String(r['What to look at']).trim(),
    fills: String(r['Fills field'] || 'Any'),
    kws: String(r['Keywords'] || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  }));
}

function pageText_(html) {
  return String(html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ').replace(/<(nav|footer)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;|&lsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
}
function relevant_(text, kws, max) {
  const sents = String(text).split(/(?<=[.!?])\s+/);
  const hits = sents.filter(s => { const l = s.toLowerCase(); return kws.some(k => l.indexOf(k) !== -1); });
  return hits.join(' ').slice(0, max);
}
function fetchText_(url) {
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OutreachEngine/1.0)' } });
    if (r.getResponseCode() !== 200) return '';
    return pageText_(r.getContentText()).slice(0, 60000);
  } catch (e) { return ''; }
}
function fillRecipe_(s, r, dom) {
  return String(s).replace(/\{\s*(\w+)\s*\}/g, (x, k) => {
    k = k.toLowerCase();
    const m = { company: r['Company'], first: r['First name'], last: r['Last name'], title: r['Title'], domain: dom };
    return k in m ? String(m[k] || '') : x;
  });
}
function pageUrl_(look, base, dom, r) {
  const l = fillRecipe_(look, r, dom);
  if (/^https?:\/\//i.test(l)) return l;
  return base + (l.charAt(0) === '/' ? l : '/' + l);
}

function researchPrompt_(chunk, recipe, useSearch) {
  const trig = Array.from(new Set(recipe.filter(s => /trigger|any/i.test(s.fills)).flatMap(s => s.kws))).join(', ');
  const contacts = chunk.map(x => {
    const o = { id: String(x.r['Contact ID']), name: x.r['First name'] + ' ' + (x.r['Last name'] || ''), title: x.r['Title'], company: x.r['Company'], domain: x.dom, source_text: x.text || '(none)' };
    if (useSearch && x.queries.length) o.search_queries = x.queries;
    return o;
  });
  return [
    'You are a careful research assistant preparing facts for personal sales outreach.',
    'For each contact, read its source_text' + (useSearch ? ' and run its search_queries on the web' : '') + ', then fill these fields only when the sources clearly support them:',
    '- "Company blurb": what the company does and for whom, as a short phrase (max 15 words).',
    '- "Recent trigger": one specific recent event (ideally in the last 12 months) that makes outreach timely, such as a new location, acquisition, launch, hire, funding or award. Say what happened in under 20 words.' + (trig ? ' Trigger types this user cares about: ' + trig + '.' : ''),
    '- "Notes": one other useful, verifiable fact about the company or person (max 20 words).',
    'Rules: never guess or invent. If a field is not clearly supported, return "". No URLs. Facts about a different company with a similar name do not count.',
    'Reply with only JSON: {"results":[{"id":"C0001","fields":{"Company blurb":"","Recent trigger":"","Notes":""}}]}',
    '', 'Contacts:', JSON.stringify(contacts),
  ].join('\n');
}

function researchContacts_(maxContacts) {
  const pb = loadPlaybook_(), recipe = loadRecipe_(), co = readCompanies_(), ct = readTable_(TAB.CONTACTS);
  assignIds_(ct);
  const todo = ct.recs.filter(r => !isBlankRow_(r) && GATED.indexOf(String(r['Status'] || '')) !== -1 && r['Company'] &&
    !String(r['Research status'] || '').trim() && !String(r['Recent trigger'] || '').trim() && !String(r['Common ground'] || '').trim())
    .slice(0, maxContacts);
  if (!todo.length) { flushTable_(ct); return 'No contacts need research (each has a trigger, common ground, or was researched already).'; }
  const kws = Array.from(new Set(recipe.flatMap(s => s.kws).concat(DEFAULT_TRIGGER_WORDS)));
  const cache = {};
  const deadline = Date.now() + 250000;
  const items = [];
  for (const r of todo) {
    if (Date.now() > deadline) break;
    const comp = co.ensure(r['Company']);
    const dom = domainOf_(comp['Domain'] || comp['Website']);
    const base = comp['Website'] && /^https?:/i.test(String(comp['Website'])) ? String(comp['Website']).replace(/\/+$/, '') : (dom ? 'https://' + dom : '');
    let text = '';
    if (base) {
      const urls = [base].concat(recipe.filter(s => s.type === 'page').map(s => pageUrl_(s.look, base, dom, r)));
      Array.from(new Set(urls)).slice(0, 6).forEach((u, i) => {
        if (cache[u] === undefined) cache[u] = fetchText_(u);
        const t = cache[u]; if (!t) return;
        text += i === 0 ? 'HOME PAGE: ' + t.slice(0, 700) + '\n' : '';
        const rel = relevant_(t, kws, 1200); if (rel) text += 'FROM ' + u + ': ' + rel + '\n';
      });
    }
    items.push({ r, dom, text: text.slice(0, 4000), queries: recipe.filter(s => s.type === 'search').map(s => fillRecipe_(s.look, r, dom)) });
  }
  const canSearch = provider_() === 'Gemini';
  let found = 0, err = '';
  for (let i = 0; i < items.length; i += 5) {
    const chunk = items.slice(i, i + 5);
    const useSearch = canSearch && chunk.some(x => x.queries.length);
    if (!useSearch && chunk.every(x => !x.text)) {
      chunk.forEach(x => { x.r['Research status'] = 'Nothing found: website unreachable (' + today_() + ')'; });
      continue;
    }
    let res;
    try { res = resultsOf_(parseJson_(callAI_(researchPrompt_(chunk, recipe, useSearch), { search: useSearch }))); }
    catch (e) { err = e.message; log_('', 'ai-error', 'research: ' + e.message); break; }
    chunk.forEach(x => {
      const o = res.find(y => String(y && y.id) === String(x.r['Contact ID']));
      const got = [];
      if (o && o.fields) ['Company blurb', 'Recent trigger', 'Notes'].forEach(f => {
        const v = String(o.fields[f] || '').trim();
        if (v && !String(x.r[f] || '').trim()) { x.r[f] = v.slice(0, 300); got.push(f); }
      });
      x.r['Research status'] = (got.length ? 'Added ' + got.join(', ') : 'Nothing found') + ' (' + today_() + ')';
      if (got.length) { aiBlocks_(pb).forEach(b => { x.r['AI: ' + b.name] = ''; }); found++; } // rewrite lines with the new facts
      log_(x.r['Contact ID'], 'research', x.r['Research status']);
    });
    flushTable_(ct);
  }
  refreshContacts_(ct, pb, co);
  flushTable_(ct); flushTable_(co.t); flushLog_();
  return 'Researched ' + items.length + ' contacts; found new facts for ' + found + '.' + (err ? ' Stopped: ' + err : '');
}

/* ---------- prompt pack: free AI through any chatbot ---------- */
function showPromptPack() {
  const ui = SpreadsheetApp.getUi();
  const pb = loadPlaybook_(), ai = aiBlocks_(pb);
  if (!ai.length) { ui.alert('There are no AI blocks in Email Blocks.'); return; }
  const ct = readTable_(TAB.CONTACTS); assignIds_(ct); flushTable_(ct);
  const todo = needsLines_(ct, ai).slice(0, 40);
  if (!todo.length) { ui.alert('Every contact already has its personal lines.'); return; }
  const prompt = linePrompt_(todo, ai, pb);
  const html = HtmlService.createHtmlOutput(
    '<div style="font:14px Arial,sans-serif">' +
    '<p>1. Copy this prompt. 2. Paste it into ChatGPT, Gemini, Claude or any chatbot. 3. Paste its whole reply below and click Import.</p>' +
    '<textarea id="p" readonly style="width:100%;height:190px;font:12px monospace">' + esc_(prompt) + '</textarea>' +
    '<p><button onclick="var t=document.getElementById(\'p\');t.select();try{document.execCommand(\'copy\');m.textContent=\'Copied.\'}catch(e){m.textContent=\'Press Ctrl+C to copy.\'}">Copy prompt</button></p>' +
    '<p>Chatbot reply:</p><textarea id="r" style="width:100%;height:150px;font:12px monospace"></textarea>' +
    '<p><button onclick="m.textContent=\'Importing...\';google.script.run.withSuccessHandler(function(x){m.textContent=x}).withFailureHandler(function(e){m.textContent=e.message}).importPromptPack(document.getElementById(\'r\').value)">Import lines</button></p>' +
    '<p id="m" style="color:#555"></p><script>var m=document.getElementById("m");</script></div>'
  ).setWidth(760).setHeight(600);
  ui.showModalDialog(html, 'Prompt pack: personal lines for ' + todo.length + ' contacts');
}

function importPromptPack(text) {
  const pb = loadPlaybook_(), ai = aiBlocks_(pb), co = readCompanies_(), ct = readTable_(TAB.CONTACTS);
  let res;
  try { res = resultsOf_(parseJson_(text)); } catch (e) { throw new Error('Could not read that reply. Paste the chatbot\'s whole answer, including the { } brackets.'); }
  const n = applyLines_(ct, ai, res);
  refreshContacts_(ct, pb, co);
  flushTable_(ct); flushLog_();
  updateDashboard_();
  return 'Imported lines for ' + n + ' contacts. Weak or empty ones are held with a reason. Open the pack again for the next batch.';
}