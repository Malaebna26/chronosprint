/* ChronoSprint - منطق التطبيق الرئيسي */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const K = { classes: 'cs.classes.v2', races: 'cs.races.v2', session: 'cs.session.v2', settings: 'cs.settings.v2' };
  const DEFAULT_SETTINGS = { distance: 50, lineX: 50, sens: 5, lang: 'fr-FR' };
  // Store: في الوضع المشفر تُحفظ كل البيانات في الذاكرة وتُكتب مشفرة عند كل تغيير
  const Store = { key: null, mem: {}, encrypted: false, chain: Promise.resolve() };
  const load = (k, d) => {
    if (Store.encrypted) { const v = Store.mem[k]; return v === undefined ? d : v; }
    try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (_) { return d; }
  };
  const put = (k, v) => {
    if (Store.encrypted) {
      if (!Store.key) return;                      // التطبيق مقفل: لا كتابة
      Store.mem[k] = v; persistVault(); return;
    }
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { toast('مساحة التخزين ممتلئة'); }
  };
  function persistVault() {
    const snap = JSON.parse(JSON.stringify(Store.mem)), key = Store.key;
    Store.chain = Store.chain
      .then(() => Vault.writeBundle(localStorage, key, snap))
      .catch(() => toast('تعذر حفظ البيانات المشفرة'));
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let classes = [], races = [], settings = { ...DEFAULT_SETTINGS }, session = null;
  // {ci, distance, times{si:t}, inHeat{si:bool}, arrivals[{id,t}], selected}
  function loadState() {
    classes = load(K.classes, []);
    races = load(K.races, []);
    settings = Object.assign({ ...DEFAULT_SETTINGS }, load(K.settings, {}));
    session = load(K.session, null);
  }
  const arrPhoto = new Map();                 // id وصول -> صورة (ذاكرة فقط)
  const athPhoto = new Map();                 // رقم التلميذ (si) -> صورة (ذاكرة فقط)
  const race = { running: false, start: 0, raf: 0, lastStop: -1e9, count: 0, podium: [] };
  const PODIUM = 3;   // ينتهي السباق تلقائيا عند وصول أول ثلاثة

  const saveSession = () => put(K.session, session);
  const saveSettings = () => put(K.settings, settings);

  /* ---------- نوافذ داخل التطبيق (تعمل في WebView أندرويد) ---------- */
  function dialog({ title = '', message = '', input = false, type = 'text', ok = 'حسنا', cancel = null, placeholder = '' }) {
    return new Promise(resolve => {
      $('mTitle').textContent = title; $('mMsg').textContent = message;
      const field = $('mInput');
      field.hidden = !input; field.type = type; field.value = ''; field.placeholder = placeholder;
      $('mCancel').hidden = !cancel; $('mCancel').textContent = cancel || '';
      $('mOk').textContent = ok;
      $('modal').hidden = false;
      if (input) setTimeout(() => field.focus(), 50);
      const done = v => { $('modal').hidden = true; $('mOk').onclick = null; $('mCancel').onclick = null; resolve(v); };
      $('mOk').onclick = () => done(input ? field.value : true);
      $('mCancel').onclick = () => done(input ? null : false);
    });
  }
  const askAlert = (message, title = 'تنبيه') => dialog({ title, message });
  const askConfirm = (message, title = 'تأكيد') => dialog({ title, message, ok: 'موافق', cancel: 'إلغاء' });
  const askInput = (message, opts = {}) => dialog({ title: opts.title || 'إدخال', message, input: true, ok: 'حفظ', cancel: 'إلغاء', type: opts.type || 'text', placeholder: opts.placeholder || '' });

  /* ---------- أدوات واجهة ---------- */
  function toast(msg, ms = 2600) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms);
  }
  let AC = null;
  let cueBusy = false;   // تشغيل إشارة الانطلاق جارٍ (يمنع التكرار وأوامر الصوت)
  function beep(f = 880, ms = 180) {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      const o = AC.createOscillator(), g = AC.createGain();
      o.frequency.value = f; g.gain.value = 0.25;
      o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + ms / 1000);
    } catch (_) {}
  }
  const vibrate = ms => { if (navigator.vibrate) navigator.vibrate(ms); };
  function flash() { const f = $('flash'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 220); }
  function setStatus(txt, cls) { const s = $('raceStatus'); s.textContent = txt; s.className = 'pill ' + (cls || ''); }
  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    window.scrollTo(0, 0);
  }

  /* ---------- الرئيسية ---------- */
  function renderHome() {
    const list = $('classList'); list.innerHTML = '';
    $('noClasses').style.display = classes.length ? 'none' : 'block';
    classes.forEach((c, ci) => {
      const boys = c.students.filter(s => s.gender === 'ذكر').length;
      const girls = c.students.filter(s => s.gender === 'أنثى').length;
      const b = document.createElement('button');
      b.className = 'class-card';
      b.innerHTML = `<div class="cc-name">${esc(c.name)}</div>
        <div class="cc-meta">${c.students.length} تلميذ · ${boys} ذكور · ${girls} إناث</div>
        <div class="cc-go">ابدأ السباق ←</div>`;
      b.onclick = () => openClass(ci);
      list.appendChild(b);
    });

    const hist = $('history'); hist.innerHTML = '';
    if (!races.length) hist.innerHTML = '<div class="empty">' + I18n.t('noHistory') + '</div>';
    races.slice(0, 30).forEach((r, i) => {
      const d = document.createElement('div'); d.className = 'hist-item';
      const top = r.results.slice(0, 3).map(x => `${x.rank}. ${esc(x.name)} (${x.time.toFixed(2)})`).join(' · ');
      d.innerHTML = `<div><b>${esc(r.className)}</b> · ${r.distance} م · <small>${new Date(r.date).toLocaleDateString('fr-FR')}</small></div>
        <div class="muted">${top}</div>
        <div class="row"><button class="btn small" data-x>📤 تصدير</button><button class="btn small ghost-d" data-d>حذف</button></div>`;
      d.querySelector('[data-x]').onclick = () => exportRecord(r);
      d.querySelector('[data-d]').onclick = async () => {
        if (!(await askConfirm('حذف هذا السباق من السجل؟'))) return;
        races.splice(i, 1); put(K.races, races); renderHome();
      };
      hist.appendChild(d);
    });
  }

  async function importFile(file) {
    if (typeof XLSX === 'undefined') throw new Error('مكتبة Excel غير محملة');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sheets = wb.SheetNames.map(n => ({
      name: n,
      rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true }),
    }));
    const { classes: found, warnings: warns } = RosterParser.parseWorkbook(sheets);
    if (!found.length) { await askAlert('لم نجد تلاميذ في الملف.\nتأكد من وجود عمود للاسم (اللقب و الاسم، أو اللقب والاسم في عمودين) في الجدول.'); return; }
    found.forEach(nc => {
      const i = classes.findIndex(c => c.name === nc.name);
      if (i >= 0) classes[i] = nc; else classes.push(nc);
    });
    put(K.classes, classes);
    session = null; put(K.session, null);
    renderHome();
    toast(`تم استيراد ${found.length} قسم · ${found.reduce((a, c) => a + c.students.length, 0)} تلميذ ✔`, 3500);
    if (warns.length) askAlert('تنبيهات أثناء الاستيراد:\n' + warns.join('\n'));
  }

  function downloadTemplate() {
    const rows = [
      ['قوائم تلاميذ قسم 1 متوسط1'], [],
      ['معيد', 'الجنس', 'تاريخ الميلاد', 'اللقب و الاسم', 'الرقم'],
      ['لا', 'ذكر', '01/01/2013', 'مثال أحمد', 1],
      ['لا', 'أنثى', '01/02/2013', 'مثال فاطمة', 2],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Liste');
    saveWorkbook(wb, 'template_eleves.xlsx');
  }

  /* ---------- الحصص والسباق ---------- */
  function newSession(ci) {
    const inHeat = {};
    classes[ci].students.forEach((_, si) => inHeat[si] = true);
    return { ci, distance: settings.distance, times: {}, inHeat, arrivals: [], selected: null, filter: 'all' };
  }
  function openClass(ci) {
    if (!session || session.ci !== ci) session = newSession(ci);
    session.distance = settings.distance;
    saveSession();
    show('race');
    renderRace();
    setStatus('جاهز');
    $('clock').textContent = '0.00';
    autoStartSensors();
  }

  // يشغّل الأوامر الصوتية والكاميرا تلقائيا عند دخول القسم.
  // يُستدعى من نقرة المستخدم على القسم، لذلك يُسمح للمتصفح بطلب الإذن.
  async function autoStartSensors() {
    if (!VoiceCommander.isOn()) {
      try { await VoiceCommander.start(settings.lang); }
      catch (e) { $('voiceState').textContent = '⚠ ' + e.message; }
    }
    if (!FinishCamera.isRunning()) {
      try {
        await FinishCamera.start($('video'));
        $('btnCam').textContent = '📷 إيقاف الكاميرا';
        $('camMsg').style.display = 'none';
      } catch (e) {
        $('camMsg').textContent = e.message;
        $('camMsg').style.display = 'flex';
      }
    }
  }
  function leaveRace() {
    stopRace(); cueStop();
    FinishCamera.stop();
    $('btnCam').textContent = '📷 تشغيل الكاميرا';
    $('camMsg').style.display = 'flex';
    show('home');
    renderHome();
  }

  function matchesFilter(s, f) {
    if (f === 'boys') return s.gender === 'ذكر';
    if (f === 'girls') return s.gender === 'أنثى';
    if (f === 'repeat') return !!s.repeat;
    return true;
  }

  // صفوف التقرير: التلاميذ الذين لهم زمن فقط، مرتبين حسب الزمن، وكل صف يحمل اسم التلميذ وزمنه
  function reportRows() {
    const cls = classes[session.ci], rk = ranks();
    return cls.students
      .map((s, si) => ({ s, t: session.times[si] ?? null, rank: rk[si] ?? null, inHeat: !!session.inHeat[si] }))
      .filter(x => x.t != null)
      .sort((a, b) => a.t - b.t);
  }

  // قسم واحد = صفحة A4 واحدة (الطباعة تفرض ذلك في reportDocument)
  function printHtml() {
    const cls = classes[session.ci];
    const rows = reportRows().map(x => `<tr><td>${x.rank}</td><td>${esc(x.s.num)}</td>
      <td>${esc(x.s.name)}${x.s.repeat ? ' (معيد)' : ''}</td><td>${esc(x.s.gender)}</td>
      <td>${esc(x.s.birth)}</td><td>${x.t.toFixed(2)}</td></tr>`).join('');
    return `<section class="sheet"><h1>نتائج سباق ${session.distance} م — ${esc(cls.name)}</h1>
      <p>التاريخ: ${new Date().toLocaleDateString('fr-FR')}</p>
      <table><thead><tr><th>الترتيب</th><th>الرقم</th><th>اللقب و الاسم</th><th>الجنس</th><th>الميلاد</th><th>الزمن (ث)</th></tr></thead>
      <tbody>${rows}</tbody></table></section>`;
  }

  // تنسيق التقرير (يُستعمل للمعاينة المطبوعة وملف PDF معاً)
  const REPORT_CSS = `
        @page{size:A4;margin:10mm}
        body{font-family:Arial,sans-serif;margin:0;color:#000}
        .sheet{height:277mm;overflow:hidden;page-break-after:always;break-after:page}
        .sheet:last-child{page-break-after:auto;break-after:auto}
        h1{font-size:18px;margin:0 0 4px}
        p{font-size:12px;margin:0 0 6px}
        table{width:100%;border-collapse:collapse}
        th,td{border:1px solid #444;padding:2px 5px;font-size:11px;line-height:1.3;text-align:right}
        th{background:#eee}
`;

  // مستند HTML كامل يُحفظ ويُشارك على الهاتف (يُفتح في المتصفح ويُطبع منه)
  function reportDocument() {
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>نتائج السباق</title>
      <style>${REPORT_CSS}</style></head><body>${printHtml()}</body></html>`;
  }

  // PDF: صفحة A4 لكل قسم، تُرسم بالمتصفح (فيدعم العربية) ثم تُحفظ
  async function exportPdf() {
    if (!session || !classes[session.ci]) return toast('لا يوجد قسم مفتوح');
    if (!Object.keys(session.times).length) return toast('لا توجد أزمنة لتصديرها');
    const host = document.createElement('div');
    host.setAttribute('dir', 'rtl');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff;color:#000;font-family:Arial,sans-serif';
    host.innerHTML = `<style>${REPORT_CSS}</style>${printHtml()}`;
    document.body.appendChild(host);
    try {
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      const sheets = host.querySelectorAll('.sheet');
      for (let i = 0; i < sheets.length; i++) {
        if (i) pdf.addPage('a4', 'portrait');
        const canvas = await html2canvas(sheets[i], { scale: 2, backgroundColor: '#ffffff' });
        const h = Math.min(297, canvas.height * 210 / canvas.width);
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, h);
      }
      const d = new Date().toISOString().slice(0, 10);
      await savePdf(pdf, `chronosprint_${session.distance}m_${d}.pdf`);
    } catch (e) { await askAlert('تعذر إنشاء ملف PDF: ' + (e.message || e)); }
    finally { host.remove(); }
  }

  // على الهاتف: حفظ مؤقت ثم مشاركة، وفي المتصفح: تنزيل مباشر
  async function savePdf(pdf, filename) {
    const cap = window.Capacitor;
    const P = cap && cap.Plugins;
    if (cap && cap.isNativePlatform && cap.isNativePlatform() && P && P.Filesystem && P.Share) {
      const uri = pdf.output('datauristring');
      const data = uri.slice(uri.indexOf(',') + 1);
      const r = await P.Filesystem.writeFile({ path: filename, data, directory: 'CACHE', recursive: true });
      await P.Share.share({ title: filename, url: r.uri, dialogTitle: 'مشاركة التقرير' });
    } else {
      pdf.save(filename);
    }
  }

  // على الهاتف: window.print() لا يعمل داخل التطبيق، فنحفظ التقرير ونشاركه
  async function shareReport() {
    const P = window.Capacitor.Plugins;
    const d = new Date().toISOString().slice(0, 10);
    const filename = `chronosprint_${session.distance}m_${d}.html`;
    const r = await P.Filesystem.writeFile({ path: filename, data: reportDocument(), directory: 'CACHE', encoding: 'utf8', recursive: true });
    await P.Share.share({ title: filename, url: r.uri, dialogTitle: 'مشاركة التقرير' });
  }

  function ranks() {
    const arr = Object.entries(session.times).map(([si, t]) => ({ si: +si, t })).sort((a, b) => a.t - b.t);
    const m = {};
    arr.forEach((x, i) => { m[x.si] = (i > 0 && arr[i - 1].t === x.t) ? m[arr[i - 1].si] : i + 1; });
    return m;
  }

  function renderRace() {
    const cls = classes[session.ci];
    if (!cls) return show('home');
    $('raceTitle').textContent = cls.name;
    $('raceSub').textContent = `${cls.students.length} تلميذ`;
    $('distance').value = session.distance;
    const rk = ranks();
    const tb = $('athletes'); tb.innerHTML = '';
    const filter = session.filter || 'all';
    $('filter').value = filter;
    cls.students.forEach((s, si) => {
      if (!matchesFilter(s, filter)) return;
      const t = session.times[si];
      const tr = document.createElement('tr');
      tr.dataset.si = si;
      if (t != null) tr.classList.add('done');
      else if (session.selected != null) tr.classList.add('armed');
      tr.innerHTML = `
        <td><input type="checkbox" ${session.inHeat[si] ? 'checked' : ''}></td>
        <td>${s.num}</td>
        <td class="nm">${esc(s.name)}${s.repeat ? ' <span class="tag">معيد</span>' : ''}</td>
        <td>${esc(s.gender)}</td><td>${esc(s.birth)}</td>
        <td class="tm">${t == null ? '—' : t.toFixed(2)}</td>
        <td class="rk">${rk[si] ?? '—'}</td>
        <td class="acts">${athPhoto.has(si) ? `<a href="${athPhoto.get(si)}" target="_blank">📷</a>` : ''}<button class="x" title="مسح الزمن">✖</button></td>`;
      tb.appendChild(tr);
    });
    refreshCue();
    const inHeat = Object.values(session.inHeat).filter(Boolean).length;
    $('countInfo').textContent = `(${inHeat} في الجولة · ${Object.keys(session.times).length} مسجّل)`;
    renderArrivals();
  }

  function renderArrivals() {
    const box = $('arrivals'); box.innerHTML = '';
    if (!session.arrivals.length) box.innerHTML = '<div class="empty small">لا توجد أزمنة وصول بعد</div>';
    session.arrivals.forEach((a, i) => {
      const d = document.createElement('div');
      d.className = 'arr' + (session.selected === a.id ? ' sel' : '');
      const ph = arrPhoto.get(a.id);
      d.innerHTML = `${ph ? `<img src="${ph}" alt="">` : '<div class="noimg">⏱</div>'}
        <div><b>${a.t.toFixed(2)} s</b><small>وصول #${i + 1}${session.selected === a.id ? ' · محدد' : ''}</small></div>`;
      d.onclick = () => { session.selected = session.selected === a.id ? null : a.id; saveSession(); renderRace(); };
      box.appendChild(d);
    });
    $('arrHint').textContent = session.selected != null
      ? 'اضغط الآن على اسم التلميذ لتعيين هذا الزمن'
      : 'اختر زمنا ثم اضغط اسم التلميذ، أو اضغط الاسم مباشرة لأقدم زمن';
  }

  function assign(si) {
    const arr = session.selected != null
      ? session.arrivals.find(a => a.id === session.selected)
      : session.arrivals[0];
    if (!arr) { vibrate(60); toast('لا توجد أزمنة وصول. سجّل الوصول أولا'); return; }
    session.times[si] = arr.t;
    if (arrPhoto.has(arr.id)) athPhoto.set(si, arrPhoto.get(arr.id));
    const pod = race.podium.find(p => p.id === arr.id);
    if (pod) { pod.name = classes[session.ci].students[si].name; renderPodium(); }
    session.arrivals = session.arrivals.filter(a => a !== arr);
    session.selected = null;
    saveSession(); renderRace();
  }

  function startRace() {
    if (!session) return toast('اختر قسما أولا');
    if (race.running) return;
    if (!Object.values(session.inHeat).some(Boolean)) return toast('حدد التلاميذ المشاركين (✔)');
    race.running = true; race.start = performance.now();
    race.count = 0; race.podium = []; renderPodium();
    session.arrivals = []; session.selected = null; saveSession();
    setStatus('🏁 السباق جارٍ', 'run');
    beep(1000, 450); vibrate(200);
    $('btnGo').disabled = true; $('btnStop').disabled = false;
    tick(); renderArrivals();
  }
  /* ---------- إشارة الانطلاق المسجلة مسبقا ---------- */
  // الإشارة الخاصة بالمستخدم إن سجّلها، وإلا الإشارة المدمجة في التطبيق
  // لغة الإشارة المختارة (إنجليزي افتراضياً). الإشارة الخاصة المسجلة تتقدم عليها.
  const getCueLang = () => { const l = load('cs.cuelang', 'en'); return StartCue.DEFAULT_CUES[l] ? l : 'en'; };
  const getCue = () => load('cs.startcue', null) || StartCue.DEFAULT_CUES[getCueLang()];
  function refreshCue() {
    const c = getCue();
    const custom = !!load('cs.startcue', null);
    const lang = getCueLang();
    document.querySelectorAll('.lang-card').forEach(card => {
      const on = card.dataset.lang === lang;
      card.classList.toggle('on', on);
      card.querySelector('.lang-pick').setAttribute('aria-pressed', String(on));
    });
    $('cueState').textContent = custom
      ? `✔ إشارة خاصة محفوظة · العداد يبدأ عند ${c.marker.toFixed(2)} ث`
      : `🔊 الإشارة المدمجة (${{ en: 'English', fr: 'Français', ar: 'العربية' }[lang]}) · العداد يبدأ عند ${c.marker.toFixed(2)} ث`;
    $('btnCuePlay').disabled = false; $('btnCueDel').disabled = !custom;
  }
  function startBlockReason() {
    if (!session) return 'اختر قسما أولا';
    if (!Object.values(session.inHeat).some(Boolean)) return 'حدد التلاميذ المشاركين (✔)';
    return null;
  }
  // زر انطلاق والأمر الصوتي: تشغيل الإشارة المسجلة إن وُجدت، ثم العداد عند Partez
  function beginRace() {
    if (race.running || cueBusy) return;
    const why = startBlockReason();
    if (why) return toast(why);
    const c = getCue();
    if (!c) return startRace();
    cueBusy = true;
    setStatus('🔊 الإشارة تعمل...', 'idle');
    StartCue.play(c, () => { cueBusy = false; startRace(); })
      .catch(err => {
        cueBusy = false; setStatus('جاهز', 'idle');
        askAlert('تعذر تشغيل الإشارة: ' + (err.message || err));
      });
  }
  function cueStop() { cueBusy = false; StartCue.stop(); }
  let cueTimer = null, cueVoiceWas = false;
  let cueDraft = null, cueDraftUrl = null;
  function closeCueDraft() {
    cueDraft = null;
    $('cueAudio').pause(); $('cueAudio').removeAttribute('src');
    if (cueDraftUrl) { URL.revokeObjectURL(cueDraftUrl); cueDraftUrl = null; }
    $('cueEditor').hidden = true;
  }
  async function toggleCueRecording() {
    if (StartCue.isRecording()) {
      clearTimeout(cueTimer);
      try {
        const cue = await StartCue.stopRecording();
        put('cs.startcue', cue);
        toast('تم حفظ الإشارة ✔');
      } catch (e) { await askAlert(e.message || String(e)); }
      $('btnCueRec').textContent = '⏺ تسجيل الإشارة';
      $('btnCueMark').hidden = true;
      refreshCue();
      if (cueVoiceWas) { cueVoiceWas = false; VoiceCommander.start(settings.lang).catch(() => {}); }
      return;
    }
    // الميكروفون يُستعمل للتسجيل: نوقف الأوامر الصوتية مؤقتا
    cueVoiceWas = VoiceCommander.isOn();
    if (cueVoiceWas) await VoiceCommander.stop();
    try {
      await StartCue.startRecording();
    } catch (e) {
      cueVoiceWas = false;
      await askAlert('تعذر بدء التسجيل: ' + (e.name ? e.name + ' - ' : '') + (e.message || e));
      return;
    }
    $('btnCueRec').textContent = '⏹ إنهاء التسجيل';
    $('btnCueMark').hidden = false;
    $('cueState').textContent = 'قل: Avant mark · Prêt · Partez، واضغط "Partez الآن" عند كلمة Partez';
    // حد أقصى للتسجيل حتى لا يكبر الملف
    cueTimer = setTimeout(() => { if (StartCue.isRecording()) toggleCueRecording(); }, StartCue.MAX_MS);
  }

  function tick() {
    if (!race.running) return;
    $('clock').textContent = ((performance.now() - race.start) / 1000).toFixed(2);
    race.raf = requestAnimationFrame(tick);
  }
  function stopRace() {
    if (!race.running) return;
    race.running = false; race.lastStop = performance.now();
    cancelAnimationFrame(race.raf);
    beep(520, 300);
    setStatus('⏹ انتهى السباق · عيّن الأزمنة');
    $('btnGo').disabled = false; $('btnStop').disabled = true;
  }
  function registerArrival(now, photo) {
    if (!race.running) return;
    const a = { id: uid(), t: (now - race.start) / 1000 };
    const prev = session.arrivals[session.arrivals.length - 1];
    session.arrivals.push(a);
    // وصولان متقاربان جداً: نطلب مراجعة الصور قبل اعتماد الترتيب
    if (prev && a.t - prev.t < 0.3) toast('وصولان متقاربان جداً: راجع الصور قبل اعتماد الترتيب', 4000);
    if (photo) arrPhoto.set(a.id, photo);
    flash(); beep(1400, 120); vibrate(120);
    saveSession(); renderArrivals();
    race.count++;
    if (race.podium.length < PODIUM) { race.podium.push({ id: a.id, t: a.t, photo: photo || null, name: '' }); renderPodium(); }
    if (race.count >= PODIUM) {
      stopRace();
      toast('وصل أول ثلاثة: انتهى السباق 🏁', 3000);
    }
  }

  // منصة أول ثلاثة: لقطة الوصول والزمن لكل واحد، واسم التلميذ عند تعيينه
  function renderPodium() {
    const box = $('podium');
    const medals = ['🥇 الأول', '🥈 الثاني', '🥉 الثالث'];
    box.hidden = !race.podium.length;
    const list = $('podiumList'); list.innerHTML = '';
    race.podium.forEach((p, i) => {
      const d = document.createElement('div');
      d.className = 'podium-card p' + (i + 1);
      d.innerHTML = `${p.photo ? `<img src="${p.photo}" alt="">` : '<div class="noimg">⏱</div>'}
        <div class="pod-rank">${medals[i]}</div>
        <div class="pod-time">${p.t.toFixed(2)} s</div>
        <div class="pod-name">${esc(p.name || '—')}</div>`;
      list.appendChild(d);
    });
  }

  /* ---------- السجل والتصدير ---------- */
  function buildRecord() {
    const cls = classes[session.ci], rk = ranks();
    const results = Object.entries(session.times).map(([si, t]) => ({ si: +si, t }))
      .sort((a, b) => a.t - b.t)
      .map(x => {
        const s = cls.students[x.si];
        return { rank: rk[x.si], num: s.num, name: s.name, gender: s.gender, birth: s.birth, time: x.t };
      });
    return { id: uid(), date: new Date().toISOString(), className: cls.name, distance: session.distance, results };
  }
  function saveRace() {
    const rec = buildRecord();
    if (!rec.results.length) return toast('لا توجد نتائج لحفظها');
    races.unshift(rec); races = races.slice(0, 100); put(K.races, races);
    toast('تم حفظ السباق في السجل ✔');
  }

  function exportRecord(rec) {
    const rows = [
      ['نتائج سباق'],
      ['القسم', rec.className],
      ['المسافة (م)', rec.distance],
      ['التاريخ', new Date(rec.date).toLocaleDateString('fr-FR')],
      [],
      ['الترتيب', 'الرقم', 'اللقب و الاسم', 'الجنس', 'تاريخ الميلاد', 'الزمن (ث)'],
    ];
    rec.results.forEach(r => rows.push([r.rank, r.num, r.name, r.gender, r.birth, Number(r.time.toFixed(2))]));
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 10 }, { wch: 8 }, { wch: 30 }, { wch: 10 }, { wch: 14 }, { wch: 12 }];
    // طباعة: ورقة A4 عمودية، القسم كله في صفحة واحدة
    ws['!pageSetup'] = { paperSize: 9, orientation: 'portrait', fitToWidth: 1, fitToHeight: 1 };
    ws['!margins'] = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 };
    const wb = XLSX.utils.book_new();
    // اسم الورقة = اسم القسم (بحد أقصى 31 حرفاً، دون محارف محظورة في Excel)
    const sheetName = String(rec.className || 'النتائج').replace(/[\\\/?*\[\]:]/g, '').slice(0, 31) || 'النتائج';
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    saveWorkbook(wb, `results_${rec.distance}m_${rec.date.slice(0, 10)}.xlsx`);
  }

  // على الهاتف: حفظ مؤقت ثم مشاركة (واتساب/بريد/Drive)، وفي المتصفح: تنزيل مباشر
  async function saveWorkbook(wb, filename) {
    try {
      const cap = window.Capacitor;
      const P = cap && cap.Plugins;
      if (cap && cap.isNativePlatform && cap.isNativePlatform() && P && P.Filesystem && P.Share) {
        const data = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
        const r = await P.Filesystem.writeFile({ path: filename, data, directory: 'CACHE', recursive: true });
        await P.Share.share({ title: filename, url: r.uri, dialogTitle: 'مشاركة النتائج' });
      } else {
        XLSX.writeFile(wb, filename);
      }
    } catch (e) { await askAlert('تعذر حفظ الملف: ' + (e.message || e)); }
  }

  /* ---------- ربط الأحداث ---------- */
  function bind() {
    $('fileInput').onchange = e => {
      const f = e.target.files[0]; e.target.value = '';
      if (f) importFile(f).catch(err => askAlert('تعذر قراءة الملف: ' + err.message));
    };
    $('btnTemplate').onclick = downloadTemplate;
    $('btnBack').onclick = leaveRace;
    $('btnSupport').onclick = () => { $('supportModal').hidden = false; };
    $('supClose').onclick = () => { $('supportModal').hidden = true; };
    $('supportModal').onclick = e => { if (e.target.id === 'supportModal') $('supportModal').hidden = true; };

    $('distance').onchange = e => {
      settings.distance = +e.target.value; saveSettings();
      if (session) { session.distance = settings.distance; saveSession(); }
    };
    $('btnGo').onclick = beginRace;
    $('btnCueRec').onclick = () => toggleCueRecording();
    document.querySelectorAll('.lang-pick').forEach(b => b.onclick = () => { put('cs.cuelang', b.dataset.lang); refreshCue(); });
    // معاينة كل لغة بزرها الخاص، بالإشارة المدمجة لتلك اللغة نفسها
    document.querySelectorAll('.lang-play').forEach(b => b.onclick = () => {
      const cue = StartCue.DEFAULT_CUES[b.dataset.play];
      if (cue) StartCue.play(cue, null).catch(err => askAlert('تعذر تشغيل الإشارة: ' + (err.message || err)));
    });
    $('btnCueUpload').onclick = () => $('cueFile').click();
    $('cueFile').onchange = e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      if (f.size > 2 * 1024 * 1024) return askAlert('الملف كبير (أكثر من 2 ميغابايت). استعمل مقطعا قصيرا للإشارة.');
      const fr = new FileReader();
      fr.onload = () => {
        cueDraft = { data: fr.result, mime: f.type || 'audio/mpeg', marker: null };
        if (cueDraftUrl) URL.revokeObjectURL(cueDraftUrl);
        cueDraftUrl = URL.createObjectURL(f);
        $('cueAudio').src = cueDraftUrl;
        $('cueEditor').hidden = false;
        $('cueState').textContent = 'حدد نقطة Partez من الملف ثم احفظ';
      };
      fr.onerror = () => askAlert('تعذر قراءة الملف الصوتي');
      fr.readAsDataURL(f);
    };
    $('btnCueSetMark').onclick = () => {
      if (!cueDraft) return;
      cueDraft.marker = $('cueAudio').currentTime;
      $('cueState').textContent = `📍 نقطة Partez: ${cueDraft.marker.toFixed(2)} ث · اضغط حفظ`;
    };
    $('btnCueSave').onclick = () => {
      if (!cueDraft) return;
      if (cueDraft.marker == null) return toast('شغّل الملف واضغط "Partez الآن" أولا');
      put('cs.startcue', cueDraft);
      closeCueDraft();
      toast('تم حفظ الإشارة ✔');
      refreshCue();
    };
    $('btnCueCancel').onclick = () => { closeCueDraft(); refreshCue(); };
    $('btnCueMark').onclick = () => { StartCue.markPartez(); toast('تم تحديد Partez ✔', 1200); refreshCue(); $('cueState').textContent = '📍 حُددت علامة Partez · اضغط إنهاء التسجيل'; };
    $('btnCuePlay').onclick = () => {
      const c = getCue();
      if (!c) return;
      StartCue.play(c, null).catch(err => askAlert('تعذر تشغيل الإشارة: ' + (err.message || err)));
    };
    $('btnCueDel').onclick = async () => {
      if (!(await askConfirm('حذف الإشارة المسجلة؟'))) return;
      put('cs.startcue', null); refreshCue();
    };
    $('btnStop').onclick = stopRace;
    $('btnManual').onclick = () => {
      if (!race.running) return toast('ابدأ السباق أولا');
      registerArrival(performance.now(), FinishCamera.snapshot());
    };

    $('btnVoice').onclick = async () => {
      if (VoiceCommander.isOn()) return VoiceCommander.stop();
      try { await VoiceCommander.start(settings.lang); }
      catch (e) { await askAlert(e.message); }
    };
    $('lang').onchange = async e => {
      settings.lang = e.target.value; saveSettings();
      if (VoiceCommander.isOn()) { await VoiceCommander.stop(); VoiceCommander.start(settings.lang).catch(err => askAlert(err.message)); }
    };
    VoiceCommander.onState = on => {
      $('btnVoice').textContent = I18n.t(on ? 'voiceOnBtn' : 'voiceOffBtn');
      $('voiceState').textContent = I18n.t(on ? 'voiceOnState' : 'voiceOff');
    };
    VoiceCommander.onError = msg => { $('voiceState').textContent = '⚠ ' + msg; toast(msg, 4500); };
    VoiceCommander.onCommand = cmd => {
      if (cmd === 'go') {
        if (!$('race').classList.contains('active') || !session) return;
        if (cueBusy) return;
        if (!race.running && performance.now() - race.lastStop > 4000) { beginRace(); $('voiceState').textContent = '🏁 انطلاق بالأمر الصوتي'; }
      } else if (!race.running) {
        setStatus(cmd === 'set' ? '⏳ على علاماتكم' : '✅ جاهز', 'idle');
      }
    };

    $('btnCam').onclick = async () => {
      if (FinishCamera.isRunning()) {
        FinishCamera.stop();
        $('btnCam').textContent = '📷 تشغيل الكاميرا'; $('camMsg').style.display = 'flex';
        return;
      }
      try {
        await FinishCamera.start($('video'));
        $('btnCam').textContent = '📷 إيقاف الكاميرا'; $('camMsg').style.display = 'none';
      } catch (e) { await askAlert(e.message); }
    };
    FinishCamera.onFinish = (now, photo) => registerArrival(now, photo);
    FinishCamera.onMeter = (m, thr) => { $('motion').textContent = m.toFixed(1); $('thr').textContent = thr.toFixed(1); };
    $('lineX').oninput = e => {
      settings.lineX = +e.target.value; FinishCamera.setLine(settings.lineX);
      $('lineMark').style.left = settings.lineX + '%'; saveSettings();
    };
    $('sens').oninput = e => {
      settings.sens = +e.target.value; FinishCamera.setSensitivity(settings.sens); saveSettings();
    };

    $('athletes').onclick = e => {
      const tr = e.target.closest('tr'); if (!tr) return;
      const si = +tr.dataset.si;
      if (e.target.matches('input[type=checkbox]')) { session.inHeat[si] = e.target.checked; saveSession(); renderRace(); return; }
      if (e.target.closest('a')) return;
      if (e.target.closest('.x')) {
        delete session.times[si]; athPhoto.delete(si); saveSession(); renderRace(); return;
      }
      assign(si);
    };
    $('btnAll').onclick = () => {
      const cls = classes[session.ci];
      const vis = cls.students.map((s, si) => si).filter(si => matchesFilter(cls.students[si], session.filter || 'all'));
      const on = vis.some(si => !session.inHeat[si]);
      vis.forEach(si => session.inHeat[si] = on);
      saveSession(); renderRace();
    };
    $('filter').onchange = e => { session.filter = e.target.value; saveSession(); renderRace(); };
    $('btnPdf').onclick = exportPdf;
    $('btnPrint').onclick = async () => {
      if (!Object.keys(session.times).length) return toast('لا توجد أزمنة للطباعة بعد');
      try {
        const cap = window.Capacitor;
        if (cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins.Filesystem && cap.Plugins.Share) {
          await shareReport();
        } else {
          $('printArea').innerHTML = printHtml();
          window.print();
        }
      } catch (e) { await askAlert('تعذر تحضير التقرير: ' + (e.message || e)); }
    };
    $('btnClearArr').onclick = () => { session.arrivals = []; session.selected = null; saveSession(); renderArrivals(); };
    $('btnReset').onclick = async () => {
      if (!(await askConfirm('مسح كل الأزمنة المسجلة لهذا القسم؟'))) return;
      session.times = {}; athPhoto.clear(); saveSession(); renderRace();
    };
    $('btnSave').onclick = saveRace;
    $('btnExport').onclick = () => {
      const rec = buildRecord();
      if (!rec.results.length) return toast('لا توجد نتائج لتصديرها');
      exportRecord(rec);
    };

    document.addEventListener('keydown', e => {
      if (e.target.closest && e.target.closest('input,select,textarea')) return;
      if (!$('race').classList.contains('active')) return;
      if (e.key === 'Enter') beginRace();
      else if (e.key === 'Escape') stopRace();
      else if (e.key === 'f' || e.key === 'F') $('btnManual').click();
    });

    // زر الرجوع في أندرويد
    const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (App) App.addListener('backButton', () => {
      if ($('race').classList.contains('active')) leaveRace();
      else App.exitApp();
    });
  }

  /* ---------- القفل والتشفير ---------- */
  function startApp() {
    startVoiceAlways();
    $('lineX').value = settings.lineX; $('lineMark').style.left = settings.lineX + '%';
    FinishCamera.setLine(settings.lineX);
    $('sens').value = settings.sens; FinishCamera.setSensitivity(settings.sens);
    $('distance').value = settings.distance; $('lang').value = settings.lang;
    refreshLockControls();
    renderHome();
    show('home');
  }
  // الاستماع الصوتي مستمر منذ فتح التطبيق، ويتوقف فقط عند القفل أو الإيقاف اليدوي
  function startVoiceAlways() {
    if (VoiceCommander.isOn()) return;
    VoiceCommander.start(settings.lang).catch(e => {
      $('voiceState').textContent = '⚠ ' + e.message;
      toast(e.message, 4500);
    });
  }
  function refreshLockControls() {
    $('btnLockToggle').textContent = Store.encrypted ? '🔓 إلغاء القفل' : '🔒 تفعيل القفل بالرمز';
    $('btnLockNow').hidden = !Store.encrypted;
  }
  function showLock() {
    show('lock');
    $('pinInput').value = ''; $('lockMsg').textContent = '';
    setTimeout(() => $('pinInput').focus(), 50);
  }
  async function unlockApp() {
    const pin = $('pinInput').value;
    try {
      const key = await Vault.unlock(localStorage, pin);
      Store.mem = await Vault.readBundle(localStorage, key);
      Store.key = key; Store.encrypted = true;
      loadState(); startApp();
    } catch (e) {
      $('lockMsg').textContent = e.message;
      $('pinInput').value = ''; $('pinInput').focus();
    }
  }
  function lockApp() {
    if (!Store.encrypted || !Store.key) return;
    stopRace(); cueStop(); VoiceCommander.stop(); FinishCamera.stop();
    Store.key = null; Store.mem = {};
    classes = []; races = []; session = null; settings = { ...DEFAULT_SETTINGS };
    arrPhoto.clear(); athPhoto.clear();
    showLock();
  }
  async function toggleLock() {
    if (Store.encrypted) {
      if (!(await askConfirm('إلغاء القفل سيحفظ البيانات دون تشفير على الهاتف. متابعة؟'))) return;
      const plain = Store.mem;
      await Store.chain;
      Vault.wipe(localStorage);
      Store.encrypted = false; Store.key = null; Store.mem = {};
      Object.keys(plain).forEach(k => localStorage.setItem(k, JSON.stringify(plain[k])));
      refreshLockControls();
      toast('تم إلغاء القفل');
      return;
    }
    const pin = await askInput('أدخل رمزا من 6 إلى 8 أرقام لحماية بيانات التلاميذ', { title: 'رمز القفل', type: 'password', placeholder: '••••' });
    if (pin === null) return;
    const again = await askInput('أعد إدخال الرمز للتأكيد', { title: 'تأكيد الرمز', type: 'password', placeholder: '••••' });
    if (again !== pin) return askAlert('الرمزان غير متطابقين');
    if (!Vault.isValidPin(pin)) return askAlert('الرمز يجب أن يكون من 6 إلى 8 أرقام');
    const snapshot = {
      [K.classes]: classes, [K.races]: races, [K.settings]: settings,
      [K.session]: session,
    };
    Store.key = await Vault.setup(localStorage, pin);
    Store.mem = snapshot; Store.encrypted = true;
    Object.keys(snapshot).forEach(k => localStorage.removeItem(k));
    persistVault(); await Store.chain;
    refreshLockControls();
    toast('🔒 تم تفعيل القفل وتشفير البيانات ✔');
  }
  async function forgotPin() {
    if (!(await askConfirm('سيتم حذف كل البيانات المحفوظة على هذا الهاتف نهائيا (الأقسام والسجل والإعدادات). هل أنت متأكد؟', 'نسيت الرمز'))) return;
    Vault.wipe(localStorage);
    [K.classes, K.races, K.settings, K.session].forEach(k => localStorage.removeItem(k));
    Store.encrypted = false; Store.key = null; Store.mem = {};
    loadState(); startApp();
    toast('تم حذف البيانات. يمكنك البدء من جديد');
  }

  function boot() {
    bind();
    $('btnUnlock').onclick = unlockApp;
    $('pinInput').onkeydown = e => { if (e.key === 'Enter') unlockApp(); };
    $('btnForgotPin').onclick = forgotPin;
    $('btnLockToggle').onclick = toggleLock;
    $('btnLockNow').onclick = lockApp;
    // قفل تلقائي عند مغادرة التطبيق (الخلفية، أو قفل الشاشة)
    document.addEventListener('visibilitychange', () => { if (document.hidden) lockApp(); });

    if (Vault.hasVault(localStorage)) showLock();
    else { loadState(); startApp(); }
  }
  document.addEventListener('DOMContentLoaded', boot);
})();
