const assert = require('assert').strict
const fs = require('fs')
const vm = require('vm')
const Motion = require('../public/motion')
const Pro = require('../public/pro')
const sanitize = require('../diagnostics')
const noop = () => {}
let count = 0

function check(name, fn) {
  fn()
  console.log('ok', ++count, name)
}

function arc(amplitude = 20, hz = 60, axis = 'x') {
  return Array.from({length: Math.round(hz * 0.9) + 1}, (_, i) => {
    const t = i / hz, w = 2 * Math.PI / 1.2
    return {t: t * 1000, x: 0, y: 0, z: 0, [axis]: amplitude * w * Math.cos(w * t)}
  })
}
const replay = (samples, profile) => samples.map(Motion.stroke(profile)).find(s => s.ok)

for (const hz of [30, 60, 120]) {
  check('crossing and power at ' + hz + ' Hz', () => {
    const r = replay(arc(20, hz))
    assert(Math.abs(r.impactT - 600) < 1)
    assert(Math.abs(r.power - 0.5) < 0.01)
    assert(Math.abs(Math.hypot(...r.q) - 1) < 1e-6)
  })
}

check('incomplete, twist, stationary and tiny attempts', () => {
  for (const a of [arc().slice(0, 25), arc(20, 60, 'y'), arc(0), arc(2)]) assert(!replay(a))
})
check('spikes near contact', () => {
  for (const i of [34, 35, 36, 37]) {
    const a = arc()
    a[i].x = -400
    assert(Math.abs(replay(a).power - 0.5) < 0.05)
  }
})
check('irregular cadence and interruption', () => {
  const a = arc().filter((_, i) => i % 7 !== 3)
  assert(Math.abs(replay(a).power - 0.5) < 0.03)
  assert.throws(() => replay([...a.slice(0, 5), ...a.slice(22)]), /gap/)
})
check('custom grip with axis swap, signed direction and power anchors', () => {
  const swings = [8, 20, 35].map(v => arc(-v, 60, 'y'))
  const hits = swings.map(a => a.map(Motion.learnSwing([0,0,0])).find(s => s.through))
  assert(hits.every(Boolean))
  const p = Motion.fitGrip(hits, [0,0,0])
  assert(!replay(arc(20, 60, 'y'), p))
  assert(!replay(arc(), p))
  assert(p.tuned && p.straight)
  swings.forEach((a,i) => assert(Math.abs(replay(a,p).power - [0.24,0.54,0.9][i]) < 0.04))
  assert.equal(replay(arc().map(s => ({...s, y: 40}))).face, 5)
})

