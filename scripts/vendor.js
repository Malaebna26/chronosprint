// ينسخ مكتبة SheetJS من node_modules إلى www/vendor (يبحث عنها لأن مكانها يختلف بين الإصدارات)
const fs = require('fs');
const path = require('path');

function findFile(dir, name) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === name) return p;
    if (entry.isDirectory()) {
      const found = findFile(p, name);
      if (found) return found;
    }
  }
  return null;
}

const src = findFile(path.join(__dirname, '..', 'node_modules', 'xlsx'), 'xlsx.full.min.js');
if (!src) {
  console.error('✖ لم يُعثر على xlsx.full.min.js داخل node_modules/xlsx. شغّل npm install أولا.');
  process.exit(1);
}
const outDir = path.join(__dirname, '..', 'www', 'vendor');
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(src, path.join(outDir, 'xlsx.full.min.js'));
console.log('✔ نُسخت مكتبة Excel إلى www/vendor');
