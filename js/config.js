/* =========================================================
   config.js — 바꾸고 싶은 값은 거의 다 여기 있어요
   (색, 이름, 시간, 서버 주소, 기본 돌봄 목록)
   ========================================================= */

const CONFIG = {
  // ---------- 사람 (4명) ----------
  // key(seoyoung / seoin / mom / dad)는 코드 안에서 쓰는 이름이라 바꾸지 마세요.
  //   (예전 기록이 seoyoung / seoin 으로 저장돼 있어서 그대로 써요)
  // name, color만 바꾸면 화면 전체에 반영돼요. 순서 = 화면에 나오는 순서.
  PLAYERS: {
    seoyoung: { name: "큰누나",   color: "#ffa269" },
    seoin:    { name: "작은누나", color: "#eb5555" },
    mom:      { name: "엄마",     color: "#ffd462" },
    dad:      { name: "아빠",     color: "#350505" },
  },

  // ---------- 돌봄 기록 서버 (Firebase Realtime Database) ----------
  // Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹)의 firebaseConfig를 그대로 붙여 넣어요.
  // 비워 두면(null) 예전처럼 p5.party 데모 서버로 기록을 주고받아요.
  // 결투(미니게임)는 어느 쪽이든 p5.party로 해요.
  FIREBASE: {
    apiKey: "AIzaSyARM1lRUzTBbETt8wbSwwQrbi7dkqvPdvs",
    authDomain: "seojin-care.firebaseapp.com",
    databaseURL: "https://seojin-care-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "seojin-care",
    storageBucket: "seojin-care.firebasestorage.app",
    messagingSenderId: "953224427618",
    appId: "1:953224427618:web:9643def0eb91ce602df93b",
  },

  // ---------- 멀티플레이 서버 ----------
  // p5.party 공개 데모 서버 (프로토타입용 — 서버가 재시작되면 방 데이터는 사라져요)
  SERVER_URL: "wss://demoserver.p5party.org",
  // 앱 이름은 서버 전체에서 겹치면 안 돼요. 다른 사람과 겹치지 않게 고유하게!
  APP_NAME: "choiseoyoung_seojin_care_v1",
  // 같은 방 코드를 입력한 두 폰끼리만 연결돼요.
  DEFAULT_ROOM: "",

  // ---------- 시간 (밀리초: 1000 = 1초) ----------
  CONNECT_TIMEOUT_MS: 10000,      // 서버 연결을 이만큼 기다려도 안 되면 '연결 실패'
  ROULETTE_MS: 3200,              // '오늘의 대결은…' 룰렛이 도는 시간
  COUNTDOWN_MS: 3600,             // 3, 2, 1, 시작!
  PLAY_MS: 20000,                 // 게임 한 판 길이 (20초)
  JUDGE_GRACE_MS: 8000,           // 게임이 끝나고 상대 점수를 기다려 주는 최대 시간
  DISCONNECT_GRACE_MS: 12000,     // 상대가 끊겨도 이 시간 안에 돌아오면 게임 계속 (새로고침 대비)
  STALE_MS: 9000,                 // 상대 신호(beat)가 이 시간 동안 안 오면 '나간 것'으로 판단
  BEAT_MS: 2000,                  // 내가 '살아 있어요' 신호를 보내는 간격

  // ---------- 거품내기 ----------
  BUBBLE: {
    SHAKE_THRESHOLD: 4,   // 이 값보다 약한 흔들림은 무시 (숫자↑ = 세게 흔들어야 함)
    ENERGY_PER_BUBBLE: 28,// 흔들림 에너지가 이만큼 모이면 거품 1개 (숫자↓ = 거품이 잘 생김)
    MAX_ENERGY_PER_SEC: 600, // 1초에 얻을 수 있는 최대 에너지 (폰을 미친 듯이 흔들어도 상한)
    MAX_VISIBLE: 140,     // 화면에 동시에 떠 있는 거품 최대 개수 (넘으면 오래된 것부터 터짐)
    // 센서가 없는 기기(PC 등)에서 화면 문지르기로 대신 플레이할 수 있게 할지
    ALLOW_TOUCH_FALLBACK: true,
    COLORS: {
      stroke: "#9fc6f5",
      center: "#8fc5fb",
      edgeBlue: "#e6f0fb",
      edgePink: "#f3e3f5",
    },
  },

  // ---------- 지니 잡기 (카메라) ----------
  JINI: {
    // 판단 기준은 '어깨너비'의 몇 배인지 → 카메라에서 가깝든 멀든 똑같이 동작해요
    OPEN_RATIO: 0.9,       // 두 손목 사이가 어깨너비의 이 배수보다 멀면 '손 벌림' (박수 치기 전 손 간격, 숫자↑ = 더 크게 벌려야 함)
    ELBOW_OPEN_RATIO: 1.6, // 손목이 화면 밖일 때 팔꿈치 사이로 판단하는 기준
    CLOSE_RATIO: 0.45,     // 이 배수보다 가까워지면 '짝!' → 포획 시도 (숫자↑ = 덜 붙여도 됨)
    PALM_REACH: 0.3,       // 손 위치 = 손바닥 가운데: 손목에서 팔 방향(팔꿈치→손목)으로 아래팔 길이의 이만큼 더 나간 곳
    CATCH_RADIUS: 1.5,     // 지니 크기의 몇 배 안에서 오므려야 잡히는지 (숫자↑ = 쉬워짐)
    COOLDOWN_MS: 350,      // 한 번 오므린 뒤 다음 시도까지 최소 간격
    MIN_CONFIDENCE: 0.2,   // 이보다 확신이 낮은 관절은 무시 (0~1, 숫자↓ = 흐릿해도 인정)
    SHOW_SKELETON: false,  // 몸 뼈대 · 얼굴 점 · 인식 정보 표시 (확인용) — 보려면 true (주소 뒤 ?debug 로도 켜져요)
    // 동작 인식 계산 장치: "auto"(기기에 맞게 자동) / "webgl" / "webgpu" / "cpu"
    BACKEND: "auto",   // 인식된 관절(뼈대)을 화면에 표시 — 잘 되면 false로 꺼도 돼요
    SIZE: 64,              // 지니 반지름 (412px 폭 기준)
    SPEED: 3.0,            // 처음 속도
    SPEED_UP: 0.35,        // 한 번 잡힐 때마다 빨라지는 정도
    MAX_SPEED: 8.5,        // 최고 속도
    PAUSE_CHANCE: 0.2,     // 방향 바꿀 때 잠깐 멈칫할 확률 (잡을 기회)
    DASH_CHANCE: 0.22,     // 방향 바꿀 때 우다다 돌진할 확률
    // 카메라가 없는 기기에서 지니를 직접 눌러서 잡을 수 있게 할지
    ALLOW_TOUCH_FALLBACK: true,
    // 지니 사진 (assets/jini_run0~4.png = 달리기, jini_caught0~1.png = 잡힘)
    RUN_FRAME_MS: 80,      // 달리기 사진 한 장을 보여 주는 시간 (숫자↓ = 다리가 빨리 움직임)
    PHOTO_FACES_LEFT: true,// 달리기 사진 속 지니가 왼쪽을 보고 있으면 true → 오른쪽으로 갈 때 뒤집어요
    PHOTO_SIZE: 2.7,       // 사진 가로 크기 = 지니 반지름(SIZE)의 몇 배
    CAUGHT_MS: 1000,       // 잡힌 사진을 보여 주는 시간
    COLORS: {
      body: "#fffdf8",
      line: "#e3d3c0",
      ear: "#e9d9c4",
      net: "#ffd462",
    },
  },

  // ---------- 지니 부르기 (마이크 · 음 높이) ----------
  CALL: {
    // 가사와 멜로디 (음 하나당 글자 하나). 숫자는 MIDI 번호: 60 = 도(C4), 62 = 레, 64 = 미, 65 = 파, 67 = 솔, 69 = 라
    // 한 옥타브(12) 안에서만 쓰세요. 몇 옥타브로 부르든 같은 음이면 인정돼요 (낮은 목소리도 OK).
    LYRICS: ["아", "이", "구", "예", "뻐", "우", "리", "서", "진", "이"],
    NOTES:  [67,   69,   65,   60,   59,   62,   64,   67,   67,   67],
    PERFECT_CENTS: 50,   // 이 안이면 '딱 맞음' (100센트 = 반음 하나) — 초록 칸
    OK_CENTS: 300,       // 이 밖이면 점수 0 — 노란 칸 (숫자↑ = 쉬워짐)
    HOLD_SEC: 0.5,       // 이만큼 맞게 소리 내면 다음 글자로 (숫자↓ = 빨리 넘어감)
    NOTE_TIMEOUT_SEC: 4, // 한 글자에서 이만큼 못 맞추면 0점으로 넘어가요
    MIN_VOLUME: 0.012,   // 이보다 작은 소리는 무시 (시끄러운 곳이면 올리기)
    // 지니 사진 반응 (assets/call_face0~2.png, call_tail.png)
    SMILE_FULL_SCORE: 600, // 점수가 이만큼 쌓이면 가장 신남 (숫자↓ = 빨리 활짝 웃음)
    SCORE_WEIGHT: 0.75,    // 기분에서 '쌓인 점수'가 차지하는 비율 (나머지는 지금 음이 얼마나 맞는지)
    FACE_STEPS: [0.35, 0.7], // 기분이 이 값을 넘을 때마다 안 웃음 → 살짝 → 활짝
    TAIL_PIVOT: [0.704, 0.324], // 꼬리 뿌리 위치 (사진 칸 가로·세로 비율). Figma '코드용 사진'에서 잰 값
    // 마이크가 없는 기기에서 화면을 위아래로 문질러 음 높이를 대신할 수 있게 할지
    ALLOW_TOUCH_FALLBACK: true,
    COLORS: {
      bar: "#fffdf8",
      ok: "#fff38a",       // 노란 칸 (괜찮음)
      perfect: "#8ff07a",  // 초록 칸 (딱 맞음)
      line: "#1a1a1a",     // 내 목소리 선
      ear: "#f2c896",
      tongue: "#ff8a8a",
      tail: ["#f7e0c3", "#f2cfa4", "#eec08c"],
    },
  },

  // ---------- 서진이 산책시키기 (카메라 · 몸 기울이기) ----------
  WALK: {
    // 몸 기울기 (도): 세로로 똑바로 서 있으면 0°
    MAX_LEAN_DEG: 16,     // 이만큼 기울이면 길 끝까지 (숫자↓ = 조금만 기울여도 끝까지)
    DEADZONE_DEG: 3,      // 이보다 작게 기울면 가운데 (서 있을 때 흔들림 무시)
    SHOULDER_GAIN: 1.3,   // 엉덩이가 안 보여서 '어깨선'으로 잴 때 보정 (어깨선은 덜 기울어져 보여서)
    FOLLOW: 0.14,         // 지니가 목표 위치를 따라가는 빠르기 (0~1, 숫자↑ = 반응 빠름)
    MIN_CONFIDENCE: 0.25, // 이보다 확신이 낮은 관절은 무시
    SHOW_SKELETON: false, // 어깨선·몸통선과 인식 정보(기울기 각도) 표시 (확인용) — 보려면 true

    // 속도와 장애물 (m = 점수 단위)
    START_SPEED: 3.0,     // 처음 속도 (m/초). 부딪히면 이 속도로 돌아가요
    SPEED_UP: 0.18,       // 안 부딪히면 1초마다 이만큼 빨라짐
    MAX_SPEED: 5.5,       // 최고 속도
    PX_PER_M: 100,        // 1m가 화면에서 몇 px인지 (412px 폭 기준) — 숫자↑ = 장애물이 빨리 내려옴
    FIRST_GAP_M: 4,       // 시작하고 첫 장애물까지 거리
    GAP_M: [3.4, 5.4],    // 장애물 사이 거리 (최소, 최대) — 숫자↓ = 장애물이 촘촘
    PAIR_CHANCE: 0.3,     // 장애물이 두 개 나란히 나올 확률 (틈으로 빠져나가기)
    WEIGHTS: { poop: 3, trash: 2.5, chicken: 2, bush: 2 }, // 장애물이 나오는 비율
    STUN_SEC: { poop: 1.1, trash: 1.0, chicken: 1.6, bush: 0.8 }, // 부딪혔을 때 멈추는 시간 (치킨은 먹느라 오래)
    HIT_FORGIVE: 0.72,    // 부딪힘 판정 크기 (숫자↓ = 살짝 스쳐도 안 부딪힘 = 쉬움)
    DOG_SCALE: 0.78,      // 지니 크기 (Figma = 1)
    // 지니 사진 (assets/walk_jini.png, 위에서 본 산책 뒷모습 + 목줄). 없으면 그림으로 그려요
    PHOTO_HEIGHT: 280,    // 사진 높이 (지니 크기 1 기준 px). 숫자↑ = 사진이 커짐 (부딪힘 판정은 그대로)
    PHOTO_ANCHOR: [0.5, 0.027], // 사진에서 머리 꼭대기 위치 (가로·세로 비율) → 그림 지니 머리 꼭대기에 맞춰요
    // 장애물 도트 (assets/walk_poop0~1 · walk_trash · walk_chicken · walk_bush.png, 32×32)
    // 숫자 = 도트 한 칸을 몇 px로 그릴지 (412px 폭 기준). 숫자↑ = 장애물 그림이 커짐 (부딪힘 판정 크기는 그대로)
    PIXEL_SCALE: { poop: 3.2, trash: 5.8, chicken: 5.2, bush: 7.2 },
    POOP_FRAME_MS: 350,   // 똥 김 모락모락: 두 장을 번갈아 보여 주는 간격

    // 카메라가 없는 기기에서 화면을 좌우로 밀어 조종할 수 있게 할지
    ALLOW_TOUCH_FALLBACK: true,
    COLORS: {             // Figma '미니게임2 _ 서진이 산책시키기'에서 가져온 색
      bg: "#fff7e2",
      panel: "#fffaed",
      videoVeil: "rgba(255,250,237,0.78)", // 카메라 영상 위 막 (숫자↓ = 내 모습이 더 잘 보임)
      grass: "rgba(203,255,203,0.55)",
      body: "#ffffff",
      ear: "#f4c797",     // 귀 · 꼬리
      paw: "#f6ece0",
      poop: "#7e4d4d",
      trash: "#a2a2a2",
      trashTie: "#c6c6c6",
      chicken: "#ffc384",
      bush: "#cbffcb",
      ink: "#350505",
    },
  },

  // ---------- 기본 돌봄 목록 ----------
  // type: "daily"(매일) / "since"(며칠전 — 며칠 전에 했는지만 보여 줘요)
  //       앱에서 추가하면 "once"(한 번만 — 정한 날 하루)도 생겨요
  // time: 매일 할 일 옆에 같이 보여줄 시간 (없으면 "")
  // multi: true면 하루에 여러 번 체크할 수 있어요 (매일 할 일만. 며칠전 일은 원래 여러 번 돼요)
  // say: 버튼에 적히는 짧은 말 / ask: 팝업·기록에 나오는 지니 말투 (없으면 title을 그대로 써요)
  DEFAULT_TASKS: [
    { id: "breakfast", title: "아침밥주기", type: "daily", say: "아침밥!", ask: "아침밥 줘!", nag: "빨리 아침밥 줘!!" },
    { id: "dinner",    title: "저녁밥주기", type: "daily", say: "저녁밥!", ask: "저녁밥 줘!", nag: "빨리 저녁밥 줘!!" },
    { id: "medicine",  title: "약주기",     type: "daily", say: "약!",     ask: "약 챙겨줘!", nag: "빨리 약줘!!" },
    { id: "walk",      title: "산책하기",   type: "daily", multi: true, say: "산책!", ask: "산책 가자!", nag: "빨리 산책 가자!!" }, // multi: 하루에 여러 번
    { id: "grooming",  title: "위생미용",   type: "since", say: "미용",   ask: "미용해줘" },
    { id: "pad",       title: "배변판갈기", type: "since", say: "배변판", ask: "배변판 갈아줘" },
    { id: "nails",     title: "발톱깎기",   type: "since", say: "발톱",   ask: "발톱 깎아줘" },
    { id: "hospital",  title: "병원가기",   type: "since", say: "병원",   ask: "병원 가자" },
    { id: "bath",      title: "목욕시키기", type: "since", say: "목욕",   ask: "목욕하자" },
  ],

  // 매일 버튼 색 (순서대로 돌아가며 써요). 가족 색(주황·빨강·노랑·갈색)과 안 겹치게 골랐어요
  // [윗면, 옆면]
  KEY_COLORS: [
    ["#46B6F6", "#2479C4"], // 하늘
    ["#3DCFAF", "#1C8E76"], // 민트
    ["#FF7DB5", "#CC4686"], // 핑크
    ["#9CD94A", "#5E9A22"], // 라임
    ["#8F8CF6", "#5A55C4"], // 라벤더 (5번째부터)
  ],
};