function fixture(pointer = true) {
  const elements = {}, storage = {}, emitted = [], callbacks = {}, timers = new Map()
  let clock = 1000, next = 0
  function element() {
    const listeners = {}
    return {
      setAttribute(k,v) { this[k] = v }, style: {setProperty(k,v) {this[k]=v}}, classList: { add: noop, remove: noop, toggle: noop }, querySelectorAll: () => [],
      addEventListener(type, fn) { listeners[type] = fn },
      fire(type, e) { if (listeners[type]) listeners[type](e) },
      setPointerCapture(id) { this.captured = id },
      releasePointerCapture() { this.captured = null },
      hasPointerCapture(id) { return this.captured === id },
      getContext: () => new Proxy({}, { get: () => noop }),
      showModal() { this.open = true }, close() { this.open = false }
    }
  }
  const window = { ...element(), location: { search: '?room=example' }, isSecureContext: true }
  if (pointer) window.PointerEvent = function () {}
  const document = { ...element(), getElementById(id) { return elements[id] ||= element() } }
  const socket = {
    timeout() { return this },
    connected: true, on(type, fn) { callbacks[type] = fn }, emit(type, data, ack) { emitted.push({ type, data, clock }); if (ack) ack(null, !!sanitize(data)) } }
  const context = vm.createContext({
    window, document, screen: {}, navigator: {}, URLSearchParams, performance: { now: () => clock },
    crypto: require('crypto').webcrypto || { getRandomValues: a => require('crypto').randomFillSync(a) },
    io: () => socket, localStorage: { getItem: k => storage[k], setItem: (k,v) => { storage[k] = v } },
    setTimeout: fn => { timers.set(++next, fn); return next },
    setInterval: fn => { timers.set(++next, fn); return next },
    clearTimeout: id => timers.delete(id), clearInterval: id => timers.delete(id)
  })
  const run = code => vm.runInContext(code, context)
  for (const file of ['swing', 'hold', 'motion', 'pro', 'sensors', 'diagnostics', 'calibration', 'controller']) {
    run(fs.readFileSync('public/' + file + '.js', 'utf8'))
    if (file === 'swing') context.Swing = window.Swing
  }
  window.fire('DOMContentLoaded')
  run('sensors.start()')
  callbacks.roomJoined({ roomId: 'example', playerId: 'player' })
  callbacks.turn({ playerId: 'player', phase: 'aiming', turnId: 'testTurn', players: [] })
  function sample({x = 0, y = 0, z = 0} = {}, dt = 1000 / 60) {
    clock += dt
    window.fire('devicemotion', { timeStamp: clock, rotationRate: { beta: x, gamma: y, alpha: z } })
  }
  for (let i = 0; i < 30; i++) sample()
  function touch(type, id = 1, el = elements.puttButton) {
    const name = pointer ? 'pointer' + type : 'touch' + ({down:'start',up:'end',cancel:'cancel'})[type]
    const e = { button: 0, pointerId: id, changedTouches: [{identifier:id}], cancelable: true,
      preventDefault: noop, stopImmediatePropagation() { this.stopped = true } }
    document.fire(name, e)
    if (!e.stopped) el.fire(name, e)
  }
  return { elements, touch, callbacks, sample, emitted, run, window, storage,
    shots: () => emitted.filter(e => e.type === 'throw'),
    tick(ms) { clock += ms; [...timers.values()].forEach(fn => fn()) } }
}

for (const pointer of [true, false]) {
  for (const type of ['up', 'cancel']) check((pointer ? 'pointer' : 'touch') + ' ignores secondary ' + type, () => {
    const f = fixture(pointer)
    f.touch('down')
    const a = arc()
    a.slice(0, 15).forEach(s => f.sample(s))
    f.touch('down', 2)
    f.touch(type, 2)
    f.touch('down', 3, f.elements.aimButton)
    f.touch('up', 3, f.elements.aimButton)
    assert.equal(f.elements.puttLabel.textContent, 'SWING')
    a.slice(15).forEach(s => f.sample(s))
    assert.equal(f.elements.puttLabel.textContent, 'RELEASE')
    f.touch('up')
    assert.equal(f.shots().length, 1)
    assert.equal(f.shots()[0].data.turnId, 'testTurn')
    assert(!f.emitted.some(e => e.type === 'aim_start'))
  })
}

for (const [name, stop] of Object.entries({
  release: f => f.touch('up'), cancellation: f => f.touch('cancel'),
  capture: f => f.elements.puttButton.fire('lostpointercapture', {pointerId: 1}),
  gap: f => f.sample({}, 300), disconnect: f => f.callbacks.disconnect(),
  hide: f => f.window.fire('pagehide'), timeout: f => f.tick(8000),
  turn: f => f.callbacks.turn({ playerId: 'other', phase: 'aiming' })
})) check(name + ' before crossing cancels the shot', () => {
  const f = fixture()
  f.touch('down')
  arc().slice(0, 20).forEach(s => f.sample(s))
  stop(f)
  arc().slice(20).forEach(s => f.sample(s))
  f.touch('up')
  assert.equal(f.shots().length, 0)
  assert.equal(f.run('attempt'), null)
})

