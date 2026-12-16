/**
 * AI layer (context): writes the per-contact lines and reads research sources.
 * The code decides when to call it, batches contacts, caps requests and checks every answer.
 * Keys live in Script Properties (Outreach > Set AI key), never in a cell.
 */
const AI_DEFAULT_MODEL = { Gemini: 'gemini-2.5-flash', OpenAI: 'gpt-4.1-mini', Anthropic: 'claude-haiku-5-5', Custom: '' };

function provider_() {
  const p = sStr_('AI provider').toLowerCase();
  if (p.indexOf('open') === 0) return 'OpenAI';
  if (p.indexOf('anth') === 0 || p.indexOf('claude') === 0) return 'Anthropic';
  if (p.indexOf('prompt') === 0 || p.indexOf('pack') !== -1) return 'Prompt pack';
  if (p.indexOf('custom') === 0 || p.indexOf('other') === 0) return 'Custom';
  return 'Gemini';
}
function aiKey_(prov) { return props_().getProperty('AI_KEY_' + prov) || ''; }
function aiReady_() { const p = provider_(); return p !== 'Prompt pack' && !!aiKey_(p); }
function aiCount_() { return Number(props_().getProperty('ai:' + today_()) || 0); }
function aiCountInc_() { props_().setProperty('ai:' + today_(), String(aiCount_() + 1)); }

function callAI_(prompt, opts) {
  opts = opts || {};
  const prov = provider_();
  if (prov === 'Prompt pack') throw new Error('AI provider is set to "Prompt pack". Use Outreach > Prompt pack, or pick a provider in Settings.');
  const key = aiKey_(prov);
  if (!key) throw new Error('No ' + prov + ' key yet. Use Outreach > Set AI key.');
  const model = sStr_('AI model') || AI_DEFAULT_MODEL[prov];
  if (prov === 'Custom' && (!model || !sStr_('AI endpoint URL'))) throw new Error('Custom AI needs both "AI endpoint URL" and "AI model" filled in Settings.');
  let req;
  if (prov === 'Gemini') {
    const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.5 } };
    if (opts.search) body.tools = [{ google_search: {} }]; else body.generationConfig.responseMimeType = 'application/json';
    req = { url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', headers: { 'x-goog-api-key': key }, payload: body };
  } else if (prov === 'OpenAI') {
    req = { url: 'https://api.openai.com/v1/chat/completions', headers: { Authorization: 'Bearer ' + key },
      payload: { model, temperature: 0.5, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] } };
  } else if (prov === 'Custom') {
    req = { url: sStr_('AI endpoint URL'), headers: { Authorization: 'Bearer ' + key },
      payload: { model, temperature: 0.5, messages: [{ role: 'user', content: prompt }] } };
  } else {
    req = { url: 'https://api.anthropic.com/v1/messages', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      payload: { model, max_tokens: 4096, messages: [{ role: 'user', content: prompt }] } };
  }
  let lastCode = 0, lastTxt = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (aiCount_() >= sNum_('Max AI requests per day')) throw new Error('Daily AI request cap reached (' + aiCount_() + '). Raise "Max AI requests per day" in Settings or wait until tomorrow.');
    aiCountInc_();
    const res = UrlFetchApp.fetch(req.url, { method: 'post', contentType: 'application/json', headers: req.headers, payload: JSON.stringify(req.payload), muteHttpExceptions: true });
    const code = res.getResponseCode(), txt = res.getContentText();
    lastCode = code; lastTxt = txt;
    if (code === 200) {
      const j = JSON.parse(txt);
      if (prov === 'Gemini') { const c = (j.candidates || [])[0]; return c && c.content ? (c.content.parts || []).map(p => p.text || '').join('') : ''; }
      if (prov === 'OpenAI' || prov === 'Custom') return ((j.choices || [])[0] || {}).message ? j.choices[0].message.content : '';
      return (j.content || []).map(p => p.text || '').join('');
    }
    if (code === 429 || code >= 500) { Utilities.sleep((code === 429 ? 8000 : 2000) * (attempt + 1)); continue; }
    if (code === 404 && prov === 'Gemini' && !sStr_('AI model') && req.url.indexOf('gemini-flash-latest') === -1) {
      req.url = req.url.replace(/models\/[^:]+:/, 'models/gemini-flash-latest:'); continue; // default model retired: use Google's "latest" alias
    }
    throw new Error(prov + ' error ' + code + ': ' + txt.slice(0, 300));
  }
  throw new Error(prov + ' is busy or out of free requests right now (error ' + lastCode + '). Try again in a few minutes, or set AI model in Settings to gemini-2.5-flash-lite. Details: ' + String(lastTxt).replace(/\s+/g, ' ').slice(0, 250));
}

