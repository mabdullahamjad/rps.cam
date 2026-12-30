// rps.cam: webcam rock paper scissors.
// Hand detection uses MediaPipe's Gesture Recognizer, with a landmark-based
// fallback for when the model's label isn't confident (e.g. back of hand).

let GestureRecognizer, FilesetResolver, DrawingUtils;

// Config
const CONFIRM_FRAMES = 5;   // frames a sign must stay stable before it counts
const TARGET_WINS = 3;      // round wins needed to take the match
const WASM_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

const AUTO_LOCK_SECONDS = 3; // hold a sign this long to lock it in (0 turns auto lock off)
const NEXT_ROUND_DELAY = 3; // seconds before the next round starts on its own
const SMART_CHANCE = 0.7;   // how often Smart CPU uses its prediction (otherwise random)
const SMART_MIN_ROUNDS = 2; // rounds of history needed before it starts predicting

const HINT_PLAY = AUTO_LOCK_SECONDS > 0
  ? `Hold a sign for ${AUTO_LOCK_SECONDS} seconds, or press Space`
  : "Press Space or click Lock in";

const MOVES = ["Rock", "Paper", "Scissors"];
const BEATS = { Rock: "Scissors", Scissors: "Paper", Paper: "Rock" };
const REASONS = {
  "Rock-Scissors": "Rock crushes scissors",
  "Scissors-Paper": "Scissors cut paper",
  "Paper-Rock": "Paper covers rock",
};

// MediaPipe category -> move (anything else is ignored)
const MP_MAP = { Closed_Fist: "Rock", Open_Palm: "Paper", Victory: "Scissors" };

const IMG = {
  Rock: "assets/rock.png",
  Paper: "assets/paper.png",
  Scissors: "assets/scissors.png",
  Mystery: "assets/mystery.png",
};

// Tab icon for each detected sign
const FAVICONS = {
  Rock: "assets/rock.png",
  Paper: "assets/paper.png",
  Scissors: "assets/scissors.png",
  None: "assets/rock.png",
};

// DOM
const $ = id => document.getElementById(id);

const videoEl = $("video");
const camBody = $("cam-body");
const handTimer = $("hand-timer");
const debugCanvas = $("debug-canvas");
const camOverlay = $("cam-overlay");
const lockedOverlay = $("locked-overlay");
const lockedImg = $("locked-img");
const lockedName = $("locked-name");
const detectedLabel = $("detected-label");
const favicon = $("favicon");

const youScoreEl = $("you-score");
const youStarsEl = $("you-stars");
const cpuScoreEl = $("cpu-score");
const cpuStarsEl = $("cpu-stars");

const cpuImg = $("cpu-img");
const cpuEmoji = $("cpu-emoji");
const cpuMoveName = $("cpu-move-name");
const cpuStatus = $("cpu-status");
const cpuFlip = $("cpu-flip");

const resultBox = $("result-box");
const resultTitle = $("result-title");
const resultSub = $("result-sub");
const roundLabel = $("round-label");
const hintText = $("hint-text");

const btnLock = $("btn-lock");
const btnNext = $("btn-next");
const btnReplay = $("btn-replay");
const btnHelp = $("btn-help");
const helpDialog = $("help-dialog");
const debugToggle = $("debug-toggle");
const smartToggle = $("smart-toggle");
const debugPanel = $("debug-panel");

const dFps = $("d-fps");
const dRaw = $("d-raw");
const dOut = $("d-out");
const dConf = $("d-conf");

// State
let recognizer = null;
let drawUtils = null;
let camReady = false;
let lastTime = -1;
let confirmed = "None";   // the sign currently shown to the player
const history = [];       // recent raw detections, used for smoothing

const playerCounts = { Rock: 0, Paper: 0, Scissors: 0 };  // what the player has locked in so far