check('tap arms one stroke and expires after contact', () => {
  const f = fixture()
  f.elements.tapMode.onclick()
  f.touch('down')
  f.touch('up')
  for (let i = 0; i < 35; i++) f.sample()
  for (const s of [...arc(), ...arc()]) f.sample(s)
  assert.equal(f.shots().length, 1)
})
check('practice with recording off stays local and JSON is opt-in', () => {
  const f = fixture()
  f.elements.serverCapture.checked = false
  f.elements.serverCapture.onchange()
  f.elements.practiceToggle.fire('click')
  for (const capture of [false, true]) {
    f.elements.capture.checked = capture
    f.touch('down')
    arc().forEach(s => f.sample(s))
    f.touch('up')
    assert.equal(f.run('records.length'), Number(capture))
  }
  assert.equal(f.emitted.length, 0)
  f.elements.capture.checked = false
  f.elements.capture.onchange()
  assert.equal(f.run('records.length'), 0)
})
function begin() {
  const f = fixture()
  f.elements.calibrate.onclick()
  f.elements.stepButton.onclick()
  return f
}

function settle(f) {
  for (let i = 0; i < 135; i++) f.sample()
  assert.equal(f.elements.stepStatus.textContent, 'Swing now')
}

function putt(f, angle, rotation = 0) {
  settle(f)
  const r = rotation * Math.PI / 180
  arc(angle).forEach(s => f.sample({x:s.x * Math.cos(r), z:s.x * Math.sin(r)}))
}