function parseJson_(t) {
  t = String(t || '').replace(/```(json)?/gi, '').trim();
  const a = t.indexOf('{'), b = t.indexOf('[');
  const s = a < 0 ? b : (b < 0 ? a : Math.min(a, b));
  if (s < 0) throw new Error('The AI reply had no JSON in it.');
  const end = t[s] === '{' ? t.lastIndexOf('}') : t.lastIndexOf(']');
  return JSON.parse(t.slice(s, end + 1));
}
function resultsOf_(j) { return Array.isArray(j) ? j : (j && Array.isArray(j.results) ? j.results : []); }

/* ---------- personal lines ---------- */
function aiBlocks_(pb) { return pb.blocks.filter(b => b.src === 'ai'); }

function needsLines_(ct, ai) {
  return ct.recs.filter(r => !isBlankRow_(r) && GATED.indexOf(String(r['Status'] || '')) !== -1 &&
    String(r['First name'] || '').trim() && String(r['Company'] || '').trim() &&
    ai.some(b => !String(r['AI: ' + b.name] || '').trim()));
}

function linePrompt_(chunk, ai, pb) {
  const contacts = chunk.map(r => {
    const facts = {};
    CONTEXT_FIELDS.forEach(f => { const v = String(r[f] || '').trim(); if (v) facts[f] = v; });
    return { id: String(r['Contact ID']), first: r['First name'], title: r['Title'], company: r['Company'], segment: classify_(r, pb.segs), facts };
  });
  const example = { results: [{ id: contacts[0].id, lines: ai.reduce((o, b) => { o[b.name] = '...'; return o; }, {}) }] };
  return [
    'You write short personal lines for cold emails, one set per contact.',
    'Sender: ' + (sStr_('Your name') || 'the sender') + '. Goal of these emails: ' + (sStr_('Goal') || 'start a conversation') + '.',
    'Tone: ' + sStr_('Tone and voice'),
    'Never use these phrases: ' + sStr_('Phrases to avoid'),
    '', 'Write these lines for every contact:',
    ai.map(b => '- "' + b.name + '" (max ' + b.max + ' words): ' + b.instr).join('\n'),
    '', 'Rules:',
    '- Use ONLY the facts listed for that contact. Never invent events, numbers, names or details.',
    '- Build each line on the strongest fact: "Recent trigger" or "Common ground" first, then "LinkedIn headline", "Company blurb" or "Notes". Reuse the fact\'s key words so it is recognisable.',
    '- If a contact has no facts, return "" for that line.',
    '- One plain sentence. No greeting, no sign-off, no emoji, no quotation marks around the line.',
    '', 'Reply with only JSON in exactly this shape: ' + JSON.stringify(example),
    '', 'Contacts:', JSON.stringify(contacts),
  ].join('\n');
}

/** Writes lines from parsed AI results. Returns how many contacts were filled. */
function applyLines_(ct, ai, results) {
  let n = 0;
  results.forEach(o => {
    const r = ct.recs.find(x => String(x['Contact ID']) === String(o && o.id));
    if (!r) return;
    const lines = (o.lines && typeof o.lines === 'object') ? o.lines : o;
    ai.forEach(b => {
      let v = lines[b.name];
      if (v == null && ai.length === 1) v = o.line;
      v = String(v == null ? '' : v).replace(/^["“]|["”]$/g, '').trim();
      r['AI: ' + b.name] = v || NO_FACTS;
    });
    r['Last update'] = now_();
    n++;
  });
  return n;
}

/** Writes lines for contacts that are missing them. maxBatches limits work per run. */
function generateLines_(maxBatches, onlyIds) {
  const pb = loadPlaybook_(), ai = aiBlocks_(pb);
  if (!ai.length) return 'No AI blocks in Email Blocks, so there is nothing to write.';
  const co = readCompanies_(), ct = readTable_(TAB.CONTACTS);
  assignIds_(ct);
  let todo = needsLines_(ct, ai);
  if (onlyIds) todo = todo.filter(r => onlyIds[r['Contact ID']]);
  if (!todo.length) { flushTable_(ct); return 'Every contact already has its personal lines.'; }
  const bs = Math.max(1, Math.min(25, Math.round(sNum_('AI batch size'))));
  const deadline = Date.now() + 270000;
  let done = 0, batches = 0, err = '';
  for (let i = 0; i < todo.length && batches < maxBatches && Date.now() < deadline; i += bs) {
    const chunk = todo.slice(i, i + bs);
    try {
      const res = resultsOf_(parseJson_(callAI_(linePrompt_(chunk, ai, pb))));
      done += applyLines_(ct, ai, res);
    } catch (e) { err = e.message; log_('', 'ai-error', e.message); break; }
    batches++;
    flushTable_(ct);
  }
  refreshContacts_(ct, pb, co);
  flushTable_(ct); flushLog_();
  const left = needsLines_(ct, ai).length;
  return 'Wrote lines for ' + done + ' contacts.' + (left ? ' ' + left + ' still to do.' : '') + (err ? ' Stopped: ' + err : '');
}