let playerScore = 0;
let cpuScore = 0;
let round = 1;
let phase = "INIT";       // INIT | PLAY | DONE_ROUND | DONE_MATCH
let nextTimer = null;     // interval for the automatic next-round countdown
let autoTimer = null;     // interval for the auto lock-in countdown
let autoSign = null;      // the sign the auto lock-in countdown is running for

let fpsCount = 0;
let fpsLast = performance.now();

// Landmark classifier: a finger counts as extended when the angle at its
// middle joint is nearly straight. This works for palm or back of hand.

function angleAt(lm, a, b, c) {
  const v1 = { x: lm[a].x - lm[b].x, y: lm[a].y - lm[b].y, z: (lm[a].z || 0) - (lm[b].z || 0) };
  const v2 = { x: lm[c].x - lm[b].x, y: lm[c].y - lm[b].y, z: (lm[c].z || 0) - (lm[b].z || 0) };
  const m1 = Math.hypot(v1.x, v1.y, v1.z);
  const m2 = Math.hypot(v2.x, v2.y, v2.z);
  if (m1 < 1e-6 || m2 < 1e-6) return 0;
  const cos = (v1.x * v2.x + v1.y * v2.y + v1.z * v2.z) / (m1 * m2);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * (180 / Math.PI);
}

// [MCP, PIP, TIP] landmark indices for index, middle, ring, pinky
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];

function landmarkGesture(lm) {
  if (!lm || lm.length < 21) return "None";
  const ext = FINGERS.map(([a, b, c]) => angleAt(lm, a, b, c) > 150);
  const count = ext.filter(Boolean).length;
  if (count === 0) return "Rock";
  if (count >= 3) return "Paper";
  if (ext[0] && ext[1] && !ext[2] && !ext[3]) return "Scissors";
  return "None";
}

// Trust MediaPipe when it's confident, otherwise fall back to the landmarks.
function resolve(mpCategory, mpScore, lm) {
  const mpMove = MP_MAP[mpCategory];
  if (mpMove && mpScore >= 0.6) return mpMove;
  const lmMove = landmarkGesture(lm);
  if (lmMove !== "None") return lmMove;
  return mpMove || "None";
}

// Setup
async function boot() {
  showOverlay("Loading hand model...");
  try {
    ({ GestureRecognizer, FilesetResolver, DrawingUtils } = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14"));
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
    recognizer = await GestureRecognizer.createFromOptions(vision, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
      runningMode: "VIDEO",
      numHands: 1,
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
    });
    if (debugCanvas) drawUtils = new DrawingUtils(debugCanvas.getContext("2d"));
    await startCam();
  } catch (e) {
    console.error(e);
    showOverlay("Could not load the hand model. Check your connection and reload.", true);
  }
}

async function startCam() {
  showOverlay("Requesting camera...");
  if (!navigator.mediaDevices?.getUserMedia) {
    return showOverlay("This browser doesn't support webcam access. Try Chrome or Firefox.", true);
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      audio: false,
    });
    videoEl.srcObject = stream;
    await new Promise((resolve, reject) => {
      videoEl.onloadedmetadata = resolve;
      videoEl.onerror = reject;
    });
    await videoEl.play();
    camReady = true;
    camOverlay.classList.add("hidden");
    if (debugCanvas) {
      debugCanvas.width = videoEl.videoWidth || 640;
      debugCanvas.height = videoEl.videoHeight || 480;
    }
    setPhase("PLAY");
    requestAnimationFrame(loop);
  } catch (e) {
    const messages = {
      NotAllowedError: "Camera access was denied. Allow it in the address bar and retry.",
      PermissionDeniedError: "Camera access was denied. Allow it in your browser settings.",
      NotFoundError: "No webcam found. Plug one in and retry.",
      NotReadableError: "The camera is in use by another app. Close it and retry.",
    };
    showOverlay(messages[e.name] || `Camera error: ${e.message}`, true);
  }
}

