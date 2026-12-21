// Get room ID from URL
const urlParams = new URLSearchParams(window.location.search);
let roomId = urlParams.get('room');

// UI Elements
const aimButton = document.getElementById('aimButton');
const puttButton = document.getElementById('puttButton');
const statusDisplay = document.getElementById('statusDisplay');
const connectionStatus = document.getElementById('connectionStatus');
const permissionButton = document.getElementById('permissionButton');
const permissionSection = document.getElementById('permissionSection');
const controlsSection = document.getElementById('controlsSection'); // Container for controls
const debugInfo = document.getElementById('debugInfo');
const puttLabel = document.getElementById('puttLabel');
const powerRing = document.getElementById('powerRing');
const traceCanvas = document.getElementById('traceCanvas');
const practiceToggle = document.getElementById('practiceToggle');
const turnBanner = document.getElementById('turnBanner');
const playerBadge = document.getElementById('playerBadge');
const nameInput = document.getElementById('nameInput');

// Global State
let socket = io();

// Player identity: a stable id per phone so reconnecting keeps your ball and score
function storageGet(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch (e) { /* private mode */ }
}
function makeClientId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
const clientId = storageGet('putt.clientId') || makeClientId();
storageSet('putt.clientId', clientId);
let playerName = storageGet('putt.name') || '';
let myPlayerId = null;
let hasJoined = false;
let isMyTurn = false;

// Aiming State
let isAiming = false;
let lockedAngle = 0; // The angle set by the user (degrees 0-360)
let aimInterval = null;



// --- 1. Orientation Handling ---

// Turn of the phone since aiming began, in degrees (-180..180, positive = turned left)
let aimBaseAlpha = 0;

function wrapDegrees(deg) {
  return ((deg + 540) % 360) - 180;
}

function getAimDelta() {
  return wrapDegrees((sensors.heading() ?? aimBaseAlpha) - aimBaseAlpha);
}

function emitAimDelta(deltaDeg) {
  const rad = deltaDeg * (Math.PI / 180);
  socket.emit('orientation', { x: Math.sin(rad), y: 0, z: Math.cos(rad) });
}


// --- 2. Aiming Logic ---

function startAiming() {
  if (pro || isAiming || !isMyTurn || attempt || calibration.active()) return false
  if (sensors.heading() === null) {
    statusDisplay.textContent = 'No heading. Check orientation access.'
    return false
  }
  lockSettings(true)
  isAiming = true;
  aimBaseAlpha = sensors.heading()
  aimButton.style.backgroundColor = '#1f78d1';
  aimButton.textContent = "Aiming...";

  // Game anchors the arrow's current direction to this phone pose
  socket.emit('aim_start');

  if (aimInterval) clearInterval(aimInterval);
  aimInterval = setInterval(() => {
    if (sensors.heading() === null) return hold.cancel('Heading lost')
    const delta = getAimDelta();
    emitAimDelta(delta);
    statusDisplay.innerHTML = `Aiming...<br>Turn: ${delta.toFixed(0)}°<br>(Rotate phone to adjust)`;
  }, 50);
}

function stopAiming() {
  if (!isAiming) return;
  isAiming = false;
  clearInterval(aimInterval);

  lockSettings(false)
  lockedAngle = getAimDelta();

  aimButton.style.backgroundColor = '';
  aimButton.textContent = `Set! (${lockedAngle.toFixed(0)}°)`;
  statusDisplay.textContent = "Angle Locked. Hold Green to Putt.";

  emitAimDelta(lockedAngle);
  socket.emit('aim_end');
}


// --- 3. Putting Logic ---
const POWER_SCALES = { soft: 0.8, normal: 1, firm: 1.2 };
let powerScaleKey = storageGet('putt.powerScale') || 'normal';
let practiceMode = false;

const byId = id => document.getElementById(id)
const classic = byId('classic')
const capture = byId('capture')
const download = byId('download')
const tapMode = byId('tapMode')
const lastResult = byId('lastResult')
const records = []
const sendAttempt = createDiagnostics(socket, makeClientId)
const sensors = createSensors(onRateSample)
let pro = storageGet('putt.scheme') === 'pro'
const calibration = createCalibration(sensors, record, () => pro)
const hold = createHold(cancelInput, reason => {
  if (attempt && reason === 'extra contact') attempt.extraContacts = (attempt.extraContacts || 0) + 1
  if (attempt && capture.checked) attempt.events.push([Math.round(performance.now() - attempt.start), reason])
})
let attempt = null
let tap = false
let turnId
let lastShot
let arcadeTap = false

