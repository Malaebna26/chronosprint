/* ChronoSprint: الوضع النهاري/الليلي، ولغة الواجهة (عربي / فرنسي)
 * تُحفظ الاختيارات في localStorage (تفضيل عرض فقط، لا بيانات تلاميذ).
 * أي قراءة أو كتابة محاطة بـ try/catch حتى لا يتعطل التطبيق إن منع المتصفح التخزين.
 */
(function () {
  'use strict';

  const DICT = {
    subtitle:     { ar: 'مؤقت السباق للتربية البدنية', fr: 'Chronomètre de course — EPS' },
    heroTitle:    { ar: 'سباق دقيق.<br>تسجيل بلا عناء.', fr: 'Course précise.<br>Saisie sans effort.' },
    heroText:     { ar: 'استورد قوائم الأقسام من ملف Excel الرسمي، ثم ابدأ السباق بالصوت أو الكاميرا.', fr: 'Importez les listes de classe depuis le fichier Excel officiel, puis lancez la course à la voix ou à la caméra.' },
    importBtn:    { ar: '📂 استيراد ملف Excel', fr: '📂 Importer un fichier Excel' },
    templateBtn:  { ar: '📄 قالب فارغ', fr: '📄 Modèle vide' },
    h_classes:    { ar: 'الأقسام', fr: 'Classes' },
    noClasses:    { ar: 'لا توجد أقسام بعد. استورد ملف Excel لتبدأ.', fr: 'Aucune classe pour le moment. Importez un fichier Excel pour commencer.' },
    h_history:    { ar: 'سجل السباقات', fr: 'Historique des courses' },
    h_security:   { ar: 'الأمان', fr: 'Sécurité' },
    securityText: { ar: 'يشفّر القفل بيانات التلاميذ على الهاتف، ويُقفَل التطبيق تلقائيا عند مغادرته.', fr: "Le verrouillage chiffre les données des élèves sur le téléphone et verrouille l'application automatiquement en la quittant." },
    lockNow:      { ar: 'قفل الآن', fr: 'Verrouiller maintenant' },
    go:           { ar: '▶ انطلاق', fr: '▶ Départ' },
    stop:         { ar: '⏹ نهاية', fr: '⏹ Arrivée finale' },
    manual:       { ar: '🏁 تسجيل وصول', fr: '🏁 Enregistrer une arrivée' },
    voiceOff:     { ar: 'الأوامر الصوتية متوقفة', fr: 'Commandes vocales arrêtées' },
    voiceOnState: { ar: 'الأوامر الصوتية تعمل: Avant · Prêt · Partez', fr: 'Commandes vocales actives : Avant · Prêt · Partez' },
    voiceOnBtn:   { ar: '🎙 إيقاف الصوت', fr: '🎙 Arrêter la voix' },
    voiceOffBtn:  { ar: '🎙 تشغيل الصوت', fr: '🎙 Activer la voix' },
    voiceLang:    { ar: 'اللغة الصوتية', fr: 'Langue vocale' },
    cueRec:       { ar: '⏺ تسجيل الإشارة', fr: '⏺ Enregistrer le signal' },
    cuePlay:      { ar: '🔊 تجربة الإشارة', fr: '🔊 Tester le signal' },
    cueDel:       { ar: '🗑 حذف', fr: '🗑 Supprimer' },
    cueUpload:    { ar: '📂 رفع ملف صوتي', fr: '📂 Importer un fichier audio' },
    cueNone:      { ar: 'لا توجد إشارة مسجلة مسبقا', fr: 'Aucun signal enregistré' },
    cam:          { ar: '📷 تشغيل الكاميرا', fr: '📷 Activer la caméra' },
    lineLabel:    { ar: 'خط النهاية', fr: "Ligne d'arrivée" },
    sensLabel:    { ar: 'حساسية الكشف', fr: 'Sensibilité de détection' },
    h_podium:     { ar: 'المنصة · أول ثلاثة', fr: 'Podium · trois premiers' },
    h_arrivals:   { ar: 'أزمنة الوصول', fr: "Temps d'arrivée" },
    clear:        { ar: 'مسح', fr: 'Effacer' },
    arrHint:      { ar: 'اختر زمنا ثم اضغط اسم التلميذ', fr: "Choisissez un temps puis touchez le nom de l'élève" },
    h_athletes:   { ar: 'التلاميذ', fr: 'Élèves' },
    selectAll:    { ar: 'تحديد الكل', fr: 'Tout sélectionner' },
    resetTimes:   { ar: 'مسح الأزمنة', fr: 'Effacer les temps' },
    saveRace:     { ar: '💾 حفظ السباق', fr: '💾 Enregistrer la course' },
    exportBtn:    { ar: '📤 تصدير', fr: '📤 Exporter' },
    athletesHint: { ar: '✔ = يشارك في الجولة · اضغط على سطر التلميذ لتعيين الزمن المحدد', fr: '✔ = participe à la manche · touchez la ligne de l’élève pour lui attribuer le temps choisi' },
    opt_all:      { ar: 'الكل', fr: 'Tous' },
    opt_boys:     { ar: 'الذكور', fr: 'Garçons' },
    opt_girls:    { ar: 'الإناث', fr: 'Filles' },
    opt_repeat:   { ar: 'المعيدون', fr: 'Redoublants' },
    printBtn:     { ar: '🖨 تقرير للطباعة', fr: '🖨 Rapport à imprimer' },
    th_check:     { ar: '✔', fr: '✔' },
    th_name:      { ar: 'اللقب و الاسم', fr: 'Nom et prénom' },
    th_gender:    { ar: 'الجنس', fr: 'Sexe' },
    th_birth:     { ar: 'الميلاد', fr: 'Naissance' },
    th_time:      { ar: 'الزمن (ث)', fr: 'Temps (s)' },
    th_rank:      { ar: 'الترتيب', fr: 'Rang' },
    noHistory:    { ar: 'لم تُحفظ أي سباقات بعد', fr: 'Aucune course enregistrée' },
    supTitle:     { ar: 'تواصل مع الدعم', fr: 'Contacter le support' },
    supFb:        { ar: 'فيسبوك', fr: 'Facebook' },
    supWa:        { ar: 'واتساب', fr: 'WhatsApp' },
    supMail:      { ar: 'البريد الإلكتروني', fr: 'E-mail' },
    privacyLink:  { ar: 'سياسة الخصوصية', fr: 'Confidentialité' },
    termsLink:    { ar: 'شروط الاستخدام', fr: "Conditions d'utilisation" },
    pdfBtn:       { ar: '📄 تقرير PDF', fr: '📄 Rapport PDF' },
    supClose:     { ar: 'إغلاق', fr: 'Fermer' },
    themeDay:     { ar: '☀️ نهاري', fr: '☀️ Jour' },
    themeNight:   { ar: '🌙 ليلي', fr: '🌙 Nuit' },
    langToggle:   { ar: 'Français', fr: 'العربية' },
  };

  const KEY_THEME = 'cs.theme', KEY_LANG = 'cs.uilang';
  const state = { theme: 'light', lang: 'ar' };

  const readPref = (k, allowed, fallback) => {
    try { const v = localStorage.getItem(k); return allowed.includes(v) ? v : fallback; }
    catch (_) { return fallback; }
  };
  const writePref = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* التخزين ممنوع: نكتفي بالجلسة الحالية */ } };

  function t(key) {
    const e = DICT[key];
    return e ? e[state.lang] : key;
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    document.querySelectorAll('.js-theme').forEach(b => {
      b.textContent = state.theme === 'light' ? t('themeNight') : t('themeDay');
      b.setAttribute('aria-label', state.theme === 'light' ? 'تفعيل الوضع الليلي' : 'تفعيل الوضع النهاري');
    });
  }

  function applyLang() {
    const html = document.documentElement;
    html.lang = state.lang;
    html.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (DICT[key]) el.innerHTML = DICT[key][state.lang];
    });
    document.querySelectorAll('.js-lang').forEach(b => { b.textContent = t('langToggle'); });
    applyTheme();
  }

  function setTheme(v) { state.theme = v; writePref(KEY_THEME, v); applyTheme(); }
  function setLang(v) { state.lang = v; writePref(KEY_LANG, v); applyLang(); window.dispatchEvent(new Event('uilangchange')); }

  // الوضع يُطبَّق فورا عند تحميل الملف في الرأس لتفادي وميض الوضع الخاطئ
  state.theme = readPref(KEY_THEME, ['light', 'dark'], 'light');
  document.documentElement.dataset.theme = state.theme;
  state.lang = readPref(KEY_LANG, ['ar', 'fr'], 'ar');

  document.addEventListener('DOMContentLoaded', () => {
    applyLang();
    document.querySelectorAll('.js-theme').forEach(b => b.addEventListener('click', () => setTheme(state.theme === 'light' ? 'dark' : 'light')));
    document.querySelectorAll('.js-lang').forEach(b => b.addEventListener('click', () => setLang(state.lang === 'ar' ? 'fr' : 'ar')));
  });

  window.I18n = { t, setLang, setTheme, get lang() { return state.lang; } };
})();
