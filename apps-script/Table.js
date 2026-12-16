/**
 * Header-based table access. Columns are found by name, never by number,
 * so users can reorder or add columns without breaking anything.
 */
function headers_(sh) {
  const lc = Math.max(1, sh.getLastColumn());
  const h = sh.getRange(1, 1, 1, lc).getValues()[0].map(x => String(x).trim());
  while (h.length && !h[h.length - 1]) h.pop();
  return h;
}

function readTable_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('The "' + name + '" tab is missing. Run Outreach > Set up or repair the sheet.');
  const head = headers_(sh);
  const lr = sh.getLastRow();
  const vals = lr > 1 && head.length ? sh.getRange(2, 1, lr - 1, head.length).getValues() : [];
  const recs = vals.map((v, i) => {
    const o = { _row: i + 2, _orig: v.slice() };
    head.forEach((h, j) => { if (h) o[h] = v[j]; });
    return o;
  });
  return { sh, head, recs, name, next: lr + 1 };
}

/** Adds a new record (written on flush). */
function newRec_(t, values) {
  const o = { _row: t.next++, _orig: t.head.map(() => '') };
  t.head.forEach(h => { if (h) o[h] = ''; });
  Object.assign(o, values || {});
  t.recs.push(o);
  return o;
}

function rowOf_(t, o) { return t.head.map((h, j) => (h ? (o[h] === undefined || o[h] === null ? '' : o[h]) : o._orig[j])); }

function same_(a, b) {
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (x instanceof Date || y instanceof Date) {
      if (!(x instanceof Date && y instanceof Date && x.getTime() === y.getTime())) return false;
    } else if (String(x) !== String(y)) return false;
  }
  return true;
}

/** Writes changed records back. Many changes = one block write; few = row writes. */
function flushTable_(t) {
  const dirty = [];
  t.recs.forEach(o => { const row = rowOf_(t, o); if (!same_(row, o._orig)) dirty.push([o, row]); });
  if (!dirty.length) return 0;
  if (dirty.length > 40) {
    const maxRow = Math.max.apply(null, t.recs.map(o => o._row));
    const block = [];
    for (let r = 2; r <= maxRow; r++) block.push(null);
    t.recs.forEach(o => { block[o._row - 2] = rowOf_(t, o); });
    const fresh = t.sh.getLastRow() > 1 ? t.sh.getRange(2, 1, t.sh.getLastRow() - 1, t.head.length).getValues() : [];
    for (let i = 0; i < block.length; i++) if (!block[i]) block[i] = fresh[i] || t.head.map(() => '');
    t.sh.getRange(2, 1, block.length, t.head.length).setValues(block);
  } else {
    dirty.forEach(([o, row]) => t.sh.getRange(o._row, 1, 1, row.length).setValues([row]));
  }
  dirty.forEach(([o, row]) => { o._orig = row; });
  return dirty.length;
}

/* ---------- companies ---------- */
function readCompanies_() {
  const t = readTable_(TAB.COMPANIES);
  const map = {};
  t.recs.forEach(r => { const k = key_(r['Company']); if (k && !map[k]) map[k] = r; });
  return {
    t,
    get(name) { return map[key_(name)] || null; },
    ensure(name) {
      const k = key_(name); if (!k) return null;
      if (!map[k]) map[k] = newRec_(t, { 'Company': String(name).trim(), 'Pattern status': 'Unknown' });
      return map[k];
    },
  };
}

/* ---------- event log ---------- */
const LOG_BUF_ = [];
function log_(cid, type, detail) { LOG_BUF_.push([now_(), cid || '', type, String(detail || '').slice(0, 500)]); }
function flushLog_() {
  if (!LOG_BUF_.length) return;
  const sh = ss_().getSheetByName(TAB.LOG);
  const rows = LOG_BUF_.splice(0);
  if (!sh) return;
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 4).setValues(rows);
}
function recentEvents_(hours) {
  const sh = ss_().getSheetByName(TAB.LOG); if (!sh) return [];
  const lr = sh.getLastRow(); if (lr < 2) return [];
  const n = Math.min(3000, lr - 1);
  const cutoff = now_().getTime() - hours * 3600000;
  return sh.getRange(lr - n + 1, 1, n, 4).getValues()
    .filter(r => r[0] instanceof Date && r[0].getTime() >= cutoff)
    .map(r => ({ when: r[0], cid: r[1], type: String(r[2]), detail: String(r[3]) }));
}
/* ---------- Do Not Contact ---------- */
let DNC_ = null;
/** The Do Not Contact list, read once per run: [{ email, company }]. Empty if the tab does not exist yet. */
function dnc_() {
  if (DNC_) return DNC_;
  const sh = ss_().getSheetByName(TAB.DNC);
  if (!sh) return (DNC_ = []);
  const t = readTable_(TAB.DNC);
  return (DNC_ = t.recs.map(r => ({ email: r['Email or domain'], company: r['Company'] })).filter(d => String(d.email || d.company || '').trim()));
}
/** Adds a row to the Do Not Contact tab (creating the tab if needed) and to this run's list. */
function addDnc_(email, company, reason) {
  const ss = ss_();
  let sh = ss.getSheetByName(TAB.DNC);
  if (!sh) { sh = ss.insertSheet(TAB.DNC); sh.getRange(1, 1, 1, DNC_COLS.length).setValues([DNC_COLS]); }
  sh.appendRow([String(email || '').toLowerCase().trim(), company || '', reason || '', today_()]);
  dnc_().push({ email: String(email || '').toLowerCase().trim(), company: company || '' });
}
