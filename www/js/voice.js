/*
 * VoiceCommander: الأوامر الصوتية للانطلاق، تعمل مستمرة منذ تشغيل التطبيق.
 *  - داخل التطبيق المثبت (Android): إضافة @capacitor-community/speech-recognition
 *  - داخل المتصفح: Web Speech API (Chrome/Edge)
 * الأوامر: Avant / À vos marques (على علاماتكم) · Prêt (جاهز) · Partez / Partie / Parter (انطلق)
 */
const VoiceCommander = (() => {
  const CMD = [
    { id: 'set',   re: /avant|marques?|à vos|a vos|علامات|استعدوا/i },
    { id: 'ready', re: /pr[eéê]t|جاهز/i },
    { id: 'go',    re: /partez|partie|parter|parte[sz]|انطلق|انطلاق/i },
  ];
  const st = { on: false, rec: null, native: false, lastGo: -1e9, lang: 'fr-FR', gen: 0 };
  const api = { onCommand: () => {}, onState: () => {}, onError: () => {} };

  const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const plugin = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SpeechRecognition;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // توحيد الكتابة العربية قبل المطابقة: محارف الهمزة (إ أ آ) تُكتب ا، وتُحذف الحركات والتطويل،
  // لأن محرك التعرف يكتب "إنطلاق" و"أنطلق" و"انطلاقاً" بصور مختلفة
  function normalize(text) {
    return String(text || '')
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[إأآٱ]/g, 'ا')
      .replace(/ى/g, 'ي');
  }

  function handle(text) {
    const t = normalize(text);
    for (const c of CMD) {
      if (!c.re.test(t)) continue;
      if (c.id === 'go') {
        const now = performance.now();
        if (now - st.lastGo < 3000) return;   // منع تكرار الانطلاق
        st.lastGo = now;
      }
      api.onCommand(c.id, t);
      return;
    }
  }

  // إذن الميكروفون: يُطلب مرة واحدة، ويُعاد الطلب فقط إن لم يكن ممنوحا
  async function ensurePermission(SR) {
    const cur = await SR.checkPermissions().catch(() => null);
    if (cur && cur.speechRecognition === 'granted') return true;
    const req = await SR.requestPermissions();
    return !!(req && req.speechRecognition === 'granted');
  }

  async function startNative(gen) {
    const SR = plugin();
    if (!SR) throw new Error('إضافة الصوت غير مثبتة في التطبيق');
    const avail = await SR.available();
    if (!avail || !avail.available) throw new Error('خدمة التعرف على الكلام غير متوفرة على هذا الهاتف');
    if (!(await ensurePermission(SR))) throw new Error('فعّل إذن الميكروفون من إعدادات الهاتف');
    await SR.removeAllListeners();
    await SR.addListener('partialResults', d => {
      if (gen === st.gen && d && d.matches) d.matches.forEach(handle);
    });
    st.native = true;

    // حلقة استماع متواصلة: كل جلسة تنتهي بعد صمت، فنبدأ أخرى فورا
    (async function listen() {
      let fails = 0;
      while (st.on && gen === st.gen) {
        try {
          const res = await SR.start({ language: st.lang, maxResults: 3, partialResults: true, popup: false });
          fails = 0;
          if (res && res.matches) res.matches.forEach(handle);
        } catch (e) {
          fails++;
          if (fails >= 3) {
            api.onError('الصوت توقف مؤقتا: ' + (e.message || e) + ' (يعاد المحاولة)');
            fails = 0;
            await sleep(3000);
          } else {
            await sleep(400);
          }
          continue;
        }
        await sleep(100);
      }
    })();
  }

  function startWeb(gen) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) throw new Error('المتصفح لا يدعم التعرف على الكلام. استعمل Chrome أو Edge.');
    const rec = new SR();
    rec.lang = st.lang; rec.continuous = true; rec.interimResults = true;
    rec.onresult = e => {
      if (gen !== st.gen) return;
      for (let i = e.resultIndex; i < e.results.length; i++) handle(e.results[i][0].transcript);
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        st.on = false; api.onError('إذن الميكروفون مرفوض'); api.onState(false);
      }
    };
    rec.onend = () => {
      if (st.on && gen === st.gen) setTimeout(() => { try { rec.start(); } catch (_) {} }, 300);
    };
    rec.start();
    st.rec = rec;
  }

  async function start(lang) {
    if (st.on) return;
    st.lang = lang || 'fr-FR';
    st.on = true;
    const gen = ++st.gen;
    try {
      if (isNative()) await startNative(gen);
      else startWeb(gen);
      api.onState(true);
    } catch (e) {
      st.on = false;
      api.onState(false);
      throw e;
    }
  }

  async function stop() {
    st.on = false;
    st.gen++;
    try { if (st.native && plugin()) await plugin().stop(); } catch (_) {}
    try { if (st.rec) st.rec.stop(); } catch (_) {}
    st.rec = null;
    api.onState(false);
  }

  return Object.assign(api, { start, stop, handle, isOn: () => st.on });
})();