function angleText(degrees) {
  return Math.abs(degrees) < 0.5 ? 'straight' : Math.round(Math.abs(degrees)) + '° ' + (degrees > 0 ? 'left' : 'right')
}

function showLine(state) {
  byId('needle').style.left = (50 - (state?.aimDeg || 0) / 1.8) + '%'
  byId('lineText').textContent = state ?
    (state.phase === 'aim' ? 'Aiming · ' : 'Line set · ') + angleText(state.aimDeg) :
    'Hold, turn to aim, then swing through'
}

function chooseScheme(usePro) {
  if (attempt || hold.active() || calibration.active()) return
  if (!pro) arcadeTap = tap
  pro = usePro
  calibration.selectHand()
  tap = !pro && arcadeTap
  storageSet('putt.scheme', pro ? 'pro' : 'arcade')
  if (pro) classic.checked = false
  controlsSection.classList.toggle('pro', pro)
  byId('arcade').setAttribute('aria-pressed', String(!pro))
  byId('pro').setAttribute('aria-pressed', String(pro))
  byId('calibrate').textContent = pro ? 'Calibrate Pro' : 'Calibrate swing'
  puttLabel.textContent = pro ? 'HOLD' : 'PUTT'
  statusDisplay.textContent = pro ? 'Hold and turn, then swing without lifting.' : 'Aim first, then putt.'
  lastResult.textContent = ''
  setPowerRing(0)
  showLine()
  sensorStatus()
}

byId('arcade').onclick = () => chooseScheme(false)
byId('pro').onclick = () => chooseScheme(true)

function record(mode, reason, samples, source, meta = {}) {
  meta.scheme = pro ? 'pro' : 'arcade'
  sendAttempt(mode, reason, samples, source, meta)
  if (!capture.checked) return
  const origin = samples[0]?.t || 0
  records.push({ version: 1, mode, reason, source, ...meta, samples: samples.map(s => ({ ...s, t: s.t - origin })) })
  if (records.length > 24) records.shift()
  download.disabled = false
  download.textContent = 'Save JSON · ' + records.length
}

capture.onchange = () => {
  if (capture.checked) return
  records.length = 0
  download.disabled = true
  download.textContent = 'Save JSON'
}
download.onclick = () => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(records)], { type: 'application/json' }))
  link.download = 'putt-motion.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

function startPutt() {
  if (attempt) {
    if (tap) finishStroke(null, 'Cancelled')
    return false
  }
  if ((!isMyTurn && !practiceMode) || calibration.active()) return false
  const source = sensors.source()
  if (!source) {
    statusDisplay.textContent = 'No motion readings. Check sensor access and retry.'
    record(practiceMode ? 'practice' : 'live', 'No motion readings', [], null, {ok: false})
    return false
  }
  const saved = calibration.profile(source)
  if (pro && !saved) {
    statusDisplay.textContent = 'Calibrate Pro for this grip first, or select Arcade.'
    calibration.open()
    return false
  }
  const recent = sensors.samples(source)
  const bias = Motion.baseline(recent) || saved?.bias || Motion.defaults.bias
  const profile = { ...(saved || Motion.defaults), bias }
  const scale = POWER_SCALES[powerScaleKey] || 1
  attempt = {
    id: makeClientId(), source, key: calibration.key(source), start: performance.now(),
    saved: !!saved, practice: practiceMode, classic: classic.checked, scale, profile,
    pro, read: pro ? Pro.stroke(profile, scale) : Motion.stroke(profile, scale), samples: [], events: [], maxAccel: 0, lastLive: 0,
    waiting: tap, lastT: null, gap: 0, turnId
  }
  lockSettings(true)
  setPowerRing(0)
  puttButton.classList.add('active')
  if (pro) showLine()
  puttLabel.textContent = pro ? 'AIM' : tap ? 'CANCEL' : 'SWING'
  statusDisplay.textContent = pro ? 'Turn to aim. Keep holding and swing.' : tap ? 'Hold still to arm one stroke' : 'Swing back and through the ball'
  attempt.timer = setTimeout(() => finishStroke(null, 'Timed out'), 8000)
}

