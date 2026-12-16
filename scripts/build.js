// Builds dist/Code.gs: the one file you paste into Apps Script (Extensions > Apps Script > Code.gs).
// Run from the repo root:  node scripts/build.js   (or: npm run build)
//
// Order matters: config first (CLIENT_SETTINGS, PRESETS_), then the engine files. Apps Script shares one
// global scope, and Config.js reads CLIENT_SETTINGS the moment it loads.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const FILES = [
  'config/settings.js', 'config/presets.js',
  'apps-script/Config.js', 'apps-script/Logic.js', 'apps-script/Table.js', 'apps-script/Emails.js', 'apps-script/Compose.js',
  'apps-script/AI.js', 'apps-script/Research.js', 'apps-script/Send.js', 'apps-script/Setup.js', 'apps-script/Engine.js',
];

function build() {
  const version = (fs.readFileSync(path.join(root, 'apps-script/Config.js'), 'utf8').match(/APP_VERSION = '([^']+)'/) || [0, '?'])[1];
  const parts = FILES.map(f => '// ----- ' + f + ' -----\n' + fs.readFileSync(path.join(root, f), 'utf8').trimEnd() + '\n');
  const head = '// ===== Outreach Engine v' + version + ', built from the sales-engine repo. ' +
    'Paste this whole file into Extensions > Apps Script > Code.gs. Do not edit here: edit the repo and rebuild. =====\n\n';
  const out = head + parts.join('\n');
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist/Code.gs'), out);
  fs.copyFileSync(path.join(root, 'apps-script/appsscript.json'), path.join(root, 'dist/appsscript.json'));
  return out;
}

module.exports = { FILES, build };
if (require.main === module) { build(); console.log('Wrote dist/Code.gs and dist/appsscript.json'); }
