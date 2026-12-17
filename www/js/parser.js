/*
 * RosterParser: يقرأ قوائم التلاميذ من ملفات Excel، ويتعرّف على الأعمدة من أسماء ترويستها
 * لا من مواقعها، لأن الملفات تختلف في ترتيب الأعمدة وعددها:
 *  - الاسم: عمود واحد "اللقب و الاسم"، أو عمودان منفصلان "اللقب" و"الاسم"
 *  - القسم: عمود "القسم" داخل الجدول، أو عنوان "قوائم تلاميذ قسم ..." فوق الجدول، أو اسم الورقة
 *  - الرقم، الجنس، تاريخ الميلاد، معيد: اختيارية
 * يدعم عدة جداول في الورقة الواحدة (متجاورة أو متتالية)، وكل أوراق الملف.
 * الدوال النقية: parse(rows, sheetName) و parseWorkbook(sheets) حيث rows مصفوفة صفوف (SheetJS header:1).
 * النتيجة: { classes: [{ name, students: [{num, name, gender, birth, repeat}] }], warnings: [] }
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RosterParser = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim();
  const isInt = v => /^\d+$/.test(clean(v));

  // ترويسات الأعمدة المعروفة (بالعربية والفرنسية)
  const KEYS = [
    ['full',   /^(اللقب\s*و\s*ال?اسم|الاسم\s*و\s*ال?لقب|الاسم\s*الكامل|الاسم\s*واللقب|اللقب\s*واالاسم|nom\s*(et|&|and)\s*pr[eé]nom|nom\s*complet)$/i],
    ['last',   /^(اللقب|لقب|nom|nom\s*de\s*famille)$/i],
    ['first',  /^(الاسم|اسم|pr[eé]nom)$/i],
    ['num',    /^(الرقم|رقم|ت|n°|n|no|nº|#)$/i],
    ['gender', /^(الجنس|sexe)$/i],
    ['birth',  /(تاريخ\s*(ال)?ميلاد|تاريخ\s*الازدياد|^الميلاد$|date\s*de\s*naissance|^ddn$)/i],
    ['repeat', /^(معيد|معيدة|redoublant(e)?)$/i],
    ['cls',    /^(القسم|قسم|classe|الفوج)$/i],
  ];
  const NAME_KEYS = ['full', 'last', 'first'];

  const RE = {
    classT:    /قسم\s*(.+)$/,
    classHint: /قوائم|قسم|classe/,
    skipRow:   /^(جدد|معيدين|معيدون|الذكور|الإناث|الاناث|مجموع|المجموع|الإجمالي|الاجمالي|total)$/i,
    genericSheet: /^(sheet|feuil|feuille|ورقة)\s*\d*$/i,
  };

  // تحويل رقم Excel التسلسلي إلى dd/mm/yyyy
  function excelDate(v) {
    const txt = clean(v);
    const n = Number(txt);
    if (txt && isFinite(n) && n > 20000 && n < 80000) {
      const d = new Date(Math.round((n - 25569) * 86400000));
      const p = x => String(x).padStart(2, '0');
      return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
    }
    return txt;
  }

  function keyOf(t) {
    if (!t || t.length > 40) return null;
    for (const [k, re] of KEYS) if (re.test(t)) return k;
    return null;
  }

  // الترويسة: صف فيه عمود اسم، ومعه عمود آخر يدل على جدول التلاميذ
  function headerCols(row) {
    const cols = [];
    (row || []).forEach((v, c) => {
      const k = keyOf(clean(v));
      if (k) cols.push({ k, c });
    });
    const names = cols.filter(x => NAME_KEYS.includes(x.k));
    if (!names.length) return null;
    const others = cols.length - names.length;
    const hasFull = names.some(x => x.k === 'full');
    const hasLast = names.some(x => x.k === 'last'), hasFirst = names.some(x => x.k === 'first');
    return (hasFull || others >= 1 || (hasLast && hasFirst)) ? cols : null;
  }

  // مجموعات الاسم: عمود "اللقب و الاسم" وحده، أو زوج "اللقب" + "الاسم" متقاربان
  function nameGroups(cols) {
    const groups = [];
    cols.filter(x => x.k === 'full').forEach(x => groups.push({ c: x.c, full: x.c, last: null, first: null }));
    const lasts = cols.filter(x => x.k === 'last'), firsts = cols.filter(x => x.k === 'first');
    const used = new Set();
    lasts.forEach(L => {
      let best = null, bd = Infinity;
      firsts.forEach(F => {
        if (used.has(F.c)) return;
        const d = Math.abs(F.c - L.c);
        if (d < bd && d <= 3) { bd = d; best = F; }
      });
      if (best) used.add(best.c);
      groups.push({ c: L.c, full: null, last: L.c, first: best ? best.c : null });
    });
    firsts.forEach(F => { if (!used.has(F.c)) groups.push({ c: F.c, full: null, last: null, first: F.c }); });
    return groups.sort((a, b) => a.c - b.c);
  }

  // كل عمود غير الاسم يُنسب إلى أقرب مجموعة اسم
  function assignColumns(cols, groups) {
    const maps = groups.map(() => ({}));
    cols.filter(x => !NAME_KEYS.includes(x.k)).forEach(x => {
      let bi = -1, bd = Infinity;
      groups.forEach((g, i) => { const d = Math.abs(x.c - g.c); if (d < bd) { bd = d; bi = i; } });
      if (bi >= 0 && bd <= 14 && !(x.k in maps[bi])) maps[bi][x.k] = x.c;
    });
    return maps;
  }

  // عنوان القسم: أقرب خلية "قوائم تلاميذ قسم ..." فوق الترويسة وقريبة من عمود المجموعة
  function findTitle(grid, r, gc) {
    let best = null, bs = Infinity;
    for (let rr = r; rr >= Math.max(0, r - 8); rr--) {
      (grid[rr] || []).forEach((cell, c) => {
        const t = clean(cell);
        if (!RE.classHint.test(t)) return;
        const m = t.match(RE.classT);
        if (!m || clean(m[1]).length < 1) return;
        const score = (r - rr) * 4 + Math.abs(c - gc);
        if (score < bs) { bs = score; best = clean(m[1]); }
      });
    }
    return best;
  }

  const normClass = v => clean(v).replace(/^قسم\s*/, '');
  function normGender(v) {
    const t = clean(v);
    if (/^(ذكر|ذكور|m|masculin|garçon|garcon|g)$/i.test(t)) return 'ذكر';
    if (/^(أنثى|انثى|أنثي|انثي|إناث|f|féminin|feminin|fille)$/i.test(t)) return 'أنثى';
    return t;
  }
  const isYes = v => /^(نعم|yes|oui|o|x|✔|1)$/i.test(clean(v));

  // قراءة كل الجداول في ورقة واحدة: يعيد Map اسم القسم -> { name, students }
  function parseSheet(grid, sheetName) {
    const classes = new Map();
    const headers = [];
    grid.forEach((row, r) => {
      const cols = headerCols(row);
      if (cols) headers.push({ r, cols });
    });

    const fallbackClass = (sheetName && !RE.genericSheet.test(sheetName)) ? clean(sheetName) : null;

    headers.forEach((h, hi) => {
      const endRow = headers[hi + 1] ? headers[hi + 1].r : grid.length;
      const groups = nameGroups(h.cols);
      const maps = assignColumns(h.cols, groups);

      groups.forEach((g, gi) => {
        const m = maps[gi];
        const titleCls = findTitle(grid, h.r, g.c) || fallbackClass || 'قسم غير مسمّى';

        for (let rr = h.r + 1; rr < endRow; rr++) {
          const row = grid[rr] || [];
          const cell = c => (c == null ? '' : clean(row[c]));
          const name = g.full != null ? cell(g.full) : clean(`${cell(g.last)} ${cell(g.first)}`);
          if (!name || name.length < 2 || isInt(name) || RE.skipRow.test(name) || keyOf(name)) continue;
          if (g.full == null && (RE.skipRow.test(cell(g.last)) || RE.skipRow.test(cell(g.first)))) continue;

          const numTxt = m.num != null ? cell(m.num) : '';
          if (numTxt && !isInt(numTxt)) continue;        // سطر تذييل أو ملخص

          const className = (m.cls != null && normClass(cell(m.cls))) || titleCls;
          if (!classes.has(className)) classes.set(className, { name: className, students: [] });
          classes.get(className).students.push({
            num: numTxt ? Number(numTxt) : null,
            name,
            gender: m.gender != null ? normGender(cell(m.gender)) : '',
            birth: m.birth != null ? excelDate(row[m.birth]) : '',
            repeat: m.repeat != null ? isYes(cell(m.repeat)) : false,
          });
        }
      });
    });
    return classes;
  }

  // احتياط: ملف بسيط بعمود للأسماء دون ترويسة
  function parseSimple(grid) {
    const students = [];
    grid.forEach(row => {
      const name = clean((row || [])[0]);
      if (name && !isInt(name) && !RE.skipRow.test(name) && name.length > 1 && !keyOf(name)) {
        students.push({ num: students.length + 1, name, gender: '', birth: '', repeat: false });
      }
    });
    return students.length ? new Map([['قائمة عامة', { name: 'قائمة عامة', students }]]) : new Map();
  }

  // دمج أقسام من عدة أوراق/ملفات، ثم ترقيم الناقص وترتيب الأرقام والتنبيهات
  function finalize(classMap) {
    const warnings = [];
    const list = Array.from(classMap.values());
    list.forEach(cls => {
      let max = Math.max(0, ...cls.students.map(s => (s.num == null ? 0 : s.num)));
      cls.students.forEach(s => { if (s.num == null) s.num = ++max; });
      cls.students.sort((a, b) => a.num - b.num);
      const nums = cls.students.map(s => s.num);
      const dup = nums.filter((n, i) => nums.indexOf(n) !== i);
      if (dup.length) warnings.push(`${cls.name}: أرقام مكررة ${[...new Set(dup)].join(', ')}`);
      const top = Math.max(0, ...nums);
      const missing = [];
      for (let i = 1; i <= top; i++) if (!nums.includes(i)) missing.push(i);
      if (missing.length) warnings.push(`${cls.name}: أرقام غير موجودة ${missing.join(', ')}`);
    });
    return { classes: list, warnings };
  }

  function parse(rows, sheetName) {
    const grid = (rows || []).map(r => Array.from(r || []));
    let map = parseSheet(grid, sheetName);
    if (!map.size) map = parseSimple(grid);
    if (!map.size) return { classes: [], warnings: ['لم يتم العثور على أي تلاميذ في الورقة'] };
    return finalize(map);
  }

  // كل أوراق الملف: sheets = [{ name, rows }]
  function parseWorkbook(sheets) {
    const merged = new Map();
    (sheets || []).forEach(sh => {
      const grid = (sh.rows || []).map(r => Array.from(r || []));
      let map = parseSheet(grid, sh.name);
      if (!map.size) map = parseSimple(grid);
      map.forEach((cls, key) => {
        if (!merged.has(key)) merged.set(key, { name: cls.name, students: [] });
        merged.get(key).students.push(...cls.students);
      });
    });
    if (!merged.size) return { classes: [], warnings: ['لم يتم العثور على أي تلاميذ في الملف'] };
    return finalize(merged);
  }

  return { parse, parseWorkbook, excelDate };
});