function onRateSample(source, sample) {
  calibration.feed(source, sample)
  const a = attempt
  if (!a || a.source !== source) return
  if (calibration.key(source) !== a.key) return finishStroke(null, 'Screen rotated')
  if (a.lastT !== null) a.gap = Math.max(a.gap, sample.t - a.lastT)
  a.lastT = sample.t
  if (a.gap > 200) return finishStroke(null, 'Sensor gap')
  if (a.waiting) {
    if (performance.now() - a.start < 400 || !Swing.isStill(sensors.samples(source), sample.t)) return
    a.waiting = false
    statusDisplay.textContent = 'Ready · swing once or tap Cancel'
  }
  a.samples.push(sample)
  if (sample.acc) a.maxAccel = Math.max(a.maxAccel, Math.hypot(...sample.acc))
  if (a.maxAccel > Swing.SWING.joltAccel) return finishStroke(null, 'Phone bumped')
  if (a.classic) {
    if (a.samples.length % 3 === 0) {
      a.result = Swing.analyzeStroke(a.samples, { powerScale: a.scale })
      if (a.result.ok && sample.t - a.result.impactT >= Swing.SWING.followThroughMs)
        return finishStroke(a.result, 'Classic follow-through')
    }
  } else {
    a.result = a.read(sample)
    if (a.pro && a.result.phase !== a.phase) {
      a.phase = a.result.phase
      if (a.phase === 'swing') {
        puttLabel.textContent = 'SWING'
        statusDisplay.textContent = 'Swing through the ball'
      }
      showLine(a.result)
    }
    if (a.result.ok) return finishStroke(a.result, 'Contact')
  }
  if (sample.t - a.lastLive >= 50) {
    a.lastLive = sample.t
    const power = a.classic ? Swing.predictedPower(Swing.liveBackswing(a.samples), a.scale) : a.result.power
    setPowerRing(power)
    if (a.pro) showLine(a.result)
    if (!a.practice && socket.connected) socket.emit('swing_data', {
      power, deviation: a.result?.face || 0, ...lineData(a)
    })
  }
}

function lineData(a) {
  return a.pro ? { scheme: 'pro', aimDeg: a.result?.aimDeg || 0, turnId: a.turnId } : {}
}

function stopPutt() {
  if (!attempt) {
    puttLabel.textContent = pro ? 'HOLD' : 'PUTT'
    lockSettings(false)
    return
  }
  if (tap) return
  const result = attempt.classic ? Swing.analyzeStroke(attempt.samples, { powerScale: attempt.scale }) : attempt.result
  finishStroke(result, result?.ok ? 'Release' : 'Released before contact')
}

function lockSettings(locked) {
  controlsSection.querySelectorAll('.chip, input').forEach(el => { el.disabled = locked })
  download.disabled = locked || !records.length
}

function finishStroke(result, reason) {
  const a = attempt
  if (!a) return
  attempt = null
  clearTimeout(a.timer)
  const held = hold.active() === puttButton && !tap
  lockSettings(held)
  puttButton.classList.remove('active')
  puttLabel.textContent = held ? 'RELEASE' : pro ? 'HOLD' : 'PUTT'
  const ok = !!result?.ok
  const samples = a.samples
  const first = samples[0]?.t || 0
  const duration = a.lastT - first
  const summary = {
    contacts: a.extraContacts || 0,
    attemptId: a.id, source: a.source, reason, ok, scale: powerScaleKey, calibrated: a.saved && !a.classic,
    aimDeg: a.result?.aimDeg, model: a.pro ? 'pro' : a.classic ? 'classic' : 'arc', samples: samples.length, maxGap: Math.round(a.gap),
    hz: duration > 0 ? Math.round((samples.length - 1) * 1000 / duration) : 0
  }
  if (ok) {
    Object.assign(summary, {
      power: +result.power.toFixed(3), face: +result.face.toFixed(2), backswing: +result.backswing.toFixed(1),
      tempo: +result.tempo.toFixed(2), impactSpeed: Math.round(result.impactSpeed),
      impactMs: Math.round(result.impactT - first), apexMs: Math.round(result.apexT - first),
      decisionMs: Math.round(a.lastT - result.impactT)
    })
    if (!a.practice && isMyTurn && socket.connected) {
      lastShot = { id: a.id, time: performance.now() }
      socket.emit('throw', { power: result.power, deviation: result.face, attemptId: a.id, turnId: a.turnId, ...lineData(a) })
    }
    if (navigator.vibrate) navigator.vibrate(30)
  } else if (!a.practice && socket.connected && isMyTurn) {
    socket.emit('swing_data', { power: 0, deviation: 0 })
  }

  record(a.practice ? 'practice' : 'live', reason, samples, a.source, {
    summary, phase: a.result?.phase || (tap ? 'tap' : 'hold'), peak: a.result?.backswing,
    endAngle: a.result?.trace?.[a.result.trace.length - 1]?.[1],
    saved: a.saved && !a.classic ? a.profile : null, events: a.events, profile: a.profile, orientationAtImpact: ok ? result.q : undefined
  })
  if (a.pro && !ok) showLine()
  setPowerRing(ok ? result.power : 0)
  drawTrace(result || a.result || {}, first)
  byId('arcCard').hidden = !result?.path
  if (result?.path) drawArc(result, a.profile.twist)
  const face = ok && Math.abs(result.face) >= 0.5 ? Math.abs(result.face).toFixed(1) + '° ' + (result.face > 0 ? 'left' : 'right') : 'square'
  const message = ok ? Math.round(result.power * 100) + '% · ' + Math.round(result.backswing) + '° back · ' + face : reason + (result?.reason ? ' · ' + result.reason : '')
  lastResult.textContent = (a.practice ? 'Practice · ' : '') + message +
    (ok && a.pro ? ' · launch ' + angleText(result.aimDeg + result.face) : '')
  statusDisplay.textContent = held ? 'Release to reset' : message
}

