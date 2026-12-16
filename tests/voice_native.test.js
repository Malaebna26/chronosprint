// يحاكي إضافة الصوت الأصلية في أندرويد ويتحقق من مسار الاستماع المستمر
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'www', 'js', 'voice.js'), 'utf8');

function setup(startImpl) {
  const listeners = {};
  const fake = {
    available: async () => ({ available: true }),
    checkPermissions: async () => ({ speechRecognition: 'granted' }),
    requestPermissions: async () => ({ speechRecognition: 'granted' }),
    removeAllListeners: async () => {},
    addListener: async (name, cb) => { listeners[name] = cb; },
    start: startImpl,
    stop: async () => {},
  };
  global.window = { Capacitor: { isNativePlatform: () => true, Plugins: { SpeechRecognition: fake } } };
  global.document = {};
  const VC = new Function('window', 'document', SRC + ';return VoiceCommander;')(global.window, global.document);
  return { VC, listeners };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  // 1) انطلاق من نتيجة نهائية: "Partez" يطلق مرة واحدة فقط رغم تكرارها
  {
    let calls = 0;
    const { VC } = setup(async () => {
      calls++;
      if (calls === 1) return { matches: ['bonjour'] };
      if (calls === 2) return { matches: ['Partez'] };
      await sleep(20);
      return { matches: ['rien'] };
    });
    const got = [];
    VC.onCommand = id => got.push(id);
    await VC.start('fr-FR');
    await sleep(400);
    assert.strictEqual(VC.isOn(), true, 'الاستماع يجب أن يبقى مفعلا');
    assert.strictEqual(got.filter(x => x === 'go').length, 1, 'الانطلاق مرة واحدة');
    await VC.stop();
    assert.strictEqual(VC.isOn(), false);
  }

  // 2) نتيجة جزئية "parter" تُلتقط أيضا
  {
    let calls = 0;
    const { VC, listeners } = setup(async () => { calls++; await sleep(50); return { matches: [] }; });
    const got = [];
    VC.onCommand = id => got.push(id);
    await VC.start('fr-FR');
    await sleep(10);
    listeners.partialResults({ matches: ['parter'] });
    assert.deepStrictEqual(got, ['go']);
    await VC.stop();
  }

  // 3) فشل متكرر: يُبلَّغ الخطأ بدل أن يبقى الصوت متوقفا بصمت
  {
    const { VC } = setup(async () => { throw new Error('network'); });
    const errors = [];
    VC.onError = m => errors.push(m);
    await VC.start('fr-FR');
    await sleep(1000);
    assert.ok(errors.length >= 1, 'يجب الإبلاغ عن الخطأ');
    assert.ok(errors[0].includes('network'));
    await VC.stop();
  }

  console.log('✔ اختبارات الصوت الأصلي (Capacitor) نجحت');
  process.exit(0);
})().catch(e => { console.error('✖', e); process.exit(1); });