check('one tap for all three putts with varying planes, source binding and reset', () => {
  const f = begin()
  const el = f.elements
  putt(f, 8)
  putt(f, 18, 40)
  putt(f, 34, 10)
  assert.equal(el.stepProgress.value, 3)
  assert(f.run("calibration.profile('devicemotion').tuned"))
  assert(!f.run("calibration.profile('orientation')"))
  assert.equal(f.emitted.length, 3)
  assert(f.emitted.every(e => e.type === 'motion_attempt' && e.data.ok && sanitize(e.data)))
  assert.match(el.serverStatus.textContent, /received #3/)
  assert.equal(el.calServerStatus.textContent, 'Server received')
  el.stepButton.onclick()
  el.calibrate.onclick()
  el.resetProfile.onclick()
  assert(!f.run("calibration.profile('devicemotion')"))
})

check('overlapping power levels still save a usable profile', () => {
  const f = begin()
  for(let i=0;i<3;i++) putt(f, 12)
  assert.equal(f.run("calibration.profile('devicemotion').tuned"), false)
  assert.match(f.elements.stepGuide.textContent, /Standard power/)
})

check('failed swing is recorded with reason and can be retried without losing progress', () => {
  const f = begin()
  putt(f, 8)
  settle(f)
  for (let i=0;i<490;i++) f.sample()
  f.tick(1)
  const data = f.emitted[1].data
  assert.equal(data.ok, false)
  assert.equal(data.step, 2)
  assert.equal(data.phase, 'swing')
  assert.equal(data.trace.length, 96)
  assert.match(data.reason, /farther/)
  assert.equal(f.elements.stepProgress.value, 1)
  f.elements.stepButton.onclick()
  putt(f, 20)
  putt(f, 34)
  assert.equal(f.elements.stepProgress.value, 3)
})

check('sensor gap allows early finish with the first putt', () => {
  const f = begin()
  putt(f, 9)
  settle(f)
  f.sample({}, 300)
  assert.equal(f.elements.skipStep.hidden, false)
  f.elements.skipStep.onclick()
  assert(f.run("calibration.profile('devicemotion')"))
  assert.equal(f.shots().length,0)
})

check('interruption and practice each upload diagnostics without sending a shot', () => {
  const f = begin()
  settle(f)
  f.elements.closeCalibration.onclick()
  assert.equal(f.emitted[0].data.reason, 'Interrupted')
  f.elements.practiceToggle.fire('click')
  f.touch('down')
  arc().forEach(s => f.sample(s))
  f.touch('up')
  assert.equal(f.emitted.length, 2)
  assert.equal(f.emitted[1].data.mode, 'practice')
  assert.equal(f.shots().length, 0)
  assert.equal(f.run('records.length'), 0)
})

check('server rejects oversized or malformed traces and strips extra fields', () => {
  const f = begin()
  putt(f, 10)
  const m = f.emitted[0].data
  const safe = sanitize({...m,room:'private',player:'private',profile:{},trace:[[0,1,2,3,4,5,6]]})
  assert(safe && !safe.room && !safe.player && !safe.profile)
  for(const trace of [Array(97).fill([0,1,2,3]), [[0,1,2,NaN]], [[0,2,3]], [[4,1,2,3],[3,1,2,3]]])
    assert.equal(sanitize({...m, trace}), null)
})

check('fixed-pivot estimate preserves length and follows the swing', () => {
  const r = replay(arc())
  assert(r.path.every(p => Math.abs(Math.hypot(...p) - 1) < 1e-6))
  assert(Math.abs(r.path[18][2] - Math.sin(Math.PI / 9)) < 0.01)
  assert(Math.abs(r.path[r.path.length - 1][2]) < 0.01)
})
check('a faster sensor appearing mid-stroke cannot replace the pinned source', () => {
  const f = fixture()
  f.touch('down')
  f.run("for(let i=0;i<5;i++) onRateSample('gyroscope-api', {x:100,y:0,z:0,t:i})")
  assert.equal(f.run('attempt.samples.length'), 0)
  arc().forEach(s => f.sample(s))
  assert.equal(f.shots().length, 1)
})
check('released owner cannot trigger another shot from a secondary contact', () => {
  const f = fixture()
  f.touch('down')
  f.touch('down', 2)
  f.touch('up')
  arc().forEach(s => f.sample(s))
  f.touch('up', 2)
  assert.equal(f.shots().length, 0)
})
check('recorded acknowledgement matches shot and identifiers stay local to the room', () => {
  const f = fixture()
  f.elements.capture.checked = true
  f.touch('down')
  arc().forEach(s => f.sample(s))
  const { attemptId } = f.shots()[0].data
  f.callbacks.game_status({state:'putt_accepted', attemptId})
  assert.equal(f.run('records[0].ack.state'), 'putt_accepted')
  assert(!f.run('JSON.stringify(records)').includes('example'))
  assert(sanitize(f.emitted.find(e => e.type === 'motion_attempt').data))
})

check('saved v1 calibration survives upgrade and reports incomplete swing travel', () => {
  const f = fixture()
  const profile = {axis:[1,0,0], twist:[0,1,0], points:[0.5,1.2,1.6], bias:[0,0,0]}
  f.run("storageSet(calibration.key('devicemotion'), '" + JSON.stringify(profile) + "')")
  f.run('sensorStatus()')
  assert.match(f.elements.profileInfo.textContent, /0.50 \/ 1.20 \/ 1.60/)
  f.touch('down')
  arc().slice(0,20).forEach(s => f.sample(s))
  f.touch('up')
  const attempt = sanitize(f.emitted.find(e => e.type === 'motion_attempt').data)
  assert(attempt.calibrated && !attempt.ok)
  assert.deepEqual(Array.from(attempt.points),profile.points)
  assert(attempt.endAngle > 15 && attempt.backswing > 15)
  assert(!attempt.bias)
})

function proGrip(hand = 'right') {
  const f = fixture()
  f.elements.pro.onclick()
  f.elements.calibrate.onclick()
  f.elements.hand.value = hand
  f.elements.hand.onchange()
  f.elements.stepButton.onclick()
  const sign = hand === 'left' ? -1 : 1
  for (const [axis,angle] of [['x',sign*15],['x',sign*8],['z',15],['z',-15]]) {
    settlePro(f)
    arc(angle, 60, axis).slice(0,38).forEach(s => f.sample(s))
  }
  for (const power of [8,20,35]) {
    for (let i=0;i<3;i++) putt(f, sign * (power + i - 1))
  }
  assert.equal(f.elements.stepProgress.value, 13, f.elements.stepStatus.textContent)
  f.elements.stepButton.onclick()
  f.emitted.length = 0
  return f
}

function settlePro(f) {
  for (let i = 0; i < 135; i++) f.sample()
  assert.match(f.elements.stepStatus.textContent, /^(Swing back|Turn left|Turn right) now$/)
}

check('Pro needs its own calibration and leaves Arcade settings intact', () => {
  const f = fixture()
  const p = {axis:[1,0,0], twist:[0,1,0], points:[0.4,0.8,1], bias:[0,0,0]}
  f.run("storageSet(calibration.key('devicemotion'), '" + JSON.stringify(p) + "')")
  f.elements.tapMode.onclick()
  f.elements.pro.onclick()
  assert.equal(f.run('tap'), false)
  f.touch('down')
  assert.match(f.elements.statusDisplay.textContent, /Calibrate Pro/)
  f.elements.closeCalibration.onclick()
  assert.equal(f.run('attempt'), null)
  f.elements.arcade.onclick()
  assert.equal(f.run('tap'), true)
  assert.equal(f.run("calibration.profile('devicemotion').points[1]"), 0.8)
})

check('left-handed guide mirrors the backswing, identical face turns never block setup', () => {
  const f = fixture()
  const el = f.elements
  el.pro.onclick()
  el.calibrate.onclick()
  el.hand.value = 'left'
  el.hand.onchange()
  assert.equal(el.demo['data-side'], 'left')
  assert.equal(el.demo['data-kind'], 'back')
  el.stepButton.onclick()
  for (const side of ['left', 'left', 'left', 'right']) {
    settlePro(f)
    assert.equal(el.demo['data-side'], side)
    assert(!/°|readings/.test(el.calLive.textContent))
    arc(-15,60,'z').forEach(s => f.sample(s))
  }
  assert.equal(el.stepProgress.value, 4)
  assert.equal(el.demo['data-kind'], 'putt')
  assert.equal(el.demo['data-side'], 'left')
  assert(f.emitted.every(e => e.type === 'motion_attempt' && e.data.scheme === 'pro' && e.data.ok))
})

check('warm-up works with a paused pose without returning to zero', () => {
  const learn = Motion.learnPose([0,0,0])
  for (let i=0; i<15; i++) assert(!learn({t:i*20,x:0,y:0,z:40}).through)
  let result
  for (let i=15; i<30; i++) result=learn({t:i*20,x:0,y:0,z:0})
  assert(result.through)
  assert(result.peak > 10)
})

check('skip all warm-ups and finish nine putts with direction assistance', () => {
  const f = fixture()
  const el = f.elements
  el.pro.onclick()
  el.calibrate.onclick()
  el.skipStep.onclick()
  el.stepButton.onclick()
  for (const v of [8,20,35]) for (let i=0; i<3; i++) putt(f,v)
  const p = f.run("calibration.profile('devicemotion')")
  assert(p.assisted && p.straight && p.tuned)
  assert.equal(el.stepProgress.value, 13)
  assert.equal(f.shots().length, 0)
})

check('left-hand profile learns a negative backswing and launches once', () => {
  const f = proGrip('left')
  f.touch('down')
  arc(-20).forEach(s => f.sample(s))
  f.touch('up')
  assert.equal(f.shots().length,1)
  assert.equal(f.shots()[0].data.scheme,'pro')
})

check('Pro one hold steers, locks the line, adds face and commits once', () => {
  const f = proGrip()
  assert(f.run("calibration.profile('devicemotion').tuned"))
  f.touch('down')
  for(let i=0; i<=20; i++) f.sample({ z:60 })
  f.touch('down',2)
  f.touch('up',2)
  f.elements.arcade.onclick()
  for(const s of arc()) f.sample({...s, y:3, z:15})
  f.touch('up')
  assert.equal(f.shots().length, 1)
  const shot = f.shots()[0].data
  assert.equal(shot.scheme,'pro')
  assert(Math.abs(shot.aimDeg - 20) < 0.01)
  assert(shot.deviation > 5 && shot.deviation <= 12)
  assert.equal(shot.turnId,'testTurn')
  assert(!f.emitted.some(e => e.type === 'aim_start' || e.type === 'orientation'))
  const previews = f.emitted.filter(e => e.type === 'swing_data' && e.data.power > 0)
  assert(previews.length && previews.every(e => e.data.aimDeg === shot.aimDeg))
  const report = sanitize(f.emitted.find(e => e.type === 'motion_attempt').data)
  assert.equal(report.scheme, 'pro')
  assert.equal(report.aimDeg, 20)
})

check('Pro aim alone and owner cancellation restore preview without a stroke', () => {
  const f = proGrip()
  for(const event of ['up','cancel']) {
    f.touch('down')
    for(let i=0;i<15;i++) f.sample({z:-60})
    f.touch(event)
    const last = f.emitted.filter(e => e.type === 'swing_data').pop()
    assert.equal(last.data.power, 0)
    assert(!last.data.aimDeg)
  }
  assert.equal(f.shots().length, 0)
})

check('Pro practice and calibration never send game inputs', () => {
  const f = proGrip()
  f.elements.practiceToggle.fire('click')
  f.touch('down')
  arc().forEach(s => f.sample(s))
  f.touch('up')
  assert(f.emitted.every(e => e.type === 'motion_attempt'))
  assert.match(f.elements.lastResult.textContent, /launch straight/)
})

check('Pro direction stays pinned at varying sample rates', () => {
  const p = { ...Motion.defaults, axis: [1,0,0], aim:[0,0,1], steering:[0,0,1] }
  for (const hz of [30,60,120]) {
    const read = Pro.stroke(p)
    for (let i=0;i<=hz;i++) read({ t:i*1000/hz, x:0,y:0,z:-12 })
    const hits = arc(20,hz).map(s => read({...s, t:s.t+1000+1000/hz}))
    const hit = hits.find(h => h.ok)
    assert(hit && Math.abs(hit.aimDeg + 12) < 0.001)
    assert(Math.abs(hit.power - 0.5) < 0.01)
    assert.equal(hits[hits.length - 1],hit)
  }
})

check('Pro learns shared steering and twist with no double counting', () => {
  const p = { ...Motion.defaults, axis:[1,0,0], steering:[0,1,0], aim:[0,1,0] }
  const read = Pro.stroke(p)
  for(let i=0;i<=40;i++) read({t:i*15,x:0,y:50,z:0})
  const result = arc().map(s => read({...s,t:s.t+620})).find(s => s.ok)
  assert(result)
  assert(Math.abs(result.aimDeg - 30) < 1e-6)
  assert.equal(result.face,0)
})

check('Pro power medians resist an outlier and inconsistent strengths keep standard power', () => {
  const directions = [[0,0,1],[0,0,-1],[0,1,0],[0,-1,0]].map(axis => ({axis}))
  const hits = [0.2,1.6,0.21,0.5,0.49,0.51,0.9,0.85,0.89].map(raw => ({raw,axis:[1,0,0]}))
  const fit = () => Pro.fit([...directions,...hits], [0,0,0])
  assert.deepEqual(fit().points, [0.21,0.5,0.89])
  hits[0].raw = 0.7
  assert.equal(fit().tuned, false)
  hits.slice(0,4).forEach(s => {s.axis = [-1,0,0]})
  assert.equal(fit().tuned,false)
})

check('Pro and Arcade keep independent grip hands across mode changes', () => {
  const f = fixture()
  f.elements.pro.onclick()
  f.elements.calibrate.onclick()
  f.elements.hand.value = 'left'
  f.elements.hand.onchange()
  f.elements.closeCalibration.onclick()
  f.elements.arcade.onclick()
  assert.equal(f.elements.hand.value, 'right')
  f.elements.pro.onclick()
  assert.equal(f.elements.hand.value, 'left')
})

check('warm-ups with the same turn and a long-axis stroke keep a usable Pro line', () => {
  const pose = {axis: [0.98,0.19,0]}
  const strokes = [0.3,0.4,0.35,0.9,0.8,0.85,1.2,1.3,1.25].map(raw => ({axis:[0,1,0],raw}))
  const p = Pro.fit([pose, pose, pose, pose, ...strokes], [0,0,0])
  assert.equal(p.tuned, true)
  assert.equal(p.straight, false)
  assert(Math.abs(Motion.dot(p.axis,p.aim)) < 1e-6)
  assert(arc(35,60,'y').map(Pro.stroke(p)).some(s => s.ok))
})

check('the guide waits at center during setup then moves on the cue', () => {
  const f = begin()
  assert.equal(f.elements.demo['data-phase'], 'settling')
  settle(f)
  assert.equal(f.elements.demo['data-phase'], 'swing')
  arc(12).forEach(s => f.sample(s))
  assert.equal(f.elements.demo['data-phase'], 'settling')
  assert(!/°|readings/.test(f.elements.calLive.textContent))
})
