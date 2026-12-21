const assert = require('assert').strict
const fs = require('fs')
const vm = require('vm')
const Motion = require('../public/motion')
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
      setAttribute: noop, style: {}, classList: { add: noop, remove: noop, toggle: noop }, querySelectorAll: () => [],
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
  for (const file of ['swing', 'hold', 'motion', 'sensors', 'diagnostics', 'calibration', 'controller']) {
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
  for (let i = 0; i < 90; i++) f.sample()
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
  assert.match(el.calServerStatus.textContent, /received #3/)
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
