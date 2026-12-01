/* =========================================================
   app.js — 화면을 그리고, 버튼을 누르면 무슨 일이 일어날지 정해요
   ---------------------------------------------------------
   화면 4개: setup(처음 설정) / main(메인) / log(기록) / duel(결투)
   팝업(아래에서 올라오는 시트): 항목 누르면 / 결투 상대 / 할 일 추가 / 기록 추가 / 방 설정
   결투 화면 안 단계: roulette → intro → countdown → play → result
   결투 단계는 서버(game.phase)를 따라가서 참가자 폰들이 같은 화면을 봐요.
   ========================================================= */

const App = (() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const PL = CONFIG.PLAYERS;
  const ROLES = Store.ROLES;                       // 사람 순서 (config.js)
  const nameOf = (r) => PL[r]?.name || "";
  const colorOf = (r) => PL[r]?.color || "#bb9999";
  // 큰 글씨용 색: 너무 밝은 색(엄마 노랑)이나 너무 어두운 색은 진한 갈색으로 (배경에서 잘 읽히게)
  const textColorOf = (r) => {
    const h = colorOf(r).replace("#", "");
    const [R, G, B] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const lum = 0.299 * R + 0.587 * G + 0.114 * B;
    return lum > 0.72 || lum < 0.2 ? "var(--ink)" : colorOf(r);
  };
  const WD = ["일", "월", "화", "수", "목", "금", "토"];

  let screen = null;          // 지금 보이는 화면
  let duelLockUntil = 0;      // 결투 버튼 연타 방지
  const shownNotices = new Set();
  let noticesSeeded = false;

  // 기록 화면 상태 (이 폰에서만)
  const logView = {
    tab: "when",      // "when"(언제?) / "who"(누가?)
    filter: "all",    // 언제?: "all" 또는 할 일 id
    month: null,      // "2026-11"
    day: null,        // 고른 날 "2026-11-30"
    period: "7d",     // 누가?: "7d"(최근 7일) / "prev7"(지난 7일) / "month"(이번 달)
  };

  // 결투 화면 상태 (이 폰에서만 쓰는 값)
  const duel = {
    round: null,        // 지금 보고 있는 판 번호
    phase: null,        // 지금 보여 주는 단계
    practice: false,    // 혼자 연습 중인지
    game: null,         // 게임 인스턴스 (BubbleGame.create 결과)
    gameDef: null,
    playStart: 0,
    finished: false,
    resultFor: null,    // 결과 화면을 보여 준 판 번호 (확인 누를 때까지 유지)
    doneRounds: new Set(), // 확인까지 누르고 나온 판 (다시 들어가지 않게)
    timers: [],
    loop: null,
    lastSent: -1,
    lastSentAt: 0,
  };

  // ---------- 공통 도우미 ----------
  function showScreen(id) {
    screen = id;
    $$(".screen").forEach((el) => { el.hidden = el.id !== "screen-" + id; });
    window.scrollTo(0, 0);
  }

  let toastTimer = null;
  function toast(text, ms = 2600) {
    const el = $("#toast");
    el.textContent = text;
    el.hidden = false;
    el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  function openSheet(html) {
    $("#sheet").innerHTML = html;
    $("#sheet").hidden = false;
    $("#sheet-backdrop").hidden = false;
  }
  function closeSheet() {
    $("#sheet").hidden = true;
    $("#sheet-backdrop").hidden = true;
    $("#sheet").onclick = null;
  }

  // 받침에 따라 은/는 고르기: 산책하기는, 약은
  function eunNeun(word) {
    const c = word.charCodeAt(word.length - 1);
    if (c < 0xac00 || c > 0xd7a3) return word + "은(는)";
    return word + ((c - 0xac00) % 28 ? "은" : "는");
  }
  // 받침에 따라 로/으로: 엄마로, 큰누나로
  function euro(word) {
    const c = word.charCodeAt(word.length - 1);
    if (c < 0xac00 || c > 0xd7a3) return word + "(으)로";
    const jong = (c - 0xac00) % 28;
    return word + (jong && jong !== 8 ? "으로" : "로");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // 날짜 글자: "11/30", "11월 30일 월요일", "월"
  const md = (key) => { const d = Store.keyToDate(key); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const wdOf = (key) => WD[Store.keyToDate(key).getDay()];
  const longDate = (key) => { const d = Store.keyToDate(key); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일`; };

  // 지금 보이는 화면 다시 그리기 (기록이 바뀌었을 때)
  function refresh() {
    if (screen === "main") renderMain();
    if (screen === "log") renderLog();
  }

  // 발바닥 고르기 버튼 하나 (팝업 공용)
  // on: 고른 상태(진한 원 + 체크), off: 못 고름(흐리게), note: 이름 아래 작은 글씨
  const CHECK = `<i class="check"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5l10 -10"/></svg></i>`;
  function pickHTML(r, { on = false, off = false, note = "" } = {}) {
    return `<button class="pick ${on ? "on" : ""} ${off ? "off" : ""}" data-pick="${r}" type="button" ${off ? "disabled" : ""}>
      <span class="pick-ring">${pawSVG(colorOf(r))}${on ? CHECK : ""}</span>
      <span class="pick-name">${nameOf(r)}</span>${note ? `<small>${note}</small>` : ""}</button>`;
  }

  // ======================================================
  //  1. 처음 설정 화면
  // ======================================================
  function randomRoom() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "";
    for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }
  function cleanRoom(v) { return v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12); }

  function showSetup() {
    showScreen("setup");
    $("#room-input").value = Net.savedRoom || CONFIG.DEFAULT_ROOM || "";
    renderRoleRow();
  }

  // 나는 누구? 버튼 4개 (다른 폰이 이미 고른 사람은 못 누름)
  function renderRoleRow() {
    const online = Net.status === "online";
    $("#role-row").innerHTML = ROLES.map((r) => {
      const taken = online && Net.roleTakenByOther(r);
      return `<button class="role-btn" data-role="${r}" type="button" ${taken ? "disabled" : ""}>
        ${pawSVG(colorOf(r))}<span>${nameOf(r)}</span><small>${taken ? "다른 폰이 사용 중" : ""}</small></button>`;
    }).join("");
  }

  async function joinRoom() {
    const room = cleanRoom($("#room-input").value);
    if (room.length < 3) { $("#setup-status").textContent = "방 코드는 3글자 이상으로 정해 주세요."; return; }
    $("#room-input").value = room;
    $("#room-join").disabled = true;
    $("#setup-status").textContent = "서버에 연결하는 중…";
    const ok = await Net.connect(room);
    if (!ok) {
      $("#setup-status").innerHTML = `${escapeHtml(Net.failReason)}<br><button class="btn-link" onclick="location.reload()">다시 시도</button>`;
      return;
    }
    $("#setup-status").textContent = `방 ${room}에 들어왔어요.`;
    $("#setup-role").hidden = false;
    // 다른 사람 정보가 도착할 시간을 잠깐 주고 버튼 상태 표시
    setTimeout(renderRoleRow, 700);
  }

  function pickRole(role) {
    if (!Net.claimRole(role)) {
      $("#role-note").textContent = `${nameOf(role)} 자리는 다른 폰이 쓰고 있어요.`;
      renderRoleRow();
      return;
    }
    goMain();
  }

  // ======================================================
  //  2. 메인 화면 — 오늘 필요한 것만
  // ======================================================
  function goMain() {
    showScreen("main");
    renderMain();
  }

  function renderMain() {
    if (screen !== "main") return;
    renderToday();
    renderPaws();
    renderUpcoming();
    renderDaily();
    renderSince();
    renderRoomBar();
  }

  // 일력 (탁상달력 한 장) — 누르면 기록 화면
  function renderToday() {
    const d = new Date();
    $("#today-card").innerHTML = `
      <i class="ring"></i><i class="ring"></i>
      <span class="iljuk-band">${d.getMonth() + 1}월</span>
      <span class="iljuk-day"><b>${d.getDate()}</b><small>${WD[d.getDay()]}요일</small></span>`;
  }

  // 가족 발바닥: 최근 7일 동안 많이 한 사람일수록 커져요 (자리는 사람마다 고정)
  const SLOTS = [[24, 30], [66, 26], [42, 76], [82, 72]]; // 발바닥 가운데 위치 (%) — Figma 배치
  function renderPaws() {
    const c = Store.weekCounts();
    const max = Math.max(1, ...ROLES.map((r) => c[r]));
    const none = ROLES.every((r) => !c[r]);
    $("#paw-cluster").innerHTML = ROLES.map((r, i) => {
      const size = none ? 40 : Math.round(24 + 36 * (c[r] / max));   // 24~60px
      const [x, y] = SLOTS[i % SLOTS.length];
      return `<div class="cl-paw" style="left:${x}%;top:${y}%;--s:${size}px" title="최근 7일 ${c[r]}번">
        ${pawSVG(colorOf(r))}<span>${nameOf(r)}</span></div>`;
    }).join("");
  }

  // 다가오는 '한 번만' 일 (가장 가까운 것 하나)
  function renderUpcoming() {
    const el = $("#upcoming");
    const up = Store.upcomingOnce();
    if (!up.length) { el.hidden = true; return; }
    const u = up[0];
    el.dataset.task = u.task.id;
    el.innerHTML = `<b>D-${u.days}</b><span>${escapeHtml(u.task.title)}</span>
      <small>${md(u.task.onKey)} ${wdOf(u.task.onKey)}${up.length > 1 ? ` · 외 ${up.length - 1}개` : ""}</small>`;
    el.hidden = false;
  }

  // 매일 할 일: 체크한 사람 색으로 발바닥이 차요
  // 아직 안 했으면 빈 발바닥 — 결투로 정해진 담당이 있으면 윤곽선이 그 사람 색
  function renderDaily() {
    $("#daily-list").innerHTML = Store.dailyItems().map((it) => {
      const t = it.task, r = it.record;
      const a = !r && Store.assignment(t.id);
      const paw = r ? pawSVG(colorOf(r.by)) : pawSVG(a ? colorOf(a.by) : "#bb9999", true);
      let sub = "";
      if (r && t.multi) sub = timesText(it.records);   // 여러 번: 8:10 · 13:20 · 19:05
      else if (r) sub = Store.timeText(r.at);
      else if (t.type === "once") sub = it.late ? `${it.late}일 지남` : "오늘";
      else if (t.time) sub = t.time;
      return `<button class="task-row ${a ? "assigned" : ""}" data-task="${t.id}" type="button">
        <span class="t-title">${escapeHtml(t.title)}</span><span class="t-sub">${sub}</span>
        <span class="t-paw" ${a ? `title="${nameOf(a.by)} 담당"` : ""}>${paw}</span></button>`;
    }).join("");
  }

  // 하루에 여러 번 한 시각들 (많으면 최근 3개 + 나머지 개수)
  function timesText(records) {
    const times = records.map((r) => (r.later ? "나중에" : Store.timeText(r.at)));
    return times.length > 3 ? `${times.slice(-3).join(" · ")} 외 ${times.length - 3}번` : times.join(" · ");
  }

  // 얼마 전에 했는지 → "3시간 전", "2일 전", "방금"
  function agoText(s) {
    if (!s) return "아직 기록 없음";
    if (s.unit === "min") return s.n < 1 ? "방금" : `${s.n}분 전`;
    return `${s.n}${s.unit === "hour" ? "시간" : "일"} 전`;
  }

  // 며칠전: 숫자 하나만 크게 (24시간 안이면 'N시간 전', 1시간 안이면 'N분 전')
  function renderSince() {
    $("#since-grid").innerHTML = Store.sinceTasks().map((t) => {
      const s = Store.since(t.id);
      const a = Store.assignment(t.id);
      const unit = s && { min: "분 전", hour: "시간 전", day: "일 전" }[s.unit];
      const num = !s ? `<b class="n none">–</b><small>기록 없음</small>`
        : s.unit === "min" && s.n < 1 ? `<b class="n word">방금</b>`
        : `<b class="n">${s.n}</b><small>${unit}</small>`;
      const mark = a ? `<i class="s-assign" title="${nameOf(a.by)} 담당">${pawSVG(colorOf(a.by), true)}</i>` : "";
      return `<button class="since-tile" data-task="${t.id}" type="button">${mark}
        <span class="s-label">${escapeHtml(t.title)}</span><span class="s-days">${num}</span></button>`;
    }).join("");
  }

  // ======================================================
  //  3. 팝업 — 항목 누르면
  // ======================================================
  function openTaskSheet(taskId) {
    const t = Store.task(taskId);
    if (!t) return;
    const today = Store.dateKey();
    // 하루 한 번인 일(매일·한 번만)은 이미 했으면 바로 '이미 한 일' 팝업
    // 여러 번 하는 일(multi)과 며칠전 일은 오늘 기록을 보여 주고 또 체크할 수 있어요
    const repeatable = t.multi || t.type === "since";
    const todays = Store.recordsOn(t.id, today);
    if (!repeatable && todays.length) return openRecordSheet(todays[todays.length - 1]);

    let sub = t.multi ? "매일 · 여러 번" : "매일";
    if (t.type === "since") {
      const s = Store.since(t.id);
      sub = s ? `${agoText(s)} · ${nameOf(s.last.by)}` : "아직 기록 없음";
    } else if (t.type === "once") {
      sub = `${md(t.onKey)} ${wdOf(t.onKey)} · 한 번만`;
    }
    const a = Store.assignment(t.id);
    if (a) sub += ` · ${nameOf(a.by)} 담당`;

    openSheet(`
      <h3>${escapeHtml(t.title)}</h3>
      <p class="sheet-sub">${sub}</p>
      ${repeatable && todays.length ? `<p class="sheet-label">오늘 한 기록 · 눌러서 고치기</p>
        <div class="log-list today-recs">${todays.map((r) => logRowHTML(r, "", r.later ? "나중에" : Store.timeText(r.at))).join("")}</div>` : ""}
      <p class="sheet-label">${repeatable && todays.length ? "또 했어요? 누가?" : "누가 했어요?"}</p>
      <div class="pick-row">
        ${ROLES.map((r) => pickHTML(r)).join("")}
        <i class="pick-div"></i>
        <button class="pick" data-act="duel" type="button"><span class="pick-ring">${swordsSVG()}</span><span class="pick-name">결투</span></button>
      </div>
      ${t.custom ? `<button class="btn btn-link danger" data-act="remove" type="button">목록에서 삭제</button>` : ""}
      <button class="btn btn-link" data-sheet="close" type="button">닫기</button>`);

    $("#sheet").onclick = (e) => {
      const row = e.target.closest("[data-rec]");
      if (row) { const r = todays.find((x) => x.id === row.dataset.rec); if (r) return openRecordSheet(r); }
      const p = e.target.closest("[data-pick]");
      if (p) {
        Store.complete(t.id, p.dataset.pick);
        closeSheet();
        toast(`${Net.iga(p.dataset.pick)} ${t.title} 완료!`);
        return refresh();
      }
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "duel") return openDuelSheet(t);
      if (act === "remove") {
        Store.removeTask(t.id);
        closeSheet();
        toast("삭제했어요");
        refresh();
      }
    };
  }

  // 이미 한 기록 → 누가 했는지 바꾸기 / 완료 취소 (메인, 기록 화면 공용)
  function openRecordSheet(rec) {
    const t = Store.task(rec.taskId) || { title: "(지운 할 일)", type: "since" };
    const today = Store.dateKey();
    const isToday = rec.dateKey === today;
    const when = rec.later ? `${md(rec.dateKey)} (나중에 체크)` : `${isToday ? "오늘" : md(rec.dateKey)} ${Store.timeText(rec.at)}`;
    openSheet(`
      <h3>${escapeHtml(t.title)}</h3>
      <p class="sheet-sub">${when} · ${Net.iga(rec.by)} 했어요</p>
      ${t.type === "daily" && !t.multi && isToday ? `<p class="sheet-warn">두 번 하지 않게 확인해 주세요</p>` : ""}
      <p class="sheet-label">다른 사람이 했으면 눌러서 바꾸기</p>
      <div class="pick-row">${ROLES.map((r) => pickHTML(r, { on: r === rec.by })).join("")}</div>
      <button class="btn btn-link danger" data-act="undo" type="button">완료 취소</button>
      <button class="btn btn-main" data-sheet="close" type="button">닫기</button>`);

    $("#sheet").onclick = (e) => {
      const p = e.target.closest("[data-pick]");
      if (p) {
        if (p.dataset.pick !== rec.by) {
          Store.reassign(rec.id, p.dataset.pick);
          toast(`${euro(nameOf(p.dataset.pick))} 바꿨어요`);
        }
        closeSheet();
        return refresh();
      }
      if (e.target.closest("[data-act=undo]")) {
        Store.undo(rec.id);
        closeSheet();
        toast("완료를 취소했어요");
        refresh();
      }
    };
  }

  // ---------- 결투: 같이 할 사람 고르기 (여러 명 가능) ----------
  function openDuelSheet(t) {
    const why = Net.duelBlocked();
    if (why) {
      toast(why);
      if (Net.status !== "online" || !Net.myRole() || Net.roleConflict()) openRoomSheet();
      return;
    }
    const me = Net.myRole();
    const picked = new Set(Net.onlineRoles().filter((r) => r !== me)); // 처음엔 접속한 사람 전부
    const draw = () => {
      const online = Net.onlineRoles();
      [...picked].forEach((r) => { if (!online.includes(r)) picked.delete(r); });
      openSheet(`
        <h3>누구누구 결투할까요?</h3>
        <p class="sheet-sub">${escapeHtml(t.title)} · 점수 꼴찌가 담당</p>
        <div class="pick-row">${ROLES.map((r) => {
          if (r === me) return pickHTML(r, { on: true, note: "나" });
          if (!online.includes(r)) return pickHTML(r, { off: true, note: "접속 안 함" });
          return pickHTML(r, { on: picked.has(r), note: "접속 중" });
        }).join("")}</div>
        <p class="sheet-note">눌러서 넣고 빼요. 각자 자기 폰으로 동시에 하고, 점수가 제일 낮은 사람이 담당이에요.</p>
        <button class="btn btn-main" data-act="go" type="button">${picked.size ? `${picked.size + 1}명이서 결투 시작` : "같이 할 사람을 골라 주세요"}</button>
        <button class="btn btn-link" data-act="back" type="button">뒤로</button>`);
    };
    draw();
    $("#sheet").onclick = (e) => {
      const p = e.target.closest("[data-pick]");
      if (p && p.dataset.pick !== me) {
        const r = p.dataset.pick;
        picked.has(r) ? picked.delete(r) : picked.add(r);
        return draw();
      }
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "back") return openTaskSheet(t.id);
      if (act === "go") {
        if (!picked.size) return toast("같이 할 사람을 골라 주세요");
        if (Date.now() < duelLockUntil) return;
        const res = Net.requestDuel(t.id, t.title, [...picked]);
        if (!res.ok) return toast(res.reason);
        duelLockUntil = Date.now() + 2500;
        closeSheet();
        toast("결투 신청! 잠시만요…", 1800);
      }
    };
  }

  // ---------- 할 일 추가 ----------
  const ADD_HELP = {
    daily: "매일 목록에 떠요. (밥, 약, 산책처럼)",
    since: "'며칠전' 칸에 들어가서, 마지막으로 한 지 얼마나 됐는지 보여 줘요. 하루 안이면 'N시간 전'. (목욕, 배변판처럼)",
    once: "그날까지 메인에 D-day로 보이고, 당일엔 매일 목록에 같이 떠요. 하고 나면 사라져요.",
  };
  function openAddSheet() {
    const today = Store.dateKey();
    let kind = "keep", type = "daily"; // kind: "once"(한 번만) / "keep"(계속)
    let multi = false;                  // 매일 할 일을 하루에 여러 번 (산책처럼)
    openSheet(`
      <h3>할 일 추가</h3>
      <input id="new-title" class="text-input" maxlength="14" placeholder="이름 (예: 귀 청소)" />
      <div class="seg big" id="seg-kind">
        <button data-kind="once" type="button">한 번만</button><button data-kind="keep" class="on" type="button">계속</button>
      </div>
      <div class="seg small" id="seg-type">
        <button data-type="daily" class="on" type="button">매일</button><button data-type="since" type="button">얼마 전에</button>
      </div>
      <div class="seg small" id="seg-multi">
        <button data-multi="0" class="on" type="button">하루 한 번</button><button data-multi="1" type="button">하루 여러 번</button>
      </div>
      <input id="new-date" class="text-input date-input" type="date" min="${today}" value="${Store.addDays(today, 1)}" hidden />
      <p class="sheet-note" id="add-help">${ADD_HELP.daily}</p>
      <button class="btn btn-main" data-act="add" type="button">추가</button>
      <button class="btn btn-link" data-sheet="close" type="button">닫기</button>`);
    const sync = () => {
      $$("#seg-kind button").forEach((b) => b.classList.toggle("on", b.dataset.kind === kind));
      $$("#seg-type button").forEach((b) => b.classList.toggle("on", b.dataset.type === type));
      $("#seg-type").hidden = kind !== "keep";
      $$("#seg-multi button").forEach((b) => b.classList.toggle("on", (b.dataset.multi === "1") === multi));
      $("#seg-multi").hidden = !(kind === "keep" && type === "daily");
      $("#new-date").hidden = kind !== "once";
      $("#new-title").placeholder = kind === "once" ? "이름 (예: 미용 예약)" : "이름 (예: 귀 청소)";
      $("#add-help").textContent = ADD_HELP[kind === "once" ? "once" : type];
    };
    $("#sheet").onclick = (e) => {
      const k = e.target.closest("[data-kind]");
      if (k) { kind = k.dataset.kind; return sync(); }
      const ty = e.target.closest("[data-type]");
      if (ty) { type = ty.dataset.type; return sync(); }
      const mu = e.target.closest("[data-multi]");
      if (mu) { multi = mu.dataset.multi === "1"; return sync(); }
      if (!e.target.closest("[data-act=add]")) return;
      const title = $("#new-title").value.trim();
      if (!title) return toast("이름을 적어 주세요");
      if (kind === "once") {
        let onKey = $("#new-date").value || today;
        if (onKey < today) onKey = today;
        Store.addTask(title, "once", { onKey });
        toast(onKey === today ? "오늘 매일 목록에 넣었어요" : `${md(onKey)}에 넣었어요`);
      } else {
        Store.addTask(title, type, { multi });
        toast(type === "daily" ? "매일 목록에 넣었어요" : "며칠전 칸에 넣었어요");
      }
      closeSheet();
      refresh();
    };
    setTimeout(() => $("#new-title").focus(), 250);
  }

  // ======================================================
  //  3-2. 기록 화면 (언제? / 누가?)
  // ======================================================
  function openLog(opts = {}) {
    const today = Store.dateKey();
    logView.tab = opts.tab || "when";
    logView.filter = opts.filter || "all";
    logView.day = opts.day || today;
    logView.month = logView.day.slice(0, 7);
    showScreen("log");
    renderLog();
  }

  function renderLog() {
    if (screen !== "log") return;
    $$("#log-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === logView.tab));
    if (logView.tab === "when") renderWhen(); else renderWho();
    // 고른 칩이 화면 밖에 있으면 보이게 밀어 주기
    const on = $("#log-chips .chip.on");
    if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
  }

  function chipsHTML(items, on) {
    return items.map(([k, label]) => `<button class="chip ${k === on ? "on" : ""}" data-chip="${k}" type="button">${escapeHtml(label)}</button>`).join("");
  }

  // ---------- 언제? ----------
  function renderWhen() {
    const today = Store.dateKey();
    // 칩: 전체 → 며칠전 일 → 매일 일 → 한 번만 일 (며칠전 일을 앞에: 골라 볼 일이 더 많아서)
    const order = ["since", "daily", "once"];
    const tasks = [...Store.tasks()].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    if (logView.filter !== "all" && !tasks.some((t) => t.id === logView.filter)) logView.filter = "all";
    $("#log-chips").innerHTML = chipsHTML([["all", "전체"], ...tasks.map((t) => [t.id, t.title.replace(/주기$|하기$|시키기$/, "") || t.title])], logView.filter);

    const f = logView.filter;
    const [y, m] = logView.month.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const days = new Date(y, m, 0).getDate();
    let cells = "";
    for (let i = 0; i < first.getDay(); i++) cells += `<span class="cal-cell blank"></span>`;
    for (let d = 1; d <= days; d++) {
      const key = Store.dateKey(new Date(y, m - 1, d));
      const cls = [key === today ? "today" : "", key === logView.day ? "picked" : "", key > today ? "future" : ""];
      let mark = "";
      if (f === "all") {
        const p = Store.dayProgress(key);
        if (p !== null) mark = `<i class="bar"><i style="width:${Math.round(p * 100)}%"></i></i>`;
      } else {
        const r = Store.recordOn(f, key);
        if (r) mark = `<i class="mini-paw">${pawSVG(colorOf(r.by))}</i>`;
        else cls.push("dim");
      }
      cells += `<button class="cal-cell ${cls.join(" ")}" data-day="${key}" type="button"><span>${d}</span>${mark}</button>`;
    }

    let below = "";
    if (f === "all") {
      const list = Store.logsOn(logView.day);
      below = `
        <div class="list-head"><b>${longDate(logView.day)}</b>${logView.day <= today ? `<button data-add="1" type="button">+ 기록 추가</button>` : ""}</div>
        <div class="log-list">${list.length ? list.map((r) => logRowHTML(r, Store.task(r.taskId)?.title || "(지운 할 일)", r.later ? "나중에" : Store.timeText(r.at))).join("")
          : `<p class="empty">${logView.day > today ? "아직 안 온 날이에요" : "이날은 기록이 없어요"}</p>`}</div>`;
    } else {
      const t = Store.task(f);
      const n = Store.daysSince(f);
      const avg = Store.averageGap(f);
      const list = Store.logsOfTask(f);
      below = `
        <div class="summary">
          <div><b>${escapeHtml(t.title)}</b><small>${avg ? `보통 ${avg}일마다 했어요` : "기록이 두 번 쌓이면 보통 며칠마다 했는지 알려 줘요"}</small></div>
          <div class="sum-n">${n === null ? `<b>–</b>` : n === 0 ? `<b class="word">오늘</b>` : `<b>${n}</b><small>일 전</small>`}</div>
        </div>
        <div class="list-head"><b>${escapeHtml(t.title)} 기록</b><button data-add="1" type="button">+ ${logView.day <= today ? md(logView.day) : "오늘"} 기록 추가</button></div>
        <div class="log-list">${list.length ? list.map((r) => logRowHTML(r, `${wdOf(r.dateKey)}요일${r.gapDays ? ` · ${r.gapDays}일 만에` : ""}`, md(r.dateKey))).join("")
          : `<p class="empty">아직 기록이 없어요. 달력에서 날짜를 눌러 추가할 수 있어요.</p>`}</div>`;
    }

    $("#log-body").innerHTML = `
      <div class="month-head"><button data-month="-1" type="button" aria-label="지난달">‹</button><b>${y}년 ${m}월</b><button data-month="1" type="button" aria-label="다음 달">›</button></div>
      <div class="cal">
        <div class="cal-wd">${WD.map((w, i) => `<span class="${i === 0 ? "sun" : i === 6 ? "sat" : ""}">${w}</span>`).join("")}</div>
        <div class="cal-grid">${cells}</div>
      </div>
      ${below}`;
  }

  function logRowHTML(r, text, left) {
    return `<button class="log-row" data-rec="${r.id}" type="button">
      <span class="l-time">${left}</span><span class="l-task">${escapeHtml(text)}</span>
      <span class="l-paw">${pawSVG(colorOf(r.by))}</span><span class="l-name">${nameOf(r.by)}</span></button>`;
  }

  // 기록 추가 (깜빡한 날) — taskId가 없으면 무슨 일인지도 골라요
  function openAddRecordSheet(key, taskId = null) {
    const today = Store.dateKey();
    if (key > today) return toast("아직 안 온 날이에요");
    let chosen = taskId;
    const draw = () => {
      openSheet(`
        <h3>${md(key)} ${wdOf(key)}요일 기록 추가</h3>
        ${taskId ? `<p class="sheet-sub">${escapeHtml(Store.task(taskId).title)}</p>` : `
          <p class="sheet-label">무슨 일?</p>
          <div class="chips wrap">${chipsHTML(Store.tasks().map((t) => [t.id, t.title]), chosen)}</div>`}
        <p class="sheet-label">누가 했어요?</p>
        <div class="pick-row">${ROLES.map((r) => pickHTML(r)).join("")}</div>
        <button class="btn btn-link" data-sheet="close" type="button">닫기</button>`);
    };
    draw();
    $("#sheet").onclick = (e) => {
      const c = e.target.closest("[data-chip]");
      if (c) { chosen = c.dataset.chip; return draw(); }
      const p = e.target.closest("[data-pick]");
      if (!p) return;
      if (!chosen) return toast("무슨 일인지 먼저 골라 주세요");
      Store.complete(chosen, p.dataset.pick, key);
      closeSheet();
      toast(`${md(key)} ${Store.task(chosen).title} · ${nameOf(p.dataset.pick)} 기록했어요`);
      refresh();
    };
  }

  // ---------- 누가? ----------
  function periodRange() {
    const today = Store.dateKey();
    if (logView.period === "prev7") return [Store.addDays(today, -13), Store.addDays(today, -7)];
    if (logView.period === "month") return [today.slice(0, 8) + "01", today];
    return [Store.addDays(today, -6), today];
  }
  function renderWho() {
    $("#log-chips").innerHTML = chipsHTML([["7d", "최근 7일"], ["prev7", "지난 7일"], ["month", "이번 달"]], logView.period);
    const [from, to] = periodRange();
    const { byPerson, byTask } = Store.countsBetween(from, to);
    const max = Math.max(1, ...ROLES.map((r) => byPerson[r]));
    const total = ROLES.reduce((s, r) => s + byPerson[r], 0);
    const big = ROLES.map((r) => {
      const s = total ? Math.round(30 + 50 * byPerson[r] / max) : 44;
      return `<div class="who-col"><div class="who-paw" style="--s:${s}px">${pawSVG(colorOf(r))}</div>
        <p><b>${byPerson[r]}</b><small>번</small></p><span>${nameOf(r)}</span></div>`;
    }).join("");
    // 할 일마다 막대 하나. 지운 할 일의 기록도 위 큰 숫자에 들어가 있으니 막대도 보여 줘요 (맨 아래)
    const order = Store.tasks().map((t) => t.id);
    const ids = Object.keys(byTask).sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
    });
    const rows = ids.map((id) => {
      const t = Store.task(id);
      const title = t ? t.title + (order.includes(id) ? "" : " (지운 일)") : "(지운 할 일)";
      const c = byTask[id];
      const sum = ROLES.reduce((s, r) => s + c[r], 0);
      // 숫자는 한 사람 이상인 사람만, 그 사람 색 점과 함께 (예: ● 2 ● 1)
      const nums = ROLES.filter((r) => c[r]).map((r) => `<em><i style="background:${colorOf(r)}"></i>${c[r]}</em>`).join("");
      return `<div class="who-row"><div class="who-top"><span>${escapeHtml(title)}</span><small class="who-nums">${nums}<b>${sum}번</b></small></div>
        <div class="who-bar">${ROLES.map((r) => c[r] ? `<i style="width:${(c[r] / sum) * 100}%;background:${colorOf(r)}"></i>` : "").join("")}</div></div>`;
    }).join("");
    $("#log-body").innerHTML = `
      <p class="period">${md(from)} – ${md(to)}</p>
      <div class="who-big">${big}</div>
      <div class="who-card">${rows || `<p class="empty">이 기간엔 기록이 없어요</p>`}
        ${rows ? `<div class="legend">${ROLES.map((r) => `<span><i style="background:${colorOf(r)}"></i>${nameOf(r)}</span>`).join("")}</div>` : ""}
      </div>`;
  }

  function onLogClick(e) {
    const tab = e.target.closest("[data-tab]");
    if (tab) { logView.tab = tab.dataset.tab; return renderLog(); }
    const chip = e.target.closest("[data-chip]");
    if (chip) {
      if (logView.tab === "when") logView.filter = chip.dataset.chip;
      else logView.period = chip.dataset.chip;
      return renderLog();
    }
    const mon = e.target.closest("[data-month]");
    if (mon) {
      const [y, m] = logView.month.split("-").map(Number);
      const d = new Date(y, m - 1 + Number(mon.dataset.month), 1);
      logView.month = Store.dateKey(d).slice(0, 7);
      return renderLog();
    }
    const day = e.target.closest("[data-day]");
    if (day) {
      const key = day.dataset.day;
      logView.day = key;
      // 항목을 골라 둔 상태면: 기록 있는 날 → 고치기 / 없는 날 → 바로 추가
      if (logView.filter !== "all") {
        const r = Store.recordOn(logView.filter, key);
        renderLog();
        if (r) return openRecordSheet(r);
        if (key <= Store.dateKey()) return openAddRecordSheet(key, logView.filter);
        return toast("아직 안 온 날이에요");
      }
      return renderLog();
    }
    const rec = e.target.closest("[data-rec]");
    if (rec) {
      const r = findRecord(rec.dataset.rec);
      if (r) openRecordSheet(r);
      return;
    }
    if (e.target.closest("[data-add]")) {
      const today = Store.dateKey();
      const key = logView.day <= today ? logView.day : today;
      openAddRecordSheet(key, logView.filter !== "all" ? logView.filter : null);
    }
  }
  function findRecord(id) {
    for (const t of Store.tasks()) {
      const r = Store.logsOfTask(t.id).find((x) => x.id === id);
      if (r) return r;
    }
    // 지운 할 일의 기록일 수도 있어요 → 그날 기록에서 찾기
    return Store.logsOn(logView.day).find((x) => x.id === id) || null;
  }

  // ---------- 아래 고정 띠 + 방 설정 시트 ----------
  function renderRoomBar() {
    const bar = $("#room-bar");
    if (!bar || screen !== "main") return;
    if (Net.status === "connecting") { bar.textContent = "서버 연결 중…"; return; }
    if (Net.status === "failed") { bar.textContent = "연결 실패 · 눌러서 다시 시도"; return; }
    if (Net.status !== "online") { bar.textContent = "방에 들어가기"; return; }
    const ps = Net.players();
    const who = ROLES.map((r) => `<span class="who"><i class="${ps[r] ? "on" : ""}"></i>${nameOf(r)}</span>`).join("");
    bar.innerHTML = `방 ${escapeHtml(Net.roomCode)} ${who}`;
  }

  function openRoomSheet() {
    if (Net.status === "failed") return location.reload();
    if (Net.status !== "online") {
      openSheet(`<h3>방 연결</h3><p>${Net.status === "connecting" ? "연결하는 중이에요…" : "아직 방에 들어가지 않았어요."}</p>
        <button class="btn btn-main" data-sheet="leave" type="button">방 코드 입력하기</button>
        <button class="btn btn-link" data-sheet="close" type="button">닫기</button>`);
      $("#sheet").onclick = (e) => { if (e.target.closest("[data-sheet=leave]")) Net.leaveRoom(); };
      return;
    }
    const role = Net.myRole();
    const conflict = Net.roleConflict();
    const ps = Net.players();
    openSheet(`
      <h3>방 ${escapeHtml(Net.roomCode)}</h3>
      <p>
        나: <b>${role ? nameOf(role) : "아직 안 고름"}</b>${conflict ? " — 다른 폰이 같은 이름을 쓰고 있어요" : ""}<br>
        ${ROLES.filter((r) => r !== role).map((r) => `${nameOf(r)} ${ps[r] ? "접속 중 ✅" : "없음"}`).join(" · ")}<br>
        같은 방 코드로 들어온 사람끼리 결투할 수 있어요.
      </p>
      ${!role || conflict ? `<div class="role-row" style="margin-bottom:8px">${ROLES.map((r) =>
        `<button class="role-btn" data-pick="${r}" type="button" ${Net.roleTakenByOther(r) ? "disabled" : ""}>${pawSVG(colorOf(r))}<span>${nameOf(r)}</span></button>`).join("")}</div>` : ""}
      <button class="btn btn-ghost" data-practice="bubble" type="button">거품내기 혼자 연습</button>
      <button class="btn btn-ghost" data-practice="jini" type="button">지니 잡기 혼자 연습</button>
      <button class="btn btn-ghost" data-practice="call" type="button">지니 부르기 혼자 연습</button>
      <button class="btn btn-ghost" data-practice="walk" type="button">서진이 산책시키기 혼자 연습</button>
      <button class="btn btn-link" data-sheet="leave" type="button">방 / 사람 바꾸기</button>
      <button class="btn btn-main" data-sheet="close" type="button">닫기</button>`);
    $("#sheet").onclick = (e) => {
      const pick = e.target.closest("[data-pick]");
      if (pick) {
        if (Net.claimRole(pick.dataset.pick)) { closeSheet(); renderMain(); }
        else toast("그 자리는 다른 폰이 쓰고 있어요");
        return;
      }
      const pr = e.target.closest("[data-practice]");
      if (pr) { closeSheet(); return startPractice(pr.dataset.practice); }
      if (e.target.closest("[data-sheet=leave]")) Net.leaveRoom();
    };
  }

  // ---------- 연결 상태 띠 ----------
  function renderBanner() {
    const b = $("#net-banner");
    let html = "";
    if (Net.status === "online" && !Net.connectionOk) {
      html = `서버와 연결이 불안정해요 <button onclick="location.reload()">새로고침</button>`;
    } else if (Net.status === "online" && Net.roleConflict()) {
      html = `다른 폰이 ${nameOf(Net.myRole())} 자리를 쓰고 있어요 <button onclick="App.openRoomSheet()">바꾸기</button>`;
    }
    b.hidden = !html;
    if (html && b.innerHTML !== html) b.innerHTML = html;
  }

  // ======================================================
  //  4. 결투 화면 — 서버 상태를 따라가요
  // ======================================================
  function onNetChange() {
    renderBanner();
    if (screen === "setup") renderRoleRow();
    if (screen === "main") renderRoomBar();

    const g = Net.game;
    if (!g) return;

    // 알림 (처음 연결했을 때 남아 있던 옛 알림은 무시)
    if (!noticesSeeded) { if (g.notice) shownNotices.add(g.notice.id); noticesSeeded = true; }
    if (g.notice && !shownNotices.has(g.notice.id)) {
      shownNotices.add(g.notice.id);
      if (!g.notice.to || g.notice.to === Net.myRole()) toast(g.notice.text, 3200);
    }

    // 새로고침 등으로 결과를 놓쳤으면 조용히 기록에 반영
    const lr = g.lastResult;
    if (g.phase === "lobby" && lr && !lr.tie && Store.applyDuelResult(lr.roundId, lr.taskId, lr.loser) && duel.resultFor !== lr.roundId) {
      toast(`지난 결투 결과: ${lr.taskTitle} ${nameOf(lr.loser)} 담당`, 3200);
      renderMain();
    }

    const role = Net.myRole();
    // 이번 결투 참가자인 폰만 결투 화면으로 (안 고른 사람 폰은 메인 그대로)
    const isPlayer = role && !Net.roleConflict() && (g.participants || []).includes(role);
    const finishedHere = duel.doneRounds.has(g.roundId) || (Net.me && Net.me.ack === g.roundId);
    const active = g.phase !== "lobby" && g.roundId && !finishedHere;

    // 혼자 연습 중에 상대가 결투를 걸면 연습을 접고 결투로
    if (duel.practice) {
      if (!(isPlayer && active)) return;
      clearTimers();
      destroyGame();
      duel.practice = false;
      duel.round = null;
    }

    if (isPlayer && active) {
      if (duel.round !== g.roundId) enterDuel(g);
      followPhase(g);
      liveUpdate(g);
    } else if (screen === "duel" && duel.resultFor !== duel.round) {
      // 결투가 취소됨 (알림은 위에서 띄움)
      leaveDuel();
    }
  }

  function clearTimers() {
    duel.timers.forEach(clearTimeout);
    duel.timers = [];
    clearInterval(duel.loop);
    duel.loop = null;
  }

  function enterDuel(g) {
    clearTimers();
    destroyGame();
    duel.round = g.roundId;
    duel.phase = null;
    duel.finished = false;
    duel.resultFor = null;
    duel.lastSent = -1;
    Net.enterRound(g.roundId); // 새 판이면 내 준비/점수 초기화, 새로고침이면 이어서
    closeSheet();
    showScreen("duel");
    $$("[data-fill=task]").forEach((el) => { el.textContent = g.taskTitle || "돌봄"; });
  }

  function leaveDuel() {
    if (duel.round && !duel.practice) duel.doneRounds.add(duel.round);
    clearTimers();
    destroyGame();
    Cam.stop(); // 카메라 불 끄기
    Mic.stop(); // 마이크 끄기
    duel.round = null;
    duel.phase = null;
    duel.practice = false;
    duel.resultFor = null;
    goMain();
  }

  function showPanel(name) {
    $$(".duel-panel").forEach((el) => { el.hidden = el.id !== "duel-" + name; });
  }

  function followPhase(g) {
    if (duel.phase === g.phase) return;
    // 결과를 보고 있는 동안 서버가 로비로 가도 화면은 그대로
    if (duel.resultFor === g.roundId) return;
    duel.phase = g.phase;
    const def = gameById(g.gameId);
    duel.gameDef = def;

    if (g.phase === "roulette") { showPanel("roulette"); runRoulette(def); }
    if (g.phase === "intro") showIntro(def, false);
    if (g.phase === "countdown") runCountdown();
    if (g.phase === "play") startPlay(def, false);
    if (g.phase === "result") showResult(g.result);
  }

  // 단계는 그대로인데 계속 바뀌는 것 (상대 준비 여부, 상대 점수)
  function liveUpdate(g) {
    if (g.phase === "intro") renderVs();
    if (g.phase === "play") renderHudScores();
  }

  // ---------- 룰렛 ----------
  function runRoulette(target) {
    const card = $("#roulette-card");
    const total = CONFIG.ROULETTE_MS - 400;
    // 점점 느려지는 간격 만들기
    const delays = [];
    let d = 60, sum = 0;
    while (sum + d < total) { delays.push(d); sum += d; d *= 1.13; }
    // 마지막 칸이 target이 되도록 시작 위치 계산
    const ti = GAMES.indexOf(target);
    let idx = ((ti - delays.length) % GAMES.length + GAMES.length) % GAMES.length;
    const paint = (g, landed) => {
      card.innerHTML = `<div class="emoji">${g.icon}</div><div class="label">${g.name}</div>`;
      card.classList.toggle("landed", landed);
    };
    paint(GAMES[idx], false);
    let t = 0;
    delays.forEach((dl, i) => {
      t += dl;
      duel.timers.push(setTimeout(() => {
        idx = (idx + 1) % GAMES.length;
        paint(GAMES[idx], i === delays.length - 1);
      }, t));
    });
  }

  // ---------- 안내 + 준비 ----------
  function showIntro(def, practice) {
    showPanel("intro");
    $("#intro-icon").textContent = def.icon;
    $("#intro-name").textContent = def.name;
    $("#intro-how").textContent = def.how;
    $("#intro-win").textContent = def.win;
    $(".intro-lose").hidden = practice;
    $("#intro-ready").textContent = practice ? "시작" : "준비 완료";
    $("#intro-ready").disabled = false;
    $("#intro-cancel").textContent = practice ? "그만하기" : "결투 취소";
    $("#intro-sensor").textContent = inputHint(def);
    // 카메라 게임이면 무거운 ml5를 미리 불러 두기 (준비 버튼 누를 때 덜 기다리게)
    if (def.input === "camera") Cam.loadModel().catch(() => {});
    if (practice) $("#intro-vs").innerHTML = "";
    else renderVs();
  }

  // 카메라 게임마다 '카메라가 안 될 때' 대체 조작이 달라요 (지니 잡기: 누르기 / 산책: 좌우로 밀기)
  function camFallback(def) {
    const walk = def && def.id === "walk";
    return {
      on: walk ? CONFIG.WALK.ALLOW_TOUCH_FALLBACK : CONFIG.JINI.ALLOW_TOUCH_FALLBACK,
      text: (def && def.touchHint) || "지니를 손가락으로 눌러서 잡아요",
    };
  }

  function inputHint(def) {
    if (def && def.input === "mic") {
      const touch = CONFIG.CALL.ALLOW_TOUCH_FALLBACK ? " → 화면을 위아래로 문질러 음 높이를 대신해요" : "";
      if (!window.isSecureContext) return "⚠️ https 주소가 아니라 마이크를 못 써요" + touch;
      if (!Mic.hasMic) return "이 기기에는 마이크가 없어요" + touch;
      if (Mic.ready) return "마이크 준비 완료 👌";
      return "준비 버튼을 누르면 마이크 허용을 물어봐요. 허용을 눌러 주세요!";
    }
    if (def && def.input === "camera") {
      const fb = camFallback(def);
      const touch = fb.on ? " → " + fb.text : "";
      if (!window.isSecureContext) return "⚠️ https 주소가 아니라 카메라를 못 써요" + touch;
      if (!Cam.hasCamera) return "이 기기에는 카메라가 없어요" + touch;
      if (Cam.ready) return "카메라 준비 완료 👌";
      return "준비 버튼을 누르면 카메라 허용을 물어봐요. 허용을 눌러 주세요!";
    }
    return sensorHint();
  }

  function sensorHint() {
    if (!window.isSecureContext) return "⚠️ https 주소가 아니라 흔들기 센서를 못 써요 → 화면 문지르기로 대신해요";
    if (!Motion.hasMotion) return "이 기기에는 흔들기 센서가 없어요 → 화면 문지르기로 대신해요";
    if (Motion.needsPermission && !Motion.granted) return "준비 버튼을 누르면 '동작 및 방향' 접근을 물어봐요. 허용을 눌러 주세요!";
    return "";
  }

  // 참가자들 준비 상태 (2명이면 가운데 VS, 3명 이상이면 나란히)
  function renderVs() {
    const g = Net.game;
    const ps = Net.players();
    const parts = g.participants || [];
    $("#intro-vs").classList.toggle("many", parts.length > 2);
    $("#intro-vs").innerHTML = parts.map((r, i) => {
      const p = ps[r];
      const ok = p && p.ready === g.roundId;
      return `${i && parts.length === 2 ? '<span class="vs-x">VS</span>' : ""}
        <div class="vs-player">${pawSVG(colorOf(r))}<span>${nameOf(r)}${r === Net.myRole() ? " (나)" : ""}</span>
        <small class="${ok ? "ok" : ""}">${!p ? "연결 끊김…" : ok ? "준비 완료" : "준비 중"}</small></div>`;
    }).join("");
    const meReady = Net.me && Net.me.ready === g.roundId;
    $("#intro-ready").disabled = meReady;
    if (meReady) $("#intro-ready").textContent = parts.length > 2 ? "다른 사람들을 기다리는 중…" : "상대를 기다리는 중…";
  }

  async function onReadyClick() {
    const btn = $("#intro-ready");
    btn.disabled = true;
    const def = duel.gameDef;

    if (def && def.input === "mic") {
      // ⚠️ 버튼 누른 바로 이 순간에 마이크를 요청해야 허용 팝업이 떠요
      const res = await Mic.request();
      const fallback = CONFIG.CALL.ALLOW_TOUCH_FALLBACK;
      if (res !== "granted") {
        $("#intro-sensor").textContent = (res === "denied" ? "마이크가 거부됐어요. " : "이 기기/주소에선 마이크를 못 써요. ")
          + (fallback ? "화면을 위아래로 문질러서 할게요." : "다시 눌러 주세요.");
        if (!fallback) { btn.disabled = false; return; }
      } else {
        $("#intro-sensor").textContent = "마이크 준비 완료 👌 조용한 곳에서 해요";
      }
      if (duel.practice) return runCountdown();
      if (duel.phase !== "intro") return;
      Net.ready();
      renderVs();
      return;
    }

    if (def && def.input === "camera") {
      const ok = await prepareCamera(btn);
      if (!ok) return;
      // 모델 불러오는 사이에 결투가 취소됐으면 멈춤
      if (!duel.practice && duel.phase !== "intro") return;
      if (duel.practice) return runCountdown();
      Net.ready();
      renderVs();
      return;
    }

    // ⚠️ iPhone: 버튼을 누른 바로 이 순간에 센서 권한을 물어봐야 해요
    const res = await Motion.request();
    const fallback = CONFIG.BUBBLE.ALLOW_TOUCH_FALLBACK;
    if (res === "denied" || res === "need-tap") {
      $("#intro-sensor").textContent = fallback
        ? "센서가 거부됐어요. 화면 문지르기로 할게요. (다시 켜려면 Safari를 완전히 껐다 켜 주세요)"
        : "센서를 허용해야 할 수 있어요. 다시 눌러 주세요.";
      if (!fallback) { btn.disabled = false; return; }
    } else if (res === "insecure" || res === "unsupported") {
      if (!fallback) { $("#intro-sensor").textContent = "이 기기/주소에선 센서를 못 써요."; btn.disabled = false; return; }
    } else {
      $("#intro-sensor").textContent = "센서 준비 완료 👌";
    }

    if (duel.practice) return runCountdown();
    Net.ready();
    renderVs();
  }

  // 카메라 켜기 + 동작 인식 모델 준비. 진행해도 되면 true
  async function prepareCamera(btn) {
    const note = $("#intro-sensor");
    const fb = camFallback(duel.gameDef);
    const fallback = fb.on;
    const label = btn.textContent;
    const res = await Cam.request(); // ⚠️ 버튼 누른 순간에 요청해야 허용 팝업이 떠요
    if (res !== "granted") {
      note.textContent = res === "denied" ? "카메라가 거부됐어요. " : "이 기기/주소에선 카메라를 못 써요. ";
      if (!fallback) { btn.disabled = false; return false; }
      note.textContent += fb.text;
      return true;
    }
    btn.textContent = "동작 인식 불러오는 중…";
    note.textContent = "처음엔 10초 정도 걸릴 수 있어요";
    try {
      await Cam.loadModel();
      Cam.startDetect(); // 미리 돌려 두면 게임 시작하자마자 인식돼요
      note.textContent = (duel.gameDef && duel.gameDef.camReadyNote) || "카메라 준비 완료 👌 폰을 세워 두고 상체가 다 보이게 한 걸음 뒤로!";
      btn.textContent = label;
      return true;
    } catch (err) {
      btn.textContent = label;
      note.textContent = "동작 인식을 못 불러왔어요 (인터넷 연결 확인). " + (fallback ? fb.text : "다시 눌러 주세요.");
      if (!fallback) { btn.disabled = false; return false; }
      return true;
    }
  }

  function onCancelClick() {
    if (duel.practice) return leaveDuel();
    Net.cancel();
    $("#intro-cancel").disabled = true;
    setTimeout(() => { $("#intro-cancel").disabled = false; }, 1500);
  }

  // ---------- 카운트다운 ----------
  function runCountdown() {
    showPanel("countdown");
    $(".countdown-sub").textContent = (duel.gameDef && duel.gameDef.countdownSub) || "폰을 꽉 쥐세요!";
    const el = $("#countdown-num");
    const step = CONFIG.COUNTDOWN_MS / 4;
    ["3", "2", "1", "시작!"].forEach((txt, i) => {
      duel.timers.push(setTimeout(() => {
        el.textContent = txt;
        el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
      }, i * step));
    });
    if (duel.practice) {
      duel.timers.push(setTimeout(() => startPlay(duel.gameDef, true), CONFIG.COUNTDOWN_MS));
    }
  }

  // ---------- 게임 ----------
  function destroyGame() {
    if (duel.game) { duel.game.destroy(); duel.game = null; }
    $("#game-stage").innerHTML = "";
  }

  function startPlay(def, practice) {
    showPanel("play");
    $("#judging").hidden = true;
    $("#hud-title").textContent = def.name;
    $("#hud-sub").textContent = def.sub || def.how;
    $("#hud-mode").hidden = true;
    $("#judging p").textContent = def.judging || "거품 세는 중…";
    const cam = def.input === "camera";

    const mod = def.module ? def.module() : null;
    if (!mod) { toast("아직 준비 중인 게임이에요"); return; }

    destroyGame();
    duel.game = mod.create($("#game-stage"), {
      onScore: () => renderHudScores(),
      onMode: (m) => {
        $("#hud-mode").hidden = m !== "touch";
        $("#hud-mode").textContent = "센서 신호 없음 · 화면을 문질러서 거품 만들기";
      },
      onHint: (t) => {
        $("#hud-mode").hidden = !t;
        $("#hud-mode").textContent = t;
      },
      color: colorOf(Net.myRole() || ROLES[0]),
      // 산책 게임: 같은 결투면 두 폰에 똑같은 장애물 길이 나오게
      seed: practice ? Date.now() : Net.game.roundId,
    });

    // 새로고침 후 이어 하기: 저장된 점수부터 시작
    if (!practice && Net.me && Net.me.scoreRound === Net.game.roundId && Net.me.score > 0) {
      duel.game.setScore(Net.me.score);
    }

    duel.playStart = practice ? Date.now() : Net.playStart();
    duel.finished = false;
    duel.game.start();

    // iPhone에서 새로고침했다면 센서를 다시 허락받아야 해요 → 화면 탭 요청
    // (카메라 게임도 새로고침하면 카메라를 다시 켜야 해요)
    const mic = def.input === "mic";
    const needTap = mic
      ? Mic.hasMic && window.isSecureContext && (Mic.lastResult === null || (Mic.lastResult === "granted" && !Mic.ready))
      : cam
      ? Cam.hasCamera && window.isSecureContext && Cam.lastResult === null
      : Motion.needsPermission && !Motion.granted && window.isSecureContext;
    $("#sensor-resume").textContent = mic ? "화면을 눌러 마이크 다시 켜기" : cam ? "화면을 눌러 카메라 다시 켜기" : "화면을 눌러 센서 다시 켜기";
    $("#sensor-resume").hidden = !needTap;

    renderHudScores();
    clearInterval(duel.loop);
    duel.loop = setInterval(() => playTick(practice), 100);
    playTick(practice);
  }

  function playTick(practice) {
    if (!duel.game) return;
    const left = CONFIG.PLAY_MS - (Date.now() - duel.playStart);
    $("#hud-timer").textContent = Math.max(0, Math.ceil(left / 1000));
    const s = duel.game.score();

    // 점수는 0.3초마다 한 번만 서버로 (너무 자주 보내면 느려져요)
    if (!practice && !duel.finished && s !== duel.lastSent && Date.now() - duel.lastSentAt > 300) {
      Net.reportScore(s);
      duel.lastSent = s;
      duel.lastSentAt = Date.now();
    }

    if (left <= 0 && !duel.finished) {
      duel.finished = true;
      duel.game.stop();
      $("#sensor-resume").hidden = true;
      if (practice) {
        clearInterval(duel.loop);
        return showPracticeResult(s);
      }
      Net.finish(s);
      $("#judging").hidden = false;
    }
  }

  function renderHudScores() {
    if (!duel.game) return;
    const mine = duel.game.score();
    if (duel.practice) {
      const c = colorOf(Net.myRole() || ROLES[0]);
      $("#hud-scores").innerHTML = `<span class="hud-score me" style="color:${c}">${pawSVG(c)}<b style="color:var(--ink)">${mine}</b></span>`;
      return;
    }
    const ps = Net.players();
    const my = Net.myRole();
    const round = Net.game.roundId;
    $("#hud-scores").innerHTML = (Net.game.participants || []).map((r) => {
      const isMe = r === my;
      const p = ps[r];
      const v = isMe ? mine : (p && p.scoreRound === round ? p.score : 0);
      return `<span class="hud-score ${isMe ? "me" : ""}" style="color:${colorOf(r)}">${pawSVG(colorOf(r))}<b style="color:var(--ink)">${nameOf(r)} ${v}</b></span>`;
    }).join("");
  }

  // ---------- 결과 ----------
  function showResult(r) {
    if (!r) return;
    clearTimers();
    if (duel.game) duel.game.stop();
    duel.resultFor = r.roundId;
    showPanel("result");

    if (!r.tie) Store.applyDuelResult(r.roundId, r.taskId, r.loser);
    const gdef = gameById(r.gameId) || {};
    const unit = gdef.unit || "개";
    const parts = r.participants || Object.keys(r.scores);
    const ranking = r.ranking || [...parts].sort((a, b) => r.scores[b] - r.scores[a]);
    const low = Math.min(...parts.map((k) => r.scores[k]));

    // 순위 막대: 1등부터, 꼴찌(들)는 빨간 글씨
    const max = Math.max(1, ...parts.map((k) => r.scores[k]));
    $("#result-scores").innerHTML = ranking.map((k, i) => `
      <div class="result-row ${r.scores[k] === low ? "last" : ""}"><span class="rank">${i + 1}</span><span>${nameOf(k)}</span>
      <div class="track"><i style="width:0;background:${colorOf(k)}" data-w="${(r.scores[k] / max) * 100}"></i></div>
      <span>${r.scores[k]}${unit}</span></div>`).join("");
    requestAnimationFrame(() => requestAnimationFrame(() => {
      $$("#result-scores i").forEach((i) => { i.style.width = i.dataset.w + "%"; });
    }));

    const me = Net.myRole();
    if (r.tie) {
      const tied = r.tied && r.tied.length ? r.tied : parts;
      const everyone = tied.length === parts.length;
      $("#result-kicker").textContent = everyone ? (gdef.tieText || "점수가 똑같아요!") : `꼴찌가 ${tied.length}명이에요!`;
      $("#result-paw").innerHTML = `<div class="paw-stack">${tied.map((k) => pawSVG(colorOf(k))).join("")}</div>`;
      $("#result-name").textContent = Net.names(tied);
      $("#result-name").style.color = "var(--ink)";
      $("#result-line").textContent = everyone ? "한 판 더 해야겠는데요?" : "꼴찌끼리 한 판 더!";
      // 재대결 버튼은 꼴찌 동점자 폰에만
      $("#result-again").hidden = !tied.includes(me);
      $("#result-again").textContent = everyone ? "다시 한 판" : "꼴찌끼리 한 판 더";
    } else {
      const loser = r.loser;
      const mine = me === loser;
      $("#result-kicker").textContent = "오늘의 희생양은…";
      $("#result-paw").innerHTML = pawSVG(colorOf(loser));
      $("#result-name").textContent = nameOf(loser) + "!";
      $("#result-name").style.color = textColorOf(loser);
      $("#result-line").textContent = `오늘 ${eunNeun(r.taskTitle)} ${nameOf(loser)} 담당!${mine ? " 🫠" : " 🎉"}`;
      $("#result-again").hidden = true;
    }
    $("#result-ok").textContent = "확인";
  }

  function showPracticeResult(score) {
    showPanel("result");
    duel.resultFor = "practice";
    const r = Net.myRole() || ROLES[0];
    $("#result-kicker").textContent = "연습 기록";
    $("#result-paw").innerHTML = pawSVG(colorOf(r));
    const def = duel.gameDef || {};
    $("#result-name").textContent = `${def.scoreLabel || ""} ${score}${def.unit || "개"}`;
    $("#result-name").style.color = textColorOf(r);
    $("#result-line").textContent = def.practiceLine || "";
    $("#result-scores").innerHTML = "";
    $("#result-again").hidden = false;
  }

  function onResultOk() {
    if (!duel.practice) Net.ack();
    leaveDuel();
  }

  function onAgain() {
    if (duel.practice) return startPractice(duel.gameDef ? duel.gameDef.id : "bubble");
    // 동점 → 꼴찌 동점자끼리 같은 일로 다시 결투 신청
    const r = Net.game && (Net.game.result || Net.game.lastResult);
    Net.ack();
    leaveDuel();
    if (r) setTimeout(() => {
      const who = r.tied && r.tied.length ? r.tied : (r.participants || []);
      const res = Net.requestDuel(r.taskId, r.taskTitle, who);
      toast(res.ok ? "재대결 신청!" : res.reason);
    }, 600);
  }

  // ---------- 혼자 연습 (서버 없이) ----------
  function startPractice(gameId = "bubble") {
    clearTimers();
    destroyGame();
    duel.practice = true;
    duel.round = "practice";
    duel.resultFor = null;
    duel.gameDef = gameById(gameId);
    showScreen("duel");
    $$("[data-fill=task]").forEach((el) => { el.textContent = "혼자 연습"; });
    showIntro(duel.gameDef, true);
  }

  // ---------- iPhone 새로고침 후 센서 다시 켜기 ----------
  async function onSensorResume() {
    $("#sensor-resume").hidden = true;
    if (duel.gameDef && duel.gameDef.input === "mic") {
      const res = await Mic.request();
      if (res !== "granted") toast("마이크를 못 켰어요 · 화면을 위아래로 문질러서 해요");
      return;
    }
    if (duel.gameDef && duel.gameDef.input === "camera") {
      const res = await Cam.request();
      const fbText = camFallback(duel.gameDef).text;
      if (res !== "granted") return toast("카메라를 못 켰어요 · " + fbText);
      toast("동작 인식 불러오는 중…");
      try { await Cam.loadModel(); Cam.startDetect(); }
      catch (e) { toast("동작 인식을 못 불러왔어요 · " + fbText); }
      return;
    }
    const res = await Motion.request();
    if (res !== "granted") toast("센서를 못 켰어요 · 화면을 문질러서 계속해요");
  }

  // ======================================================
  //  시작!
  // ======================================================
  // ---------- 연결이 끊겼으면 자동으로 다시 연결 ----------
  // 폰에서 앱을 뒤로 보냈다가(화면 끄기·다른 앱) 돌아오면 서버 연결이 끊겨 있을 때가 많아요.
  // 끊긴 채로 두면: 내가 체크한 건 이 폰에만 남고, 다른 사람 체크도 안 들어와요.
  // p5.party는 한 페이지에서 한 번만 연결할 수 있어서, 끊겼으면 페이지를 새로 불러 다시 연결해요.
  // (이 폰에 저장된 기록은 다시 연결되는 순간 서버로 보내지고, 다른 사람 기록도 받아 와요)
  function autoReconnect() {
    if (screen === "duel") return;                       // 결투 중엔 건드리지 않기
    if (document.hidden || navigator.onLine === false) return;
    if (!Net.savedRoom || !Net.savedRole) return;        // 아직 방에 안 들어감
    const dead = Net.status === "failed" || (Net.status === "online" && !Net.connectionOk);
    if (!dead) return;
    // 서버가 아예 안 될 때 새로고침만 계속하지 않게: 30초에 한 번까지만
    let last = 0;
    try { last = Number(sessionStorage.getItem("seojin_autoreload") || 0); } catch (e) { /* 무시 */ }
    if (Date.now() - last < 30000) return;
    try { sessionStorage.setItem("seojin_autoreload", String(Date.now())); } catch (e) { /* 무시 */ }
    location.reload();
  }

  function init() {
    // config.js의 사람별 색을 CSS에도 전달
    ROLES.forEach((r) => document.documentElement.style.setProperty("--p-" + r, colorOf(r)));

    // 처음 설정
    $("#room-random").onclick = () => { $("#room-input").value = randomRoom(); };
    $("#room-join").onclick = joinRoom;
    $("#room-input").addEventListener("keydown", (e) => { if (e.key === "Enter") joinRoom(); });
    $("#role-row").onclick = (e) => { const b = e.target.closest("[data-role]"); if (b && !b.disabled) pickRole(b.dataset.role); };
    $$(".practice-links [data-practice]").forEach((b) => { b.onclick = () => startPractice(b.dataset.practice); });

    // 메인
    $("#today-card").onclick = () => openLog();
    $("#daily-list").onclick = (e) => { const b = e.target.closest("[data-task]"); if (b) openTaskSheet(b.dataset.task); };
    $("#since-grid").onclick = (e) => { const b = e.target.closest("[data-task]"); if (b) openTaskSheet(b.dataset.task); };
    $("#upcoming").onclick = () => { const id = $("#upcoming").dataset.task; if (id) openTaskSheet(id); };
    $("#add-task").onclick = openAddSheet;
    $("#room-bar").onclick = openRoomSheet;

    // 기록
    $("#log-back").onclick = goMain;
    $("#screen-log").addEventListener("click", onLogClick);

    // 팝업 공통
    $("#sheet-backdrop").onclick = closeSheet;
    $("#sheet").addEventListener("click", (e) => { if (e.target.closest("[data-sheet=close]")) closeSheet(); });

    // 결투
    $("#intro-ready").onclick = onReadyClick;
    $("#intro-cancel").onclick = onCancelClick;
    $("#result-ok").onclick = onResultOk;
    $("#result-again").onclick = onAgain;
    $("#sensor-resume").onclick = onSensorResume;

    Net.onChange(onNetChange);

    // 돌봄 기록이 바뀌면(다른 폰에서 체크/취소/추가) 화면 다시 그리기
    Store.onChange((added) => {
      refresh();
      // 방금(2분 안) 다른 폰에서 체크한 게 있으면 알림
      const r = added[added.length - 1];
      const t = r && Store.task(r.taskId);
      if (t && Date.now() - r.at < 120000 && (screen === "main" || screen === "log")) toast(`${Net.iga(r.by)} ${t.title} 완료!`);
    });

    // 날짜가 바뀌거나 '며칠 전' 숫자가 바뀌도록 1분마다 다시 그리기
    setInterval(() => { if (screen === "main") renderMain(); }, 60000);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      refresh();
      // 돌아온 직후엔 핑이 한 번 오갈 시간(약 4초)을 주고, 그래도 끊겨 있으면 다시 연결
      setTimeout(autoReconnect, 4500);
    });
    // iPhone: 다른 화면에 갔다가 '뒤로'로 돌아오면 예전 페이지가 그대로 나오는데, 이때 연결은 이미 끊겨 있어요
    window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
    // 와이파이/데이터가 다시 켜지면
    window.addEventListener("online", () => setTimeout(autoReconnect, 3000));
    // 화면을 보고 있는 동안에도 5초마다 확인
    setInterval(autoReconnect, 5000);

    // 예전에 들어간 방이 있으면 바로 메인 → 뒤에서 연결
    // (서버가 안 돼도 돌봄 체크는 이 폰에서 계속 쓸 수 있어요)
    const room = Net.savedRoom;
    if (room && Net.savedRole && ROLES.includes(Net.savedRole)) {
      goMain();
      Net.connect(room).then(() => renderMain());
    } else {
      showSetup();
    }
  }

  return { init, openRoomSheet, toast };
})();

App.init();