function sensorStatus() {
  const source = sensors.source()
  if (attempt && !sensors.ready(attempt.source)) finishStroke(null, 'Motion stream stopped')
  const samples = sensors.samples(source)
  const hz = source ? Math.round(1000 * (samples.length - 1) / (samples[samples.length - 1].t - samples[0].t)) : 0
  const saved = source && calibration.profile(source)
  if (pro && !attempt && !hold.active()) {
    puttLabel.textContent = saved ? 'HOLD' : 'SET UP'
    if (!saved) byId('lineText').textContent = 'Calibrate Pro to start'
    else if (byId('lineText').textContent === 'Calibrate Pro to start') showLine()
  }
  const mode = classic.checked ? 'Classic' : saved ? 'Calibrated' : pro ? 'Calibrate Pro first' : 'Default'
  byId('profileInfo').textContent = saved ? 'Saved grip · ' + (saved.tuned === false ? 'standard power' :
    'power anchors ' + saved.points.map(v => v.toFixed(2)).join(' / ')) : ''
  byId('sensorStatus').textContent = source ? source + ' · ' + hz + ' Hz · ' + mode + (!pro && sensors.heading() === null ? ' · No aim' : '') : 'Waiting for motion'
  byId('sensorRetry').hidden = !!source && (pro || sensors.heading() !== null)
}


// --- Stroke UI: power ring and stroke trace ---

function setPowerRing(power) {
  const circumference = 2 * Math.PI * 92;
  powerRing.style.strokeDasharray = `${circumference}`;
  powerRing.style.strokeDashoffset = `${circumference * (1 - Math.max(0, Math.min(power, 1)))}`;
  powerRing.style.stroke = power > 0.85 ? '#ff7043' : power > 0.5 ? '#ffd54f' : '#9ccc65';
}

