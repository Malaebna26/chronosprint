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

// المكتبات المحلية: تُنسخ إلى www/vendor فلا يحتاج التطبيق إلى أي CDN (سياسة المحتوى تمنعه)
const LIBS = [
  { pkg: 'xlsx', file: 'xlsx.full.min.js' },
  { pkg: 'jspdf', file: 'jspdf.umd.min.js' },
  { pkg: 'html2canvas', file: 'html2canvas.min.js' },
];
const outDir = path.join(__dirname, '..', 'www', 'vendor');
fs.mkdirSync(outDir, { recursive: true });
for (const lib of LIBS) {
  const src = findFile(path.join(__dirname, '..', 'node_modules', lib.pkg), lib.file);
  if (!src) {
    console.error(`✖ لم يُعثر على ${lib.file} داخل node_modules/${lib.pkg}. شغّل npm install أولا.`);
    process.exit(1);
  }
  fs.copyFileSync(src, path.join(outDir, lib.file));
}
console.log('✔ نُسخت المكتبات المحلية (Excel وPDF) إلى www/vendor');
