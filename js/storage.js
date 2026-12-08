/* =========================================================
   storage.js — 돌봄 기록 (가족 폰들이 같이 보는 공유 기록)
   ---------------------------------------------------------
   ■ 핵심 아이디어: "각자 자기 공책에만 쓰고, 읽을 땐 공책을 전부 합쳐 본다"
     p5.party 서버에 공책(공유 데이터)이 사람 수만큼 있어요.
       care_seoyoung : 큰누나 폰만 씀
       care_seoin    : 작은누나 폰만 씀
       care_mom / care_dad : 엄마 / 아빠 폰만 씀
     여러 폰이 같은 공책에 '동시에' 쓰면 서버가 한쪽을 버려요 (실제로 테스트해 보니 생김).
     그래서 공책을 나눠서, 한 공책엔 한 폰만 쓰게 했어요 → 부딪힐 일이 없어요.

   ■ 공책 안의 칸 (전부 '이름표 붙은 칸' = 객체)
     tasks       : { 할일id: 할일 }            할 일 목록 (삭제 = removed: true)
     log         : { 기록id: 완료기록 | null }  누가 언제 했는지 (취소 = null)
     assignments : { 할일id: 담당 | null }      결투로 정해진 담당자
     applied     : { "r"+결투번호: true }       이미 반영한 결투
     notes       : { memo: 메모 | null,         LCD 한 줄 메모 (가장 최근 것 하나만 보여요)
                     nag: 재촉 | null }          지니 재촉 말풍선 (가장 최근 것 하나 — 다른 가족 폰에 떠요)
     각 칸에는 { v: 값, ts: 쓴 시각 } 이 들어가요.

   ■ 합치는 규칙
     같은 칸이 두 공책에 다 있으면 → ts(시각)가 더 늦은 쪽이 이겨요.
     예) 큰누나가 아침밥 체크(큰누나 공책) → 엄마가 그걸 취소(엄마 공책에 null, 더 늦은 시각)
         → 합치면 '취소됨'.

   ■ 이 폰의 localStorage에도 두 공책 복사본을 저장해요
     - 서버 연결 전/실패해도 앱이 열리고 체크할 수 있어요 (연결되면 그때 보내져요)
     - 이 폰 공책만이 아니라 다른 사람 공책 복사본도 같이 저장해요
     - 데모 서버가 재시작돼서 방이 비어도 복사본으로 다시 채워요
   ========================================================= */