// Putter angle over time: backswing up, impact where it crosses the address line
function drawTrace(result, first) {
  const ctx = traceCanvas.getContext('2d');
  const w = traceCanvas.width, h = traceCanvas.height;
  ctx.clearRect(0, 0, w, h);
  const trace = result.trace || [];
  if (trace.length < 2) return;
  const tMax = (trace[trace.length - 1][0] || 1) * 1.15;
  const aMax = Math.max(10, ...trace.map(p => Math.abs(p[1])));
  const x = (t) => 8 + (t / tMax) * (w - 16);
  const y = (a) => h / 2 - (a / aMax) * (h / 2 - 10);

  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = result.ok ? '#9ccc65' : '#ff8a65';
  ctx.lineWidth = 3;
  ctx.beginPath();
  trace.forEach(([t, a], i) => (i ? ctx.lineTo(x(t), y(a)) : ctx.moveTo(x(t), y(a))));
  ctx.stroke();

  if (result.ok) {
    const impactX = x(result.impactT - (result.startT ?? first));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(impactX, h / 2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('impact', Math.min(impactX + 7, w - 45), h / 2 - 7);
  }
}

function drawArc({ path, axis, trace, startT, apexT }, shaft) {
  const ctx = byId('arcCanvas').getContext('2d')
  const [a, b, c] = axis
  const [x, y, z] = shaft
  const side = [b*z - c*y, c*x - a*z, a*y - b*x]
  const points = path.map(v => {
    const depth = Motion.dot(v, axis) - Motion.dot(shaft, axis)
    return [Motion.dot(v, side) + depth * 0.36, 1 - Motion.dot(v, shaft) + depth * 0.5]
  })
  const scale = Math.min(270 / Math.max(0.15, ...points.map(p => Math.abs(p[0]))),
    75 / Math.max(0.08, ...points.map(p => Math.abs(p[1]))))
  ctx.clearRect(0, 0, 600, 180)
  ctx.lineWidth = 2
  ctx.strokeStyle = '#ffffff50'
  ctx.beginPath()
  ctx.moveTo(16, 90)
  ctx.lineTo(584, 90)
  ctx.stroke()
  ctx.lineWidth = 5
  for (let i = 1; i < points.length; i++) {
    ctx.strokeStyle = trace[i][0] <= apexT - startT ? '#ffca48' : '#9ccc65'
    ctx.beginPath()
    ctx.moveTo(300 - points[i-1][0] * scale, 90 - points[i-1][1] * scale)
    ctx.lineTo(300 - points[i][0] * scale, 90 - points[i][1] * scale)
    ctx.stroke()
  }
  ctx.fillStyle = 'white'
  ctx.beginPath()
  ctx.arc(300, 90, 7, 0, 2 * Math.PI)
  ctx.fill()
}

function setPowerScale(key) {
  powerScaleKey = key;
  storageSet('putt.powerScale', key);
  document.querySelectorAll('[data-scale]').forEach(b => b.classList.toggle('selected', b.dataset.scale === key));
}


// --- 4. Setup & Permissions ---

window.addEventListener('DOMContentLoaded', () => {
  if (pro) chooseScheme(true)
  if (nameInput) nameInput.value = playerName;
  // Add Listeners
  if (aimButton) hold.bind(aimButton, startAiming, stopAiming);
  if (puttButton) hold.bind(puttButton, startPutt, stopPutt);

  // Long-press must not select text or open a context menu mid-stroke
  document.addEventListener('selectstart', (e) => {
    if (e.target !== nameInput) e.preventDefault();
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  if (permissionButton) permissionButton.addEventListener('click', requestPermissions);

  document.querySelectorAll('[data-scale]').forEach(b => b.addEventListener('click', () => setPowerScale(b.dataset.scale)));
  classic.onchange = sensorStatus
  if (practiceToggle) {
    practiceToggle.addEventListener('click', () => {
      practiceMode = !practiceMode;
      practiceToggle.classList.toggle('selected', practiceMode);
      controlsSection.classList.toggle('practice', practiceMode);
      practiceToggle.textContent = practiceMode ? 'Practice: ON' : 'Practice: OFF';
    });
  }
});

byId('calibrate').onclick = () => {
  if (!attempt && !hold.active()) {
    classic.checked = false
    calibration.open()
  }
}
tapMode.onclick = () => {
  if (pro) return
  tap = !tap
  tapMode.textContent = tap ? 'Tap once' : 'Hold'
  tapMode.setAttribute('aria-pressed', String(tap))
  statusDisplay.textContent = tap ? 'Tap PUTT to arm one stroke' : 'Hold PUTT through the swing'
}
function interrupt(reason) {
  calibration.close()
  if (hold.active()) hold.cancel(reason)
  else cancelInput(reason)
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) interrupt('Page hidden')
})
window.addEventListener('pagehide', () => interrupt('Page closed'))
window.addEventListener('blur', () => {
  if (attempt || isAiming) interrupt('Focus lost')
})

function joinGame() {
  playerName = (nameInput.value || '').trim().slice(0, 16) || playerName || 'Player';
  storageSet('putt.name', playerName);
  hasJoined = true;
  if (socket.connected && roomId) {
    socket.emit('joinRoom', { roomId, role: 'controller', clientId, name: playerName });
  }
}

async function requestPermissions() {
  if (!window.isSecureContext) {
    statusDisplay.textContent = 'Open the HTTPS controller link to use motion.'
    return
  }
  const ask = async api => {
    if (!api) return 'unavailable'
    if (!api.requestPermission) return 'automatic'
    try { return await api.requestPermission() } catch { return 'denied' }
  }
  const [orientation, motion] = await Promise.all([ask(window.DeviceOrientationEvent), ask(window.DeviceMotionEvent)])
  byId('sensorDetail').textContent = 'Orientation ' + orientation + ' · Motion ' + motion
  sensors.start()
  if (hasJoined) return
  permissionSection.style.display = 'none'
  controlsSection.style.display = 'flex'
  statusDisplay.textContent = [orientation, motion].includes('denied') ? 'Sensor access limited. Check site settings.' : 'Joined! Wait for your turn.'
  joinGame()
  setPowerScale(powerScaleKey)
  setPowerRing(0)
  sensorStatus()
  setInterval(sensorStatus, 250)
}
byId('sensorRetry').onclick = requestPermissions

// Socket Events
socket.on('connect', () => {
  connectionStatus.textContent = 'Connected';
  connectionStatus.className = 'connected';
  if (hasJoined) joinGame();
  else turnBanner.textContent = 'Enter your name to join';
});

socket.on('disconnect', () => {
  interrupt('Disconnected')
  connectionStatus.textContent = 'Reconnecting...';
  connectionStatus.className = 'disconnected';
  setMyTurn(false);
  turnBanner.textContent = 'Reconnecting...';
});

socket.on('roomJoined', (data) => {
  roomId = data.roomId;
  myPlayerId = data.playerId;
  connectionStatus.textContent = `Room: ${roomId} · ${playerName}`;
});

socket.on('roomError', (data) => {
  setMyTurn(false);
  turnBanner.textContent = data.message;
});

// Cancel any half-finished aim or swing without sending it
function cancelInput(reason) {
  finishStroke(null, reason)
  lockSettings(false)
  puttLabel.textContent = pro ? 'HOLD' : 'PUTT'
  if (isAiming) {
    isAiming = false;
    clearInterval(aimInterval);
    aimButton.style.backgroundColor = '';
    aimButton.textContent = 'HOLD TO AIM';
  }
}

function setMyTurn(mine) {
  if (!mine && isMyTurn && (isAiming || (attempt && !attempt.practice))) interrupt('Turn ended')
  isMyTurn = mine;
  controlsSection.classList.toggle('locked', !mine);
  turnBanner.classList.toggle('my-turn', mine);
}

socket.on('turn', (turn) => {
  if (!turn || !myPlayerId) return;
  const me = Array.isArray(turn.players) ? turn.players.find(p => p.playerId === myPlayerId) : null;
  if (me) playerBadge.style.backgroundColor = me.color;

  const mine = turn.playerId === myPlayerId && turn.phase === 'aiming';
  if (attempt && !attempt.practice && turnId !== turn.turnId) interrupt('Turn changed')
  turnId = turn.turnId
  const wasMine = isMyTurn;
  setMyTurn(mine);

  if (mine) {
    turnBanner.textContent = `YOUR TURN · Hole ${turn.hole} · Stroke ${me ? me.strokes + 1 : ''}`;
    if (!wasMine && navigator.vibrate) navigator.vibrate([60, 40, 60]);
  } else if (turn.phase === 'game_over') {
    turnBanner.textContent = 'Round complete!';
  } else if (turn.phase === 'between_holes') {
    turnBanner.textContent = `Hole ${turn.hole} complete`;
  } else if (turn.playerId) {
    turnBanner.textContent = `${turn.name} is up · Hole ${turn.hole}`;
  } else if (me && (me.holed || me.pickedUp)) {
    turnBanner.textContent = 'Done this hole · waiting for others';
  } else {
    turnBanner.textContent = 'Waiting for players...';
  }
});

const statusVibration = { putt_rejected: [30, 60, 30], not_your_turn: [30, 60, 30], holed: [80, 60, 160] };

socket.on('game_status', (data) => {
  if (data.attemptId && data.attemptId === lastShot?.id) {
    const saved = records.find(r => r.summary?.attemptId === data.attemptId)
    if (saved) saved.ack = { state: data.state, ms: Math.round(performance.now() - lastShot.time) }
  }
  if (data.state === 'putt_accepted' && data.attemptId && data.attemptId === lastShot?.id) setMyTurn(false)
  if (attempt || isAiming || calibration.active()) return;
  statusDisplay.textContent = data.message;
  const pattern = statusVibration[data.state];
  if (pattern && navigator.vibrate) navigator.vibrate(pattern);
});
