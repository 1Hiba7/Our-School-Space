/* مساحتنا المدرسية — طبقة التنقّل المستقر والحفظ المؤكد
   تُحمّل بعد كل السكربتات الأخرى لتعمل مع أغلفة ux-overhaul / final-polish.
   لا تضيف أي إعدادات Firebase أو صلاحيات جديدة، ولا تخزّن بيانات حساسة. */
(function () {
  'use strict';

  var NAV_KEY = 'masahatuna-school-v3-nav';
  var VIEW_IDS = Array.prototype.map.call(document.querySelectorAll('.view'), function (v) { return v.id; });
  var navApplying = false;
  var pendingNavView = null;
  var lastClick = null;
  var lastAppliedHash = '';

  /* ----- مجالات التحديث الجزئي ----- */
  var SCHEDULE = ['schedule', 'home', 'calendar'];
  var NOTICES = ['notifications', 'notices', 'home', 'info'];
  var PROJECTS = ['projects', 'home', 'activities'];
  var ROLES = ['roles', 'users'];
  var USERS = ['users', 'home'];
  var TASKS = ['tasks', 'home'];
  var EXAMS = ['exams', 'calendar'];
  var CONTENT = ['content', 'books', 'family', 'tools'];

  /* كل عملية تغيّر data ثم تستدعيsave(). تُنتظر نتيجة Firestore قبل عرض النجاح. */
  var OPS = {
    saveNotification: { scopes: NOTICES },
    deleteNotification: { scopes: NOTICES },
    completeNotification: { scopes: NOTICES },
    dismissUserNotice: { scopes: NOTICES, success: 'تم إغلاق الإشعار' },
    assignHead: { scopes: ROLES },
    removeHead: { scopes: ROLES, success: 'تم إلغاء الدور' },
    assignTeacher: { scopes: ROLES },
    removeTeacher: { scopes: ROLES, success: 'تم إلغاء دور المعلمة' },
    assignSupervisor: { scopes: ROLES },
    removeSupervisor: { scopes: ROLES, success: 'تم إلغاء الإشراف' },
    setPermission: { scopes: ROLES, success: 'تم حفظ الصلاحية' },
    deleteAccount: { scopes: USERS },
    saveSchedulePeriod: { scopes: SCHEDULE, tab: 'schedule' },
    deleteSchedulePeriod: { scopes: SCHEDULE, tab: 'schedule', success: 'تم حذف فترة الجدول' },
    saveTableMode: { scopes: SCHEDULE, tab: 'schedule' },
    addVacation: { scopes: SCHEDULE, tab: 'schedule' },
    saveVacationEdit: { scopes: SCHEDULE, tab: 'schedule' },
    delVacation: { scopes: SCHEDULE, tab: 'schedule', success: 'تم حذف فترة العطلة' },
    addSwap: { scopes: SCHEDULE, tab: 'schedule' },
    removeSwap: { scopes: SCHEDULE, tab: 'schedule' },
    saveAttendanceDescription: { scopes: SCHEDULE, tab: 'schedule' },
    addHoliday: { scopes: SCHEDULE, tab: 'schedule' },
    delHoliday: { scopes: SCHEDULE, tab: 'schedule', success: 'تم حذف العطلة' },
    saveException: { scopes: SCHEDULE, tab: 'schedule' },
    deleteException: { scopes: SCHEDULE, tab: 'schedule', success: 'تم حذف الدوام الاستثنائي' },
    clearException: { scopes: SCHEDULE, tab: 'schedule', success: 'تمت إزالة فترات الدوام الاستثنائي' },
    addCustomSchedule: { scopes: SCHEDULE, tab: 'schedule' },
    deleteCustomSchedule: { scopes: SCHEDULE, tab: 'schedule', success: 'تم حذف نوع الجدول' },
    saveScheduleDay: { scopes: SCHEDULE, tab: 'schedule' },
    saveRegularDays: { scopes: SCHEDULE, tab: 'schedule' },
    saveEmergencyDays: { scopes: SCHEDULE, tab: 'schedule' },
    saveCustomScheduleDays: { scopes: SCHEDULE, tab: 'schedule' },
    saveProject: { scopes: PROJECTS },
    deleteProject: { scopes: PROJECTS, success: 'تم حذف المشروع' },
    manageParticipants: { scopes: PROJECTS },
    toggleParticipant: { scopes: PROJECTS },
    requestParticipation: { scopes: PROJECTS },
    cancelParticipationRequest: { scopes: PROJECTS },
    approveParticipation: { scopes: PROJECTS },
    rejectParticipation: { scopes: PROJECTS },
    toggleActivity: { scopes: PROJECTS },
    openTask: { scopes: TASKS },
    saveTask: { scopes: TASKS },
    editTask: { scopes: TASKS },
    toggleTask: { scopes: TASKS },
    deleteTask: { scopes: TASKS },
    bulkTasks: { scopes: TASKS },
    importNoticeTasks: { scopes: TASKS },
    saveContent: { scopes: CONTENT },
    deleteContent: { scopes: CONTENT },
    moveContent: { scopes: CONTENT },
    saveExamSeason: { scopes: EXAMS },
    addExam: { scopes: EXAMS },
    saveExam: { scopes: EXAMS },
    deleteExam: { scopes: EXAMS }
  };

  /* عمليات تبديل وضع تحرير لا تحفظ، لكنها كانت تُعيد بناء اللوحة كاملة. */
  var UI_OPS = {
    editSchedulePeriod: { scopes: SCHEDULE, tab: 'schedule' },
    cancelEditSchedulePeriod: { scopes: SCHEDULE, tab: 'schedule' },
    editException: { scopes: SCHEDULE, tab: 'schedule' },
    cancelEditException: { scopes: SCHEDULE, tab: 'schedule' }
  };

  var SYNC_SCOPES = {
    announcements: NOTICES,
    state: NOTICES,
    userNotices: NOTICES,
    projects: PROJECTS,
    events: EXAMS,
    tt: SCHEDULE,
    rt: SCHEDULE,
    att: SCHEDULE,
    profiles: ROLES,
    acl: ROLES,
    tasks: TASKS
  };

  /* ----- أدوات مساعدة ----- */
  function realToast(msg) {
    try { if (typeof window.toast === 'function') window.toast(String(msg)); } catch (e) { console.warn('[nav-save] toast', e); }
  }
  function call(name) {
    try {
      var f = window[name];
      if (typeof f === 'function') return f.apply(window, Array.prototype.slice.call(arguments, 1));
    } catch (e) { console.warn('[nav-save] ' + name, e); }
    return undefined;
  }
  function isCloudAuthed() {
    try { return !!(typeof cloud !== 'undefined' && cloud && typeof auth !== 'undefined' && auth && auth.currentUser); }
    catch (e) { return false; }
  }
  function visibleView() {
    if (document.body && document.body.classList.contains('set-open')) return 'settings';
    var v = document.querySelector('.view:not(.hidden)');
    return v ? v.id : null;
  }
  function currentAdminTab() {
    var b = document.querySelector('.admin-tab.active');
    var m = b && (b.getAttribute('onclick') || '').match(/adminTab\('([^']+)'\)/);
    return m ? m[1] : null;
  }
  function setSyncBusy(on, ok) {
    var el = document.getElementById('syncState');
    if (!el) return;
    if (on) el.textContent = '⏳ جارٍ حفظ التغييرات...';
    else call('setSync', ok ? 'ok' : 'err');
  }
  function findControl(args) {
    for (var i = 0; i < args.length; i++) {
      var a = args[i];
      if (!a) continue;
      var hit = null;
      if (a.target && a.target.closest) hit = a.target.closest('button,input[type="submit"],a.btn');
      else if (a.closest) hit = a.closest('button,input[type="submit"],a.btn');
      if (hit) return hit;
    }
    if (lastClick && lastClick.isConnected) return lastClick;
    var ae = document.activeElement;
    return ae && ae.closest ? ae.closest('button,input[type="submit"],a.btn') : null;
  }
  function makeBusy(btn, on, state) {
    if (!btn || !btn.isConnected) return null;
    if (on) {
      state.html = btn.innerHTML;
      state.disabled = !!btn.disabled;
      btn.disabled = true;
      btn.textContent = '⏳ جارٍ الحفظ…';
      return state;
    }
    btn.disabled = !!state.disabled;
    if (Object.prototype.hasOwnProperty.call(state, 'html')) btn.innerHTML = state.html;
    return null;
  }

  function domPath(el, root) {
    var parts = [], n = el;
    while (n && n !== root && n.nodeType === 1) {
      var p = n.parentElement, idx = 1;
      if (p) {
        var sibs = Array.prototype.filter.call(p.children, function (c) { return c.tagName === n.tagName; });
        idx = sibs.indexOf(n) + 1;
      }
      parts.unshift(n.tagName.toLowerCase() + ':nth-of-type(' + idx + ')');
      n = p;
    }
    return parts.join('>');
  }
  function captureForm(host) {
    var fields = [];
    Array.prototype.forEach.call(host.querySelectorAll('input,select,textarea'), function (el) {
      if (el.type === 'file') return;
      fields.push({ path: domPath(el, host), tag: el.tagName, value: el.value, checked: el.checked });
    });
    return { fields: fields, scroll: host.scrollTop };
  }
  function restoreForm(host, snap) {
    if (!snap) return;
    snap.fields.forEach(function (f) {
      var el = null;
      try { el = host.querySelector(f.path); } catch (e) { return; }
      if (!el || el.tagName !== f.tag) return;
      try { if (f.tag === 'SELECT' && el.type === 'select-multiple') return; } catch (e) { }
      if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!f.checked;
      else el.value = f.value;
    });
    host.scrollTop = snap.scroll || 0;
  }
  function refreshAdmin(tab, preserve) {
    var panel = document.getElementById('adminPanel'), host = document.getElementById('adminContent');
    if (!panel || panel.classList.contains('hidden') || !host) return;
    var target = tab || currentAdminTab() || 'overview';
    var snap = preserve ? captureForm(host) : null;
    call('adminTab', target);
    if (snap) restoreForm(host, snap);
  }
  function refreshScopes(scopes, tab, preserve) {
    scopes = scopes || [];
    var view = visibleView();
    if (scopes.indexOf('home') >= 0 || view === 'home') call('renderHome');
    switch (view) {
      case 'schedule': call('renderSchedule'); break;
      case 'calendar': call('renderCalendar'); call('renderExams'); break;
      case 'tasks': call('renderTasks'); break;
      case 'activities': call('renderActivities'); break;
      case 'info': call('renderInfo'); break;
      case 'books': case 'family': case 'tools': call('renderExtras'); break;
      default: break;
    }
    if (scopes.indexOf('calendar') >= 0 && view !== 'calendar') { call('renderCalendar'); call('renderExams'); }
    if (scopes.indexOf('content') >= 0 && (view === 'books' || view === 'family' || view === 'tools')) call('renderExtras');
    if (view === 'admin') refreshAdmin(tab, preserve !== false);
    if (scopes.indexOf('roles') >= 0 || scopes.indexOf('users') >= 0) call('updateAdminNav');
    call('updateBadge');
    call('markClamped');
    setTimeout(function () { call('updAllFades'); }, 30);
  }

  function suppress(keys) {
    var saved = {};
    window.__suppressHits = window.__suppressHits || {};
    keys.forEach(function (k) {
      saved[k] = window[k];
      window[k] = function () { window.__suppressHits[k] = (window.__suppressHits[k] || 0) + 1; return undefined; };
    });
    return saved;
  }
  function unsuppress(saved) {
    Object.keys(saved).forEach(function (k) { window[k] = saved[k]; });
  }

  /* ----- الحفظ: تحديث جزئي بعد تأكيد Firestore ----- */
  async function runOperation(original, thisArg, args, meta, name) {
    var st = { calledSave: false, results: [], toasts: [], tabs: [], closeWanted: false };
    window.__navSaveLast = st;
    var baseSave = window.save;
    var saved = suppress(['render', 'go', 'renderAdmin', 'adminTab', 'closeModal', 'toast']);
    window.save = function () {
      st.calledSave = true;
      var r;
      try { r = baseSave.apply(this, arguments); } catch (e) { st.results.push(Promise.resolve({ ok: false, error: e })); throw e; }
      if (r && typeof r.then === 'function') st.results.push(r.then(function (v) { return { ok: v !== false }; }, function (e) { return { ok: false, error: e }; }));
      return r;
    };
    window.adminTab = function (tab) { st.tabs.push(tab); return undefined; };

    var btn = findControl(args), bs = {};
    makeBusy(btn, true, bs);
    setSyncBusy(true, false);

    var syncErr = null;
    try { original.apply(thisArg, args); }
    catch (e) { syncErr = e; console.warn('[nav-save] ' + name, e); }

    if (!st.calledSave || syncErr) {
      unsuppress(saved);
      window.save = baseSave;
      makeBusy(btn, false, bs);
      setSyncBusy(false, false);
      st.toasts.forEach(realToast);
      if (syncErr) realToast('تعذر إكمال العملية. حاولي مرة أخرى.');
      return undefined;
    }

    var settled = await Promise.all(st.results);
    var ok = !syncErr && (!isCloudAuthed() || settled.every(function (x) { return x.ok; }));
    unsuppress(saved);
    window.save = baseSave;
    makeBusy(btn, false, bs);
    setSyncBusy(false, ok);

    st.toasts.forEach(realToast);
    var alreadySuccess = st.toasts.some(function (t) { return /^تم|^تمت/.test(t); });
    if (!ok) {
      if (!st.toasts.some(function (t) { return /صلاحية|تعذر/.test(t); })) realToast('تعذر تأكيد الحفظ على الخادم. البيانات محفوظة محليًا.');
    } else {
      if (st.closeWanted) call('closeModal');
      refreshScopes(meta.scopes, st.tabs[st.tabs.length - 1] || meta.tab || null, true);
      if (meta.success && !alreadySuccess) realToast(meta.success);
    }
    return undefined;
  }
  function wrapOperation(name, meta) {
    var original = window[name];
    if (typeof original !== 'function') return;
    window[name] = function () { return runOperation(original, this, arguments, meta || {}, name); };
    window[name].__navSaveWrapped = true;
  }
  function wrapUI(name, meta) {
    var original = window[name];
    if (typeof original !== 'function') return;
    window[name] = function () {
      var st = { tabs: [] };
      var saved = suppress(['render', 'go', 'renderAdmin', 'adminTab']);
      window.adminTab = function (tab) { st.tabs.push(tab); return undefined; };
      try { original.apply(this, arguments); }
      finally {
        unsuppress(saved);
        refreshScopes(meta.scopes, st.tabs[st.tabs.length - 1] || meta.tab || null, true);
      }
    };
    window[name].__navSaveWrapped = true;
  }

  /* ----- مزامنة Firestore: تحديث جزئي بدل render() الكامل ----- */
  function remoteSig() {
    var out = {};
    try {
      var R = (typeof SYNC !== 'undefined' && SYNC.remote) || {};
      Object.keys(R).forEach(function (k) {
        try { out[k] = JSON.stringify(R[k]); } catch (e) { out[k] = '?'; }
      });
    } catch (e) { }
    return out;
  }
  var lastRemote = remoteSig();
  var origApplyAll = window.applyAll;
  if (typeof origApplyAll === 'function') {
    window.applyAll = function (q) {
      var before = lastRemote;
      var saved = suppress(['render', 'renderAdmin', 'go', 'adminTab']);
      var r;
      try { r = origApplyAll.apply(this, arguments); }
      finally { unsuppress(saved); }
      var after = remoteSig();
      lastRemote = after;
      if (!q) {
        var scopes = [], changed = false;
        Object.keys(after).forEach(function (k) {
          if (before[k] !== after[k]) {
            changed = true;
            (SYNC_SCOPES[k] || []).forEach(function (s) { if (scopes.indexOf(s) < 0) scopes.push(s); });
          }
        });
        if (changed) refreshScopes(scopes, null, true);
      }
      return r;
    };
    window.applyAll.__navSaveWrapped = true;
  }
  var origAdopt = window.adoptShared;
  if (typeof origAdopt === 'function') {
    window.adoptShared = function (s) {
      var saved = suppress(['render', 'renderAdmin', 'go', 'adminTab']);
      var r;
      try { r = origAdopt.apply(this, arguments); }
      finally { unsuppress(saved); }
      refreshScopes(['home', 'schedule', 'calendar', 'tasks', 'activities', 'info', 'content', 'roles', 'notices'], currentAdminTab(), true);
      return r;
    };
    window.adoptShared.__navSaveWrapped = true;
  }

  /* ----- حالة التنقّل ----- */
  function parseHash() {
    var h = String(location.hash || '').replace(/^#/, '');
    if (!h) return null;
    var q, out = {};
    try { q = new URLSearchParams(h); } catch (e) { return null; }
    var map = { v: 'view', t: 'adminTab', m: 'mode', d: 'date', mo: 'month', s: 'sel', tool: 'tool' };
    Object.keys(map).forEach(function (k) { var v = q.get(k); if (v) out[map[k]] = v; });
    return Object.keys(out).length ? out : null;
  }
  function loadState() {
    var fromHash = parseHash();
    if (fromHash) return fromHash;
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(NAV_KEY) || 'null'); } catch (e) { }
    if (saved && typeof saved === 'object') return saved;
    var out = {};
    try {
      var v = localStorage.getItem(typeof VK !== 'undefined' ? VK : 'masahatuna-school-v3-view');
      var t = localStorage.getItem(typeof KEY !== 'undefined' ? KEY + '-admtab' : 'masahatuna-school-v3-admtab');
      var tool = localStorage.getItem(typeof KEY !== 'undefined' ? KEY + '-tooltab' : 'masahatuna-school-v3-tooltab');
      if (v) out.view = v;
      if (t) out.adminTab = t;
      if (tool) out.tool = tool;
    } catch (e) { }
    return out;
  }
  var state = loadState();
  function persist(push) {
    try { localStorage.setItem(NAV_KEY, JSON.stringify(state)); } catch (e) { }
    var q = new URLSearchParams();
    if (state.view) q.set('v', state.view);
    if (state.adminTab) q.set('t', state.adminTab);
    if (state.mode) q.set('m', state.mode);
    if (state.date) q.set('d', state.date);
    if (state.month) q.set('mo', state.month);
    if (state.sel) q.set('s', state.sel);
    if (state.tool) q.set('tool', state.tool);
    var url = location.pathname + location.search + '#' + q.toString();
    try {
      if (push && !navApplying) history.pushState({ masahatunaNav: true }, '', url);
      else history.replaceState(history.state, '', url);
    } catch (e) { }
  }
  function validView(v) { return VIEW_IDS.indexOf(v) >= 0; }

  var origGo = window.go;
  if (typeof origGo === 'function') {
    window.go = function (id) {
      pendingNavView = null;
      var r = origGo.apply(this, arguments);
      if (!navApplying && id) {
        var actual = id;
        try { if (id === 'admin' && document.getElementById('admin') && document.getElementById('admin').classList.contains('hidden')) actual = 'home'; } catch (e) { }
        state.view = validView(actual) ? actual : 'home';
        persist(true);
      }
      return r;
    };
    window.go.__navSaveWrapped = true;
  }
  var origAdminTab = window.adminTab;
  if (typeof origAdminTab === 'function') {
    window.adminTab = function (tab) {
      var r = origAdminTab.apply(this, arguments);
      if (!navApplying && tab) { state.adminTab = tab; persist(false); }
      return r;
    };
    window.adminTab.__navSaveWrapped = true;
  }
  function wrapStateFn(name, apply) {
    var original = window[name];
    if (typeof original !== 'function') return;
    window[name] = function () {
      var r = original.apply(this, arguments);
      if (!navApplying) { apply(arguments); persist(false); }
      return r;
    };
    window[name].__navSaveWrapped = true;
  }
  wrapStateFn('setScheduleMode', function (a) { try { state.mode = typeof scheduleMode !== 'undefined' ? scheduleMode : a[0]; } catch (e) { state.mode = a[0]; } });
  wrapStateFn('setScheduleDate', function (a) { state.date = a[0] || null; });
  wrapStateFn('changeScheduleMonth', function () {
    try { var d = typeof scheduleMonth !== 'undefined' ? scheduleMonth : new Date(); state.month = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); } catch (e) { }
  });
  wrapStateFn('showDate', function (a) { state.sel = a[0] || null; });
  wrapStateFn('toolTab', function (a) { state.tool = a[0] || null; });

  /* masahatuna-refresh.js يكتب متغيرات الجدول مباشرة داخل IIFE؛ نقرأها دوريًا دون تعديل سلوكه. */
  setInterval(function () {
    if (navApplying) return;
    var changed = false;
    try {
      var m = typeof scheduleMode !== 'undefined' ? scheduleMode : null;
      if (m && m !== state.mode) { state.mode = m; changed = true; }
      var d = typeof scheduleSelectedDate !== 'undefined' && scheduleSelectedDate && typeof dateIso === 'function' ? dateIso(scheduleSelectedDate) : null;
      if (d && d !== state.date) { state.date = d; changed = true; }
      var mo = null;
      if (typeof scheduleMonth !== 'undefined' && scheduleMonth) mo = scheduleMonth.getFullYear() + '-' + String(scheduleMonth.getMonth() + 1).padStart(2, '0');
      if (mo && mo !== state.month) { state.month = mo; changed = true; }
    } catch (e) { }
    if (changed) persist(false);
  }, 1000);

  function applyStateNow() {
    var view = state.view;
    if (!validView(view)) view = 'home';
    try { if (view === 'admin' && typeof isStaff === 'function' && !isStaff()) view = 'home'; } catch (e) { }
    call('go', view);
    if (view === 'admin' && state.adminTab) call('adminTab', state.adminTab);
    if (state.mode) call('setScheduleMode', state.mode);
    if (state.date) call('setScheduleDate', state.date);
    if (state.month) {
      try {
        var p = String(state.month).split('-');
        scheduleMonth = new Date(Number(p[0]), Number(p[1]) - 1, 1);
        call('renderSchedule');
      } catch (e) { }
    }
    if (state.sel) call('showDate', state.sel);
    if (state.tool) call('toolTab', state.tool);
    try { restoreDone = true; } catch (e) { }
    persist(false);
  }
  function scheduleRestore() {
    var n = 0;
    var tm = setInterval(function () {
      n++;
      var readyAuth = true, readyUser = false;
      try { readyAuth = typeof authResolved === 'undefined' || !!authResolved; } catch (e) { }
      try { readyUser = !!(typeof user === 'function' && user()) || !!(typeof data !== 'undefined' && data.guest); } catch (e) { }
      if (readyAuth && readyUser) {
        clearInterval(tm);
        navApplying = true;
        try { applyStateNow(); } finally { navApplying = false; }
      } else if (n > 50) {
        clearInterval(tm);
        navApplying = true;
        try { state.view = 'home'; applyStateNow(); } finally { navApplying = false; }
      }
    }, 250);
  }

  function applyFromUrl() {
    var s = parseHash();
    if (!s) return;
    var sig = JSON.stringify(s);
    if (sig === lastAppliedHash) return;
    lastAppliedHash = sig;
    Object.keys(s).forEach(function (k) { state[k] = s[k]; });
    navApplying = true;
    try { applyStateNow(); } finally { navApplying = false; }
  }
  lastAppliedHash = JSON.stringify(parseHash() || {});
  window.addEventListener('popstate', applyFromUrl);
  window.addEventListener('hashchange', applyFromUrl);

  /* نقرات التنقّل تُسجّل قبل معالجات العناصر، فتعمل حتى عندما يعترض غلاف go() قسم settings. */
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    var el = t && t.closest ? t.closest('[data-nav],[data-mobile-nav],[data-more-nav],button,a') : null;
    if (!el) { lastClick = null; return; }
    lastClick = el.closest('button,input[type="submit"],a.btn') || null;
    if (navApplying) return;
    var id = null, m;
    if (el.dataset && el.dataset.mobileNav) id = el.dataset.mobileNav;
    else if (el.dataset && el.dataset.moreNav) id = el.dataset.moreNav;
    else {
      var oc = el.getAttribute && el.getAttribute('onclick') || '';
      m = oc.match(/go\('([^']+)'\)/);
      if (m) id = m[1];
    }
    if (id && validView(id) && !pendingNavView) {
      pendingNavView = id;
      var finish = function () {
        if (!pendingNavView) return;
        state.view = pendingNavView;
        pendingNavView = null;
        persist(true);
      };
      if (typeof queueMicrotask === 'function') queueMicrotask(finish); else setTimeout(finish, 0);
    }
  }, true);

  /* ----- تثبيت العمليات ----- */
  Object.keys(OPS).forEach(function (name) { wrapOperation(name, OPS[name]); });
  Object.keys(UI_OPS).forEach(function (name) { wrapUI(name, UI_OPS[name]); });

  /* تطبيق حالة التنقّل بعد اكتمال المصادقة أو الدخول في الوضع المحلي */
  scheduleRestore();
  persist(false);
})();
