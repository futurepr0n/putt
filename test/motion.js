const assert = require('assert').strict
const fs = require('fs')
const vm = require('vm')
const Motion = require('../public/motion')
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
  const y = [0, -1, 0], x = [1, 0, 0]
  const p = { ...Motion.axes(y, y, x, [-1, 0, 0]), bias: [0, 0, 0] }
  assert(!replay(arc(20, 60, 'y'), p))
  assert(!replay(arc(), p))
  const swings = [8, 20, 35].map(v => arc(-v, 60, 'y'))
  p.points = Motion.anchors(swings.flatMap(a => Array(3).fill(replay(a, p).raw)))
  assert.deepEqual(swings.map(a => Math.round(replay(a, p).power * 100)), [24, 54, 90])
  assert.throws(() => Motion.axes(y, y, y, y))
  assert.throws(() => Motion.anchors(Array(9).fill(1)))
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
  const socket = { connected: true, on(type, fn) { callbacks[type] = fn }, emit(type, data) { emitted.push({ type, data, clock }) } }
  const context = vm.createContext({
    window, document, screen: {}, navigator: {}, URLSearchParams, performance: { now: () => clock },
    crypto: require('crypto').webcrypto || { getRandomValues: a => require('crypto').randomFillSync(a) },
    io: () => socket, localStorage: { getItem: k => storage[k], setItem: (k,v) => { storage[k] = v } },
    setTimeout: fn => { timers.set(++next, fn); return next },
    setInterval: fn => { timers.set(++next, fn); return next },
    clearTimeout: id => timers.delete(id), clearInterval: id => timers.delete(id)
  })
  const run = code => vm.runInContext(code, context)
  for (const file of ['swing', 'hold', 'motion', 'sensors', 'calibration', 'controller']) {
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
check('practice remains local and JSON is opt-in', () => {
  const f = fixture()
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
check('all calibration steps, source binding and reset', () => {
  const f = fixture()
  const el = f.elements
  el.calibrate.onclick()
  const moves = [[], arc().slice(0, 37), arc().slice(0, 37), arc(20,60,'y').slice(0,37), arc(-20,60,'y').slice(0,37),
    ...[8,20,35].flatMap(v => Array(3).fill(arc(v)))]
  moves.forEach((move, i) => {
    el.stepButton.onclick()
    f.tick(2010)
    for (let j = 0; j < (i ? 210 : 120); j++) f.sample(move[j])
    f.tick(10)
    assert.equal(el.stepProgress.value, i + 1, el.stepStatus.textContent)
  })
  assert(f.run("calibration.profile('devicemotion')"))
  assert(!f.run("calibration.profile('orientation')"))
  el.stepButton.onclick()
  el.calibrate.onclick()
  el.resetProfile.onclick()
  assert(!f.run("calibration.profile('devicemotion')"))
  assert.equal(f.emitted.length, 0)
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
  assert(!f.emitted.find(e => e.type === 'swing_log').data.trace)
})