function showOverlay(text, isError = false) {
  camOverlay.classList.remove("hidden");
  if (isError) {
    camOverlay.innerHTML = `
      <div class="cam-error-title">Camera error</div>
      <div class="cam-error-text">${text}</div>
      <button id="retry-btn" class="btn-sm">Retry</button>
    `;
    $("retry-btn").addEventListener("click", boot);
  } else {
    camOverlay.innerHTML = `<div class="spinner"></div><span>${text}</span>`;
  }
}

// Detection loop
function loop() {
  requestAnimationFrame(loop);

  fpsCount++;
  const now = performance.now();
  if (now - fpsLast >= 1000) {
    if (dFps) dFps.textContent = fpsCount;
    fpsCount = 0;
    fpsLast = now;
  }

  if (!camReady || !recognizer || videoEl.readyState < 2) return;
  if (videoEl.currentTime === lastTime) return;
  lastTime = videoEl.currentTime;

  const result = recognizer.recognizeForVideo(videoEl, now);

  let mpCat = "None";
  let mpScore = 0;
  if (result.gestures?.[0]?.[0]) {
    mpCat = result.gestures[0][0].categoryName;
    mpScore = result.gestures[0][0].score;
  }

  const lm = result.landmarks?.[0] ?? null;
  const raw = resolve(mpCat, mpScore, lm);

  // Only accept a sign once it has been the same for several frames in a row
  history.push(raw);
  if (history.length > CONFIRM_FRAMES) history.shift();
  const stable = history.length === CONFIRM_FRAMES && history.every(s => s === raw);

  if (stable && raw !== confirmed) {
    confirmed = raw;
    if (phase === "PLAY") {
      updateDetectedUI(confirmed);
      syncAutoLock();
    }
  }

  if (autoSign && lm) positionHandTimer(lm);

  if (debugToggle.checked) {
    if (dRaw) dRaw.textContent = `${mpCat} -> ${raw}`;
    if (dOut) dOut.textContent = confirmed;
    if (dConf) dConf.textContent = `${Math.round(mpScore * 100)}%`;

    if (debugCanvas && lm && drawUtils) {
      const ctx = debugCanvas.getContext("2d");
      ctx.clearRect(0, 0, debugCanvas.width, debugCanvas.height);
      drawUtils.drawConnectors(lm, GestureRecognizer.HAND_CONNECTIONS,
        { color: "#5aa9a4", lineWidth: 3 });
      drawUtils.drawLandmarks(lm, { color: "#c4a15a", lineWidth: 2, radius: 4 });
    }
  }
}

// UI helpers
function setFavicon(sign) {
  const next = FAVICONS[sign] || FAVICONS.None;
  if (!favicon.href.endsWith(next)) favicon.href = next;
}

function updateDetectedUI(sign) {
  if (sign === "None") {
    detectedLabel.textContent = "Detected: none";
    detectedLabel.style.color = "";
  } else {
    detectedLabel.textContent = `Detected: ${sign}`;
    detectedLabel.style.color = "var(--accent)";
  }
  setFavicon(sign);
}

function setCpuCard(move) {
  cpuMoveName.textContent = move === "Mystery" ? "???" : move;
  cpuImg.src = IMG[move] || IMG.Mystery;
  cpuImg.hidden = false;
  cpuEmoji.hidden = true;
}

function stars(count, max) {
  return Array.from({ length: max }, (_, i) => (i < count ? "★" : "☆")).join("");
}

function updateBoard() {
  youScoreEl.textContent = playerScore;
  cpuScoreEl.textContent = cpuScore;
  youStarsEl.textContent = stars(playerScore, TARGET_WINS);
  cpuStarsEl.textContent = stars(cpuScore, TARGET_WINS);
}

