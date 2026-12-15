// اختبار أوامر الانطلاق الفرنسية: تُقرأ الكلمات كما ينطقها الأستاذ
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'www', 'js', 'voice.js'), 'utf8');

// نسخة نظيفة من المتحكم لكل حالة، حتى لا تؤثر مهلة منع التكرار بين الاختبارات
function fresh() {
  global.window = {};
  global.document = {};
  const ctx = {};
  // eslint-disable-next-line no-new-func
  new Function('window', 'document', SRC + ';return VoiceCommander;')(global.window, global.document);
  const VC = new Function('window', 'document', SRC + ';return VoiceCommander;')(global.window, global.document);
  return VC;
}

function first(text) {
  const VC = fresh();
  const got = [];
  VC.onCommand = id => got.push(id);
  VC.handle(text);
  return got[0];
}

assert.strictEqual(first('Avant'), 'set');
assert.strictEqual(first('Avant Mark'), 'set');
assert.strictEqual(first('à vos marques'), 'set');
assert.strictEqual(first('Prét'), 'ready');
assert.strictEqual(first('Prêt'), 'ready');
assert.strictEqual(first('Partie'), 'go');
assert.strictEqual(first('Partez'), 'go');
assert.strictEqual(first('bonjour tout le monde'), undefined);

// منع تكرار الانطلاق: إشارتان متتاليتان تعطيان انطلاقا واحدا فقط
{
  const VC = fresh();
  const got = [];
  VC.onCommand = id => got.push(id);
  VC.handle('Partie');
  VC.handle('Partez');
  assert.strictEqual(got.filter(x => x === 'go').length, 1, 'الانطلاق يجب ألا يتكرر');
}

console.log('✔ اختبارات أوامر الصوت الفرنسية نجحت');