const Store = (() => {
  const KEY = "seojin_care_v3";
  const OLD_KEY = "seojin_care_v1";      // 예전(공유 전) 저장 데이터 → 자동으로 옮겨요
  const ROLES = Object.keys(CONFIG.PLAYERS);   // 사람 순서 = config.js PLAYERS 순서
  const SECTIONS = ["tasks", "log", "assignments", "applied", "notes"];
  const DAY = 24 * 60 * 60 * 1000;

  // ---- 작은 도우미 ----
  const plain = (o) => JSON.parse(JSON.stringify(o ?? null)); // 공유 객체 → 일반 객체 (undefined 정리)
  // 고유 이름: 글자로 시작 (서버 경로에서 숫자로 시작하는 이름은 헷갈릴 수 있어요)
  const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const emptyBook = () => ({ tasks: {}, log: {}, assignments: {}, applied: {}, notes: {} });
  const isEntry = (e) => !!e && typeof e === "object" && typeof e.ts === "number";

  // ---- 날짜 도우미 ----
  function dateKey(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  function daysBetween(a, b) {
    // 시각은 무시하고 날짜 차이만 (자정 기준)
    const da = new Date(a); da.setHours(0, 0, 0, 0);
    const db = new Date(b); db.setHours(0, 0, 0, 0);
    return Math.round((db - da) / DAY);
  }
  function timeText(ms) {
    const d = new Date(ms);
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  // "2026-11-30" → 그날 0시 Date
  function keyToDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  // "2026-11-30" + 3 → "2026-12-03"
  function addDays(key, n) {
    const d = keyToDate(key);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }
  // 두 날짜(글자) 사이 며칠
  const gap = (a, b) => daysBetween(keyToDate(a), keyToDate(b));

  // ---- 내 역할 (= 내가 쓸 공책) ----
  function myRole() {
    const r = (typeof Net !== "undefined" && Net.myRole()) || localStorage.getItem("seojin_role");
    return ROLES.includes(r) ? r : "seoyoung";
  }

  // ======================================================
  //  불러오기 (이 폰의 복사본)
  // ======================================================
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved && saved.v === 3 && saved.books) {
        for (const r of ROLES) {
          saved.books[r] = { ...emptyBook(), ...(saved.books[r] || {}) };
        }
        return saved;
      }
    } catch (e) { /* 깨졌으면 새로 */ }

    const d = { v: 3, books: {} };
    for (const r of ROLES) d.books[r] = emptyBook();
    // 예전 데이터(공유 전)가 있으면 이 폰 주인의 공책으로 옮겨요
    try {
      const old = JSON.parse(localStorage.getItem(OLD_KEY));
      if (old && Array.isArray(old.tasks)) {
        const b = d.books[myRole()];
        old.tasks.forEach((t, i) => {
          if (t.custom) b.tasks[t.id] = { v: plain({ ...t, order: i, removed: false }), ts: 1 };
        });
        (old.log || []).forEach((r) => { b.log[newId("e")] = { v: plain(r), ts: r.at || 1 }; });
        for (const [k, a] of Object.entries(old.assignments || {})) b.assignments[k] = { v: plain(a), ts: 1 };
        (old.appliedRounds || []).forEach((r) => { b.applied["r" + r] = { v: true, ts: 1 }; });
      }
    } catch (e) { /* 무시 */ }
    return d;
  }

  let local = load();      // { v, books: { seoyoung: 공책, seoin: 공책, mom: …, dad: … } }
  let records = null;      // 방에 연결되면 { seoyoung: 공유객체, … }
  let data = null;         // 두 공책을 합친 결과 (화면은 이것만 봐요)
  let taskList = [];       // 순서대로, 삭제된 것 빼고
  let logList = [];        // 시간 순서대로, 취소된 것 빼고
  const listeners = new Set();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(local)); } catch (e) { /* 저장 공간 부족 등 */ }
  }

  // 두 공책 합치기 → data, taskList, logList
  function rebuild() {
    // 기본 할 일(config.js)부터 깔고 (ts 0 = 누가 뭘 쓰면 그게 이김)
    const merged = emptyBook();
    const stamp = emptyBook();
    CONFIG.DEFAULT_TASKS.forEach((t, i) => {
      merged.tasks[t.id] = plain({ ...t, order: i, removed: false });
      stamp.tasks[t.id] = 0;
    });
    for (const r of ROLES) {
      const book = local.books[r];
      for (const s of SECTIONS) {
        for (const [k, e] of Object.entries(book[s] || {})) {
          if (!isEntry(e)) continue;
          if (!(k in stamp[s]) || e.ts > stamp[s][k]) {
            merged[s][k] = e.v;
            stamp[s][k] = e.ts;
          }
        }
      }
    }
    data = merged;
    data.stamp = stamp;
    // 예전 종류 이름 정리: 주기 / 필요할 때 → 며칠전(since)
    taskList = Object.values(data.tasks)
      .filter((t) => t && !t.removed)
      .map((t) => (t.type === "periodic" || t.type === "asneeded" ? { ...t, type: "since" } : t))
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    logList = Object.entries(data.log)
      .filter(([, r]) => r)
      .map(([id, r]) => ({ ...r, id }))
      .sort((a, b) => a.at - b.at);
  }
  rebuild();
  save();

  // ======================================================
  //  서버(p5.party)와 주고받기
  // ======================================================

  // ======================================================
  //  Firebase Realtime Database (config.js에 FIREBASE가 있으면 기록은 여기로)
  //  - 서버에 계속 저장돼요 (p5.party 데모 서버처럼 재시작으로 사라지지 않아요)
  //  - 연결이 끊긴 동안 쓴 건 Firebase가 모아 뒀다가 다시 연결되면 알아서 보내요
  //  - 공책 구조는 똑같아요: rooms/방코드/books/역할/칸/키 = { v, ts }
  // ======================================================
  const cloud = { on: false, ref: null, remote: null, connected: false };
  const clean = (o) => JSON.parse(JSON.stringify(o)); // Firebase는 undefined를 못 받아요
  const sectionEmpty = (book) => !book || SECTIONS.every((s) => !book[s] || Object.keys(book[s]).length === 0);

  function startCloud(room) {
    if (cloud.on) return true;
    if (!CONFIG.FIREBASE || !CONFIG.FIREBASE.databaseURL || typeof firebase === "undefined") return false;
    cloud.on = true;
    if (!firebase.apps.length) firebase.initializeApp(CONFIG.FIREBASE);
    const db = firebase.database();
    cloud.ref = db.ref(`rooms/${room}/books`);
    // 연결될 때마다 서버에 없는 내 기록을 다시 보내요 (끊겨 있던 동안 쓴 것 포함)
    db.ref(".info/connected").on("value", (snap) => { cloud.connected = !!snap.val(); if (cloud.connected) cloudPush(); });
    // 서버 기록이 바뀔 때마다 (다른 폰이 체크/취소) → 합쳐서 화면 갱신
    cloud.ref.on("value", (snap) => { cloud.remote = snap.val() || {}; cloudPull(); });
    return true;
  }

  // 서버 → 내 복사본 (더 새로운 칸만), 그다음 내 것 중 서버에 없는 것 올리기
  function cloudPull() {
    const before = new Set(logList.map((r) => r.id));
    let changed = false;
    for (const r of ROLES) {
      const rb = cloud.remote[r];
      if (!rb) continue;
      const book = local.books[r];
      for (const s of SECTIONS) {
        for (const [k, e] of Object.entries(rb[s] || {})) {
          if (!isEntry(e)) continue;
          if (!isEntry(book[s][k]) || e.ts > book[s][k].ts) { book[s][k] = plain(e); changed = true; }
        }
      }
    }
    cloudPush();
    if (!changed) return;
    rebuild();
    save();
    const added = logList.filter((r) => !before.has(r.id));
    listeners.forEach((fn) => fn(added));
  }

  // 내 공책: 서버에 없거나 더 오래된 칸만 올려요
  // 다른 사람 공책: 서버에서 텅 비어 있을 때만 내 복사본으로 채워 줘요 (처음 옮길 때 / 혹시 지워졌을 때)
  function cloudPush() {
    if (!cloud.on || !cloud.remote) return; // 서버 기록을 한 번은 받은 뒤에
    const role = myRole();
    const up = {};
    const mine = local.books[role], rmine = cloud.remote[role] || {};
    for (const s of SECTIONS) {
      for (const [k, e] of Object.entries(mine[s] || {})) {
        const cur = rmine[s] && rmine[s][k];
        if (!isEntry(cur) || cur.ts < e.ts) up[`${role}/${s}/${k}`] = clean(e);
      }
    }
    for (const r of ROLES) {
      if (r === role || !sectionEmpty(cloud.remote[r]) || sectionEmpty(local.books[r])) continue;
      up[r] = clean(local.books[r]);
    }
    if (Object.keys(up).length) cloud.ref.update(up);
  }

  // network.js가 연결 직후 불러요 (p5.party로 기록을 주고받을 때만)
  function attach(recs) {
    if (cloud.on) return;
    records = recs;
    sync(false);
    setInterval(() => sync(false), 3000); // 역할을 바꿨거나 보내다 끊긴 게 있으면 다시 보내기
  }

  // 1) 서버 공책 → 내 복사본 (더 새로운 칸만)
  // 2) 내 공책 복사본 → 서버 (서버보다 새로운 칸만) — 내 공책에만 써요!
  function sync(fromServer) {
    if (!records) return;
    const before = new Set(logList.map((r) => r.id));
    let changed = false;

    for (const r of ROLES) {
      const rec = records[r];
      if (!rec) continue;
      const book = local.books[r];
      for (const s of SECTIONS) {
        for (const [k, e] of Object.entries(rec[s] || {})) {
          if (!isEntry(e)) continue;
          if (!isEntry(book[s][k]) || e.ts > book[s][k].ts) { book[s][k] = plain(e); changed = true; }
        }
      }
    }

    // 내 공책 올리기
    const role = myRole();
    const rec = records[role];
    if (rec) {
      const book = local.books[role];
      const serverEmpty = SECTIONS.every((s) => !rec[s] || Object.keys(rec[s]).length === 0);
      if (serverEmpty) {
        // 방이 비어 있음 (처음이거나 서버 재시작) → 한 번에 통째로
        p5party.setShared(rec, plain(book));
      } else {
        for (const s of SECTIONS) {
          if (!rec[s] || typeof rec[s] !== "object") rec[s] = {};
          for (const [k, e] of Object.entries(book[s])) {
            const cur = rec[s][k];
            if (!isEntry(cur) || cur.ts < e.ts) rec[s][k] = plain(e);
          }
        }
      }
    }

    // 다른 사람 공책: 서버에서 텅 비어 있으면(데모 서버 재시작) 내 복사본으로 다시 채워 줘요
    // → 그 사람 폰이 아직 안 들어와도, 새로 들어온 폰이 지난 기록을 다 볼 수 있어요
    //   (비어 있을 때만 써요. 주인 폰이 쓰고 있는 공책은 건드리지 않아요)
    for (const r of ROLES) {
      if (r === role || !records[r]) continue;
      const other = records[r];
      const empty = SECTIONS.every((s) => !other[s] || Object.keys(other[s]).length === 0);
      const mineHas = SECTIONS.some((s) => Object.keys(local.books[r][s] || {}).length > 0);
      if (empty && mineHas) p5party.setShared(other, plain(local.books[r]));
    }

    if (!changed) return;
    rebuild();
    save();
    // 새로 생긴 완료 기록 = 다른 폰에서 체크한 것 → 화면에 알려주기
    const added = fromServer ? logList.filter((r) => !before.has(r.id)) : [];
    listeners.forEach((fn) => fn(added));
  }

  // 서버 공책이 한 번에 여러 칸 바뀌어도 한 번만 처리하도록 살짝 모아서
  let pullTimer = null;
  function pull() {
    if (pullTimer) return;
    pullTimer = setTimeout(() => { pullTimer = null; sync(true); }, 30);
  }

  // 모든 변경은 여기를 지나가요: 내 공책에 쓰기 → 내 화면 바로 반영 → 서버로
  function write(section, key, value) {
    const role = myRole();
    // 지금 보이는 값보다 꼭 늦은 시각으로 (폰 시계가 조금 달라도 '취소'가 확실히 이기게)
    const ts = Math.max(Date.now(), (data.stamp[section][key] || 0) + 1);
    const e = { v: plain(value), ts };
    local.books[role][section][key] = e;
    rebuild();
    save();
    if (cloud.on) {
      // 끊겨 있어도 Firebase가 모아 뒀다가 연결되면 보내요 (앱을 닫으면 다음에 열 때 cloudPush가 보내요)
      cloud.ref.child(`${role}/${section}/${key}`).set(clean(e));
      return;
    }
    const rec = records && records[role];
    if (rec) {
      if (!rec[section] || typeof rec[section] !== "object") rec[section] = {};
      rec[section][key] = plain(e);
    }
  }

  // ======================================================
  //  조회
  // ======================================================
  function tasks() { return taskList; }
  function task(id) { return taskList.find((t) => t.id === id) || (data.tasks[id] ? { ...data.tasks[id] } : null); }
  const byType = (type) => taskList.filter((t) => t.type === type);

  // 이 일의 마지막 완료 기록 (오늘까지)
  function lastDone(taskId) {
    for (let i = logList.length - 1; i >= 0; i--) {
      if (logList[i].taskId === taskId) return logList[i];
    }
    return null;
  }

  // 그날(key) 이 일을 한 기록 (없으면 null)
  function recordOn(taskId, key) {
    for (let i = logList.length - 1; i >= 0; i--) {
      const r = logList[i];
      if (r.taskId === taskId && r.dateKey === key) return r;
    }
    return null;
  }

  // 그날(key) 이 일을 한 기록 전부 (시간 순) — 하루에 여러 번 하는 일용
  function recordsOn(taskId, key) {
    return logList.filter((r) => r.taskId === taskId && r.dateKey === key);
  }

  // 마지막으로 한 지 얼마나 됐는지 → { unit: "min" | "hour" | "day", n } (기록 없으면 null)
  //   1시간 안 = 분, 24시간 안 = 시간, 그 이상 = 날짜 차이(일)
  //   '나중에 체크'한 기록은 정확한 시각을 모르니 날짜로만
  function since(taskId, now = Date.now()) {
    const todayKey = dateKey(new Date(now));
    let last = null;
    for (const r of logList) {
      if (r.taskId !== taskId || r.dateKey > todayKey) continue;
      if (!last || r.dateKey > last.dateKey || (r.dateKey === last.dateKey && r.at > last.at)) last = r;
    }
    if (!last) return null;
    const ms = Math.max(0, now - last.at);
    if (!last.later && ms < 60 * 60 * 1000) return { unit: "min", n: Math.floor(ms / 60000), last };
    if (!last.later && ms < DAY) return { unit: "hour", n: Math.floor(ms / 3600000), last };
    return { unit: "day", n: Math.max(1, gap(last.dateKey, todayKey)), last };
  }

  // 마지막으로 한 지 며칠 됐는지 (기록 없으면 null)
  function daysSince(taskId, todayKey = dateKey()) {
    let last = null;
    for (const r of logList) if (r.taskId === taskId && r.dateKey <= todayKey && (!last || r.dateKey > last)) last = r.dateKey;
    return last ? gap(last, todayKey) : null;
  }

  // ---- 메인 화면용 ----
  // 매일 목록: 매일 할 일 + 오늘이거나 지난 '한 번만' 일(아직 안 한 것)
  // 반환: [{ task, record, late }]  record = 오늘 한 기록, late = 한 번만 일이 며칠 밀렸는지
  function dailyItems(todayKey = dateKey()) {
    const items = byType("daily").map((t) => {
      const records = recordsOn(t.id, todayKey);
      return { task: t, records, record: records[records.length - 1] || null };
    });
    for (const t of byType("once")) {
      const done = lastDone(t.id);
      if (done && done.dateKey !== todayKey) continue;          // 이미 다른 날 끝냄
      if (!t.onKey || t.onKey > todayKey) continue;              // 아직 안 온 날
      items.push({ task: t, record: done, late: done ? 0 : gap(t.onKey, todayKey) });
    }
    return items;
  }
  function sinceTasks() { return byType("since"); }
  // 다가오는 '한 번만' 일 (가장 가까운 것부터)
  function upcomingOnce(todayKey = dateKey()) {
    return byType("once")
      .filter((t) => t.onKey && t.onKey > todayKey && !lastDone(t.id))
      .sort((a, b) => (a.onKey < b.onKey ? -1 : 1))
      .map((t) => ({ task: t, days: gap(todayKey, t.onKey) }));
  }

  // 결투로 정해진 담당자 (아직 유효한 것만)
  // - 매일 할 일: 정해진 그 날에만
  // - 며칠전 / 한 번만: 누가 할 때까지
  function assignment(taskId, todayKey = dateKey()) {
    const a = data.assignments[taskId];
    if (!a) return null;
    const t = task(taskId);
    if (!t) return null;
    if (t.type === "daily") return a.dateKey === todayKey ? a : null;
    return a;
  }

  // 최근 7일(오늘 포함) 사람별 횟수
  function weekCounts(todayKey = dateKey()) {
    return countsBetween(addDays(todayKey, -6), todayKey).byPerson;
  }

  // ---- 기록 화면용 ----
  // 그날 기록 전부 (시간 순)
  function logsOn(key) { return logList.filter((r) => r.dateKey === key); }
  // 한 가지 일의 기록 (최근 것부터) + 앞 기록과 며칠 차이인지
  function logsOfTask(taskId) {
    const list = logList.filter((r) => r.taskId === taskId)
      .sort((a, b) => (a.dateKey === b.dateKey ? a.at - b.at : a.dateKey < b.dateKey ? -1 : 1));
    return list.map((r, i) => ({ ...r, gapDays: i ? gap(list[i - 1].dateKey, r.dateKey) : null })).reverse();
  }
  // 보통 며칠마다 했는지 (기록 2개 이상일 때, 반올림)
  function averageGap(taskId) {
    const keys = [...new Set(logList.filter((r) => r.taskId === taskId).map((r) => r.dateKey))].sort();
    if (keys.length < 2) return null;
    return Math.round(gap(keys[0], keys[keys.length - 1]) / (keys.length - 1));
  }
  // 그날 매일 할 일을 얼마나 끝냈는지 (0~1). 그날 기록이 하나도 없으면 null
  function dayProgress(key) {
    const day = logsOn(key);
    if (!day.length) return null;
    const daily = byType("daily");
    if (!daily.length) return 0;
    return daily.filter((t) => day.some((r) => r.taskId === t.id)).length / daily.length;
  }
  // 기간(fromKey~toKey, 둘 다 포함) 동안 누가 몇 번 했는지
  // → { byPerson: { 역할: n }, byTask: { 할일id: { 역할: n } } }
  function countsBetween(fromKey, toKey) {
    const byPerson = {}, byTask = {};
    ROLES.forEach((r) => { byPerson[r] = 0; });
    for (const r of logList) {
      if (r.dateKey < fromKey || r.dateKey > toKey || byPerson[r.by] === undefined) continue;
      byPerson[r.by]++;
      if (!byTask[r.taskId]) { byTask[r.taskId] = {}; ROLES.forEach((k) => { byTask[r.taskId][k] = 0; }); }
      byTask[r.taskId][r.by]++;
    }
    return { byPerson, byTask };
  }

  // ======================================================
  //  변경 (전부 write()를 통해서 → 다른 폰에도 반영)
  // ======================================================
  // key: 어느 날 한 걸로 기록할지 (기본 = 오늘)
  // 지난 날을 깜빡하고 체크 안 했을 때 그날로 기록할 수 있어요 (시각은 지금 시각으로)
  function complete(taskId, by, key = dateKey()) {
    const now = new Date();
    let at = now.getTime();
    const later = key !== dateKey(now); // 지난 날을 나중에 체크한 기록
    if (later) {
      const d = keyToDate(key);
      d.setHours(now.getHours(), now.getMinutes());
      at = d.getTime();
    }
    write("log", newId("e"), { taskId, by, at, dateKey: key, later });
    // 결투 담당은 '오늘' 했을 때 풀려요 (며칠전 일은 언제 하든 풀려요)
    const t = task(taskId);
    if (data.assignments[taskId] && (!later || (t && t.type !== "daily"))) write("assignments", taskId, null);
  }

  // 기록 지우기 (완료 취소)
  function undo(recordId) {
    if (data.log[recordId]) write("log", recordId, null);
  }

  // 누가 했는지 바꾸기
  function reassign(recordId, by) {
    const r = data.log[recordId];
    if (r && r.by !== by) write("log", recordId, { ...r, by });
  }

  // 결투 결과 반영 — 같은 결투(roundId)는 한 번만
  // 여러 폰이 다 불러도 같은 내용이라 괜찮아요
  function applyDuelResult(roundId, taskId, loser) {
    const key = "r" + roundId;
    if (!roundId || !loser || data.applied[key]) return false;
    write("applied", key, true);
    if (task(taskId)) write("assignments", taskId, { by: loser, dateKey: dateKey(), roundId });
    return true;
  }

  // type: "daily" / "since" / "once"   opt: { onKey: "2026-12-05" } (한 번만)
  function addTask(title, type, opt = {}) {
    const id = newId("custom_");
    write("tasks", id, {
      id, title, type, time: "",
      onKey: type === "once" ? (opt.onKey || dateKey()) : null,
      multi: type === "daily" && !!opt.multi,
      custom: true, order: Date.now(), removed: false, createdKey: dateKey(),
    });
    return id;
  }

  // LCD 한 줄 메모 — 가족 누구나 쓰고, 가장 최근에 쓴 것 하나만 보여요
  function memo() { return (data.notes && data.notes.memo) || null; }
  function setMemo(text, by) {
    const t = String(text || "").trim().slice(0, 40);
    write("notes", "memo", t ? { text: t, by, at: Date.now() } : null);
  }

  // 재촉하기 — 지니를 누르면 "빨리 약줘!!" 같은 말풍선이 나 빼고 가족 폰에 떠요
  // 횟수 제한 없음. 매번 새 id를 붙여서, 받는 폰은 처음 보는 id일 때만 말풍선을 띄워요
  function nag() { return (data.notes && data.notes.nag) || null; }
  function sendNag(text, taskId, by) {
    const v = { id: newId("n"), text: String(text || "").slice(0, 30), taskId: taskId || null, by, at: Date.now() };
    write("notes", "nag", v);
    return v;
  }

  // 할 일 순서 바꾸기 — ids 순서대로 0, 1, 2… (메인 버튼 · 며칠 됐어? 칸 · 기록 칩 모두 이 순서)
  function reorderTasks(ids) {
    ids.forEach((id, i) => {
      const t = data.tasks[id];
      if (!t || t.removed || t.order === i) return;
      write("tasks", id, { ...t, order: i });
    });
  }

  function removeTask(id) {
    const t = data.tasks[id];
    if (!t) return;
    write("tasks", id, { ...t, removed: true });
    if (data.assignments[id]) write("assignments", id, null);
  }

  return {
    ROLES, SECTIONS, emptyBook,
    dateKey, keyToDate, addDays, gap, timeText,
    tasks, task, lastDone, recordOn, recordsOn, since, daysSince, dailyItems, sinceTasks, upcomingOnce, assignment, weekCounts,
    logsOn, logsOfTask, averageGap, dayProgress, countsBetween,
    complete, undo, reassign, applyDuelResult, addTask, removeTask, reorderTasks, myRole, memo, setMemo, nag, sendNag,
    attach, pull, startCloud,
    cloudOn: () => cloud.on,
    cloudConnected: () => cloud.on && cloud.connected,
    onChange(fn) { listeners.add(fn); },
  };
})();