function setPhase(p) {
  clearInterval(nextTimer);
  stopAutoLock();
  phase = p;
  btnLock.disabled = p !== "PLAY";
  btnLock.hidden = p !== "PLAY";
  btnNext.hidden = p !== "DONE_ROUND";
  btnReplay.hidden = p !== "DONE_MATCH";

  if (p === "PLAY") {
    lockedOverlay.classList.remove("show");
    setCpuCard("Mystery");
    cpuStatus.textContent = "Waiting...";
    resultBox.className = "result-box";
    resultTitle.textContent = "Ready";
    resultSub.textContent = "Show a move to the camera";
    hintText.textContent = HINT_PLAY;
    updateDetectedUI(confirmed);
    syncAutoLock();
  } else if (p === "DONE_ROUND") {
    startNextRoundCountdown();
  } else if (p === "DONE_MATCH") {
    hintText.textContent = "Press Space to play again";
  }
}

// Auto lock-in: once a sign is detected, count down and lock it in.
// Changing or dropping the sign restarts or cancels the countdown.
function stopAutoLock() {
  clearInterval(autoTimer);
  autoTimer = null;
  autoSign = null;
  handTimer.hidden = true;
}

// Put the countdown badge just above the hand. The video is mirrored and
// cropped to fill the card, so convert landmark coordinates to screen position.
function positionHandTimer(lm) {
  const w = camBody.clientWidth;
  const h = camBody.clientHeight;
  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  if (!w || !h || !vw || !vh) return;

  const scale = Math.max(w / vw, h / vh);
  const drawnW = vw * scale;
  const drawnH = vh * scale;
  const offsetX = (w - drawnW) / 2;
  const offsetY = (h - drawnH) / 2;

  let minX = 1, maxX = 0, minY = 1;
  for (const p of lm) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
  }

  const x = offsetX + (1 - (minX + maxX) / 2) * drawnW;
  const y = offsetY + minY * drawnH;
  const half = handTimer.offsetWidth / 2;
  const height = handTimer.offsetHeight;

  handTimer.style.left = `${Math.min(Math.max(x, half), w - half)}px`;
  handTimer.style.top = `${Math.min(Math.max(y - 6, height + 4), h - 4)}px`;
}

function syncAutoLock() {
  if (AUTO_LOCK_SECONDS <= 0 || phase !== "PLAY") return;

  if (!MOVES.includes(confirmed)) {
    if (autoSign) {
      stopAutoLock();
      resultTitle.textContent = "Ready";
      resultSub.textContent = "Show a move to the camera";
    }
    return;
  }
  if (autoSign === confirmed) return;

  stopAutoLock();
  autoSign = confirmed;
  let left = AUTO_LOCK_SECONDS;
  const show = () => {
    handTimer.textContent = left;
    handTimer.hidden = false;
    resultTitle.textContent = "Hold it";
    resultSub.textContent = `Locking in ${autoSign}`;
  };
  show();
  autoTimer = setInterval(() => {
    left--;
    if (left <= 0) lockIn();
    else show();
  }, 1000);
}

// CPU move selection
function randomMove() {
  return MOVES[Math.floor(Math.random() * MOVES.length)];
}

// Smart CPU: guess the player's most frequent past move and play what beats it.
// It only uses moves from earlier rounds, never the current one.
function pickCpuMove() {
  if (!smartToggle.checked) return randomMove();

  const played = MOVES.reduce((sum, m) => sum + playerCounts[m], 0);
  if (played < SMART_MIN_ROUNDS || Math.random() > SMART_CHANCE) return randomMove();

  const likely = MOVES.reduce((a, b) => (playerCounts[b] > playerCounts[a] ? b : a));
  return MOVES.find(m => BEATS[m] === likely);
}

