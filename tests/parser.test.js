// اختبارات المستورد: تشغّل بـ `npm test` (لا تحتاج مكتبات خارجية)
const assert = require('assert');
const P = require('../www/js/parser.js');

// 1) قالب فارغ بسيط
let r = P.parse([
  ['قوائم تلاميذ قسم 1 متوسط1'], [],
  ['معيد', 'الجنس', 'تاريخ الميلاد', 'اللقب و الاسم', 'الرقم'],
  ['لا', 'ذكر', '01/01/2013', 'أحمد علي', 1],
  ['نعم', 'أنثى', 41000, 'فاطمة زهراء', 2],
]);
assert.strictEqual(r.classes.length, 1);
assert.strictEqual(r.classes[0].name, '1 متوسط1');
assert.strictEqual(r.classes[0].students.length, 2);
assert.strictEqual(r.classes[0].students[1].repeat, true);
assert.strictEqual(r.classes[0].students[1].birth, P.excelDate(41000));

// 2) تخطيط جدولين متجاورين مع صفوف ملخص وتذييل (مثل الملف الرسمي)
const grid = [];
const W = 30;
const blank = () => Array(W).fill('');
const put = (row, col, v) => { grid[row] = grid[row] || blank(); grid[row][col] = v; };
put(0, 6, 'قوائم تلاميذ قسم  3 متوسط2');
put(2, 0, 'معيد'); put(2, 3, 'الجنس'); put(2, 4, 'تاريخ الميلاد'); put(2, 7, 'اللقب و الاسم'); put(2, 14, 'الرقم');
put(2, 18, 'معيد'); put(2, 19, 'الجنس'); put(2, 20, 'تاريخ الميلاد'); put(2, 25, 'اللقب و الاسم'); put(2, 27, 'الرقم');
put(3, 7, 'جدد'); put(3, 0, 'لا');           // صف ملخص يجب تجاهله
put(4, 7, 'سعيد يوسف'); put(4, 3, 'ذكر'); put(4, 14, '1');
put(4, 25, 'بن علي ليلى'); put(4, 19, 'أنثى'); put(4, 27, '2');
put(5, 7, 'خالد'); put(5, 14, '3');          // صف بدون تواريخ يجب أن يبقى
put(7, 1, 'تيارت في: 25-10-2026');          // تذييل
r = P.parse(grid);
assert.strictEqual(r.classes.length, 1, 'قسم واحد');
const names = r.classes[0].students.map(s => s.name);
assert.deepStrictEqual(names, ['سعيد يوسف', 'خالد', 'بن علي ليلى'].sort((a, b) => {
  const na = r.classes[0].students.find(s => s.name === a).num;
  const nb = r.classes[0].students.find(s => s.name === b).num;
  return na - nb;
}));
assert.strictEqual(r.classes[0].students.length, 3, 'تجاهل صفوف الملخص والتذييل');
assert.ok(r.classes[0].name.includes('3 متوسط2'));

// 3) ملف بلا ترويسة: يعيد قائمة عامة
r = P.parse([['محمد'], ['يوسف'], ['12'], ['']]);
assert.strictEqual(r.classes[0].students.length, 2);

// 4) ملف فارغ
r = P.parse([]);
assert.strictEqual(r.classes.length, 0);


// 5) عمود "القسم" داخل الجدول، والاسم في آخر الصف، وترتيب مختلف للأعمدة
r = P.parse([
  ['الرقم', 'القسم', 'الجنس', 'اللقب و الاسم'],
  [1, '1 متوسط1', 'ذكر', 'أحمد علي'],
  [2, 'قسم 1 متوسط2', 'أنثى', 'فاطمة زهراء'],
]);
assert.strictEqual(r.classes.length, 2, 'قسمان من عمود القسم');
const byName = Object.fromEntries(r.classes.map(c => [c.name, c.students]));
assert.strictEqual(byName['1 متوسط1'][0].name, 'أحمد علي');
assert.strictEqual(byName['1 متوسط2'][0].gender, 'أنثى');

// 6) الاسم واللقب في عمودين منفصلين، مع رأس بسطر جديد
r = P.parse([
  ['الرقم', 'اللقب', 'الاسم', 'الجنس'],
  [1, 'بوزيد', 'ياسين', 'ذكر'],
  [2, 'حمدي', 'ريم', 'أنثى'],
]);
assert.strictEqual(r.classes[0].students[0].name, 'بوزيد ياسين');
assert.strictEqual(r.classes[0].students[1].name, 'حمدي ريم');
r = P.parse([['اللقب و\nالاسم', 'الرقم'], ['علي كريم', 3]]);
assert.strictEqual(r.classes[0].students[0].name, 'علي كريم', 'الترويسة بسطر جديد');

// 7) القسم من اسم الورقة عند غياب أي عنوان أو عمود قسم
r = P.parse([['اللقب و الاسم', 'الرقم'], ['سارة', 1]], '2 متوسط3');
assert.strictEqual(r.classes[0].name, '2 متوسط3');
r = P.parse([['اللقب و الاسم', 'الرقم'], ['سارة', 1]], 'Sheet1');
assert.strictEqual(r.classes[0].name, 'قسم غير مسمّى', 'اسم الورقة العام يُتجاهل');

// 8) كل الأوراق في الملف، وتجميع القسم نفسه من ورقتين
r = P.parseWorkbook([
  { name: 'Sheet1', rows: [['اللقب و الاسم', 'القسم'], ['ياسر', '1 متوسط1']] },
  { name: 'Sheet2', rows: [['اللقب و الاسم', 'القسم'], ['نور', '1 متوسط1'], ['ليث', '2 متوسط1']] },
]);
assert.strictEqual(r.classes.length, 2);
assert.strictEqual(r.classes.find(c => c.name === '1 متوسط1').students.length, 2, 'تجميع القسم من الورقتين');

// 9) قيم الجنس بالإنجليزية والفرنسية، ومعيد بـ oui
r = P.parse([['Nom et prénom', 'Sexe', 'Redoublant'], ['Ali Ben', 'M', 'oui'], ['Ines Bel', 'F', 'non']]);
assert.strictEqual(r.classes[0].students[0].gender, 'ذكر');
assert.strictEqual(r.classes[0].students[1].gender, 'أنثى');
assert.strictEqual(r.classes[0].students[0].repeat, true);
assert.strictEqual(r.classes[0].students[1].repeat, false);

// 10) الأرقام الناقصة تُرقّم تلقائيا مع تنبيه
r = P.parse([['اللقب و الاسم'], ['أ ب'], ['ج د']]);
assert.deepStrictEqual(r.classes[0].students.map(s => s.num), [1, 2]);

console.log('✔ كل اختبارات المستورد نجحت');
