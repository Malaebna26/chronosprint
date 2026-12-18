/*
 * StartCue: إشارة انطلاق مسجلة مسبقا، مثل: "Avant mark. Prêt. Partez"
 *  - يسجل الأستاذ الإشارة داخل التطبيق، ثم يضغط علامة "Partez" عند قولها داخل التسجيل
 *  - عند الضغط على زر انطلاق تُشغَّل الإشارة، ويبدأ العداد لحظة علامة Partez بالضبط
 * الحفظ: يتم في التخزين العادي للتطبيق (يُشفّر إن كان القفل مفعلا)، كنص base64 صغير
 */
const StartCue = (() => {
  const MAX_MS = 15000;               // أقصى مدة لتسجيل الإشارة
  let rec = null, chunks = [], t0 = 0, marker = null;
  let audio = null, timer = null;

  function pickMime() {
    const list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    const ok = m => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m);
    return list.find(ok) || '';
  }

  const isRecording = () => !!rec;
  const isPlaying = () => !!audio;

  // بدء التسجيل: يطلب إذن الميكروفون عند الحاجة
  async function startRecording() {
    if (rec) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('التسجيل الصوتي غير مدعوم في هذا الجهاز');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = pickMime();
    chunks = []; marker = null;
    rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    t0 = performance.now();
    rec.start();
  }

  // علامة Partez: تُسجل لحظة الضغط بالثواني منذ بدء التسجيل (آخر ضغطة تُعتمد)
  function markPartez() {
    if (!rec) return null;
    marker = (performance.now() - t0) / 1000;
    return marker;
  }

  const blobToDataURL = blob => new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error || new Error('تعذر قراءة التسجيل'));
    fr.readAsDataURL(blob);
  });

  // إنهاء التسجيل: يعيد { data, mime, marker }
  function stopRecording() {
    return new Promise((resolve, reject) => {
      if (!rec) return reject(new Error('لا يوجد تسجيل جارٍ'));
      const r = rec, mark = marker;
      rec = null;
      r.onstop = async () => {
        try { if (r.stream) r.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
        try {
          const type = r.mimeType || 'audio/webm';
          const data = await blobToDataURL(new Blob(chunks, { type }));
          chunks = [];
          if (mark == null) return reject(new Error('لم تُحدَّد علامة Partez. اضغط الزر عند قولها داخل التسجيل'));
          resolve({ data, mime: type, marker: mark });
        } catch (e) { reject(e); }
      };
      r.stop();
    });
  }

  function stopPlay() {
    clearTimeout(timer); timer = null;
    if (audio) { try { audio.pause(); } catch (_) {} }
    audio = null;
  }

  // تحويل النص المحفوظ (data:) إلى blob: لأن سياسة الأمان تمنع data: في الصوت
  function toBlobUrl(dataUrl) {
    const m = /^data:([^;,]+)[^,]*,(.*)$/.exec(String(dataUrl || ''));
    if (!m) throw new Error('الإشارة المحفوظة تالفة');
    const bin = atob(m[2]), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([u8], { type: m[1] }));
  }

  // الإشارة المدمجة في التطبيق (www/audio/start.mp3): تُستعمل إن لم يسجل المستخدم إشارة خاصة.
  // العداد يبدأ عند الزمن marker (بالثواني): بداية النغمة الطويلة الأخيرة في الملف.
  // ثلاث إشارات مدمجة حسب اللغة. قيم marker تقديرية من شكل الموجة وتحتاج تأكيداً على الهاتف:
  // الإنجليزية: النغمة الطويلة الأخيرة؛ الفرنسية والعربية: بداية الكلمة الأخيرة (Partez / انطلق).
  const DEFAULT_CUES = {
    en: { url: 'audio/start-en.mp3', mime: 'audio/mpeg', marker: 4.0, builtin: true },
    fr: { url: 'audio/start-fr.mp3', mime: 'audio/mpeg', marker: 11.86, builtin: true },
    ar: { url: 'audio/start-ar.mp3', mime: 'audio/mpeg', marker: 9.6, builtin: true },
  };

  // تشغيل الإشارة؛ onMark تُستدعى لحظة علامة Partez (لتشغيل العداد)
  function play(cue, onMark) {
    stopPlay();
    const builtin = !!cue.url;
    const url = builtin ? cue.url : toBlobUrl(cue.data);
    const a = new Audio(url);
    audio = a;
    const done = () => { if (!builtin) URL.revokeObjectURL(url); if (audio === a) audio = null; };
    a.onended = done;
    const p = a.play();
    if (onMark) timer = setTimeout(() => { timer = null; onMark(); }, Math.max(0, cue.marker * 1000));
    return Promise.resolve(p).catch(err => { done(); clearTimeout(timer); timer = null; throw err; });
  }

  return { startRecording, markPartez, stopRecording, play, stop: stopPlay, isRecording, isPlaying, MAX_MS, DEFAULT_CUES };
})();