// Round flow
function lockIn() {
  if (phase !== "PLAY") return;
  stopAutoLock();

  if (!MOVES.includes(confirmed)) {
    hintText.textContent = "No sign detected. Show rock, paper, or scissors.";
    setTimeout(() => {
      if (phase === "PLAY") hintText.textContent = HINT_PLAY;
    }, 1800);
    return;
  }

  phase = "REVEAL";
  btnLock.disabled = true;
  const playerMove = confirmed;
  const cpuMove = pickCpuMove();
  playerCounts[playerMove]++;

  lockedImg.src = IMG[playerMove];
  lockedName.textContent = playerMove;
  lockedOverlay.classList.add("show");
  detectedLabel.textContent = `Locked: ${playerMove}`;
  setFavicon(playerMove);

  cpuStatus.textContent = "Revealing...";
  cpuFlip.classList.add("reveal");
  setTimeout(() => {
    cpuFlip.classList.remove("reveal");
    setCpuCard(cpuMove);
    cpuStatus.textContent = `CPU: ${cpuMove}`;
    settle(playerMove, cpuMove);
  }, 350);
}

function settle(playerMove, cpuMove) {
  let outcome, title, reason;

  if (playerMove === cpuMove) {
    outcome = "draw";
    title = "Draw";
    reason = `Both chose ${playerMove.toLowerCase()}`;
  } else if (BEATS[playerMove] === cpuMove) {
    outcome = "win";
    title = "You win";
    reason = REASONS[`${playerMove}-${cpuMove}`];
    playerScore++;
  } else {
    outcome = "lose";
    title = "CPU wins";
    reason = REASONS[`${cpuMove}-${playerMove}`];
    cpuScore++;
  }

  resultBox.className = `result-box ${outcome}`;
  resultTitle.textContent = title;
  resultSub.textContent = reason;
  updateBoard();

  if (playerScore >= TARGET_WINS) {
    roundLabel.textContent = "Match over";
    resultTitle.textContent = "You won the match";
    resultSub.textContent = `${TARGET_WINS} rounds won`;
    setPhase("DONE_MATCH");
  } else if (cpuScore >= TARGET_WINS) {
    roundLabel.textContent = "Match over";
    resultTitle.textContent = "CPU won the match";
    resultSub.textContent = "Better luck next time";
    setPhase("DONE_MATCH");
  } else {
    round++;
    roundLabel.textContent = `Round ${round} / First to ${TARGET_WINS}`;
    setPhase("DONE_ROUND");
  }
}

function startNextRoundCountdown() {
  let left = NEXT_ROUND_DELAY;
  const show = () => { hintText.textContent = `Next round in ${left}... (Space to skip)`; };
  show();
  nextTimer = setInterval(() => {
    left--;
    if (left <= 0) nextRound();
    else show();
  }, 1000);
}

function nextRound() {
  if (phase === "DONE_ROUND") setPhase("PLAY");
}

function playAgain() {
  playerScore = 0;
  cpuScore = 0;
  round = 1;
  updateBoard();
  roundLabel.textContent = `Round 1 / First to ${TARGET_WINS}`;
  setPhase("PLAY");
}

// Events
btnLock.addEventListener("click", lockIn);
btnNext.addEventListener("click", nextRound);
btnReplay.addEventListener("click", playAgain);

window.addEventListener("keydown", e => {
  if (e.code !== "Space" || helpDialog.open) return;
  if (["INPUT", "TEXTAREA", "BUTTON", "A", "SELECT"].includes(e.target.tagName)) return;
  e.preventDefault();
  if (phase === "PLAY") lockIn();
  else if (phase === "DONE_ROUND") nextRound();
  else if (phase === "DONE_MATCH") playAgain();
});

debugToggle.addEventListener("change", e => {
  const on = e.target.checked;
  debugPanel.style.display = on ? "flex" : "none";
  if (debugCanvas) {
    debugCanvas.style.display = on ? "block" : "none";
    if (!on) debugCanvas.getContext("2d").clearRect(0, 0, debugCanvas.width, debugCanvas.height);
  }
});

btnHelp.addEventListener("click", () => helpDialog.showModal());
$("btn-close-dlg").addEventListener("click", () => helpDialog.close());
$("btn-dismiss-dlg").addEventListener("click", () => helpDialog.close());

boot();
