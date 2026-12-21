function createCalibration(sensors, record) {
  let audio
  function cue(hz) {
    if (!audio || audio.state !== 'running') return
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.frequency.value = hz
    volume.gain.value = 0.08
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.18)
    tone.connect(volume).connect(audio.destination)
    tone.start()
    tone.stop(audio.currentTime + 0.2)
  }
  const dialog = document.getElementById('calibration')
  const action = document.getElementById('stepButton')
  const title = document.getElementById('stepTitle')
  const guide = document.getElementById('stepGuide')
  const reading = document.getElementById('stepStatus')
  const meter = document.getElementById('stepProgress')
  const hand = document.getElementById('hand')
  const reset = document.getElementById('resetProfile')
  const steps = [
    ['Hold still', 'Hold your usual grip at the imaginary ball for two seconds.'],
    ['Backswing', 'Move slowly back, pause at the top and return to the ball.'],
    ['Repeat backswing', 'Repeat the same arc. Pause at the top and return.'],
    ['Turn the face left', 'Twist the handle toward your left, pause and return to center.'],
    ['Turn the face right', 'Twist the handle toward your right, pause and return to center.'],
    ...Array.from({ length: 9 }, (_, i) => [
      ['Gentle', 'Normal', 'Firm'][Math.floor(i / 3)] + ' putt · ' + (1 + i % 3) + '/3',
      'Swing back and through the ball once. Finish naturally.'
    ])
  ]
  hand.value = storageGet('putt.hand') || 'right'
  const key = source => ['putt.profile.v1', source, hand.value, screen.orientation?.angle ?? window.orientation ?? 0].join('.')
  function profile(source) {
    try {
      const p = JSON.parse(storageGet(key(source)))
      if (p && ['axis','bias','twist','points'].every(k => Array.isArray(p[k]) && p[k].length === 3 && p[k].every(Number.isFinite)) &&
        p.points.every((v, i) => v > (p.points[i-1] || 0))) return p
    } catch {}
    return null
  }

  let index, source, token, timer, samples, pose, bias, axes, values
  function show(message = '') {
    clearInterval(timer)
    samples = null
    const done = index === steps.length
    const step = done ? ['Swing saved', 'Try your new grip in Practice. You can recalibrate at any time.'] : steps[index]
    title.textContent = step[0]
    guide.textContent = step[1]
    reading.textContent = message || (done ? 'Ready to play' : 'Get in position after tapping Start.')
    meter.value = index
    action.disabled = false
    action.textContent = done ? 'Done' : message ? 'Retry step' : 'Start step ' + (index + 1) + ' of ' + steps.length
    hand.disabled = index !== 0
    reset.disabled = index !== 0 || !profile(sensors.source())
  }

  function complete() {
    record('calibration', steps[index][0], samples, source)
    try {
      if (samples.length < 10 || samples[samples.length - 1].t - samples[0].t < 1500 ||
          samples.some((s, i) => i && s.t - samples[i - 1].t > 200)) throw Error('Incomplete readings. Keep this page open.')
      if (!index) {
        bias = Motion.baseline(samples)
        if (!bias) throw Error('Keep the phone still during recording.')
      } else if (index <= 4) {
        pose[index] = Motion.pose(samples, bias)
        if (index === 2 && Motion.dot(pose[1], pose[2]) < 0.8) throw Error('Repeat the first direction.')
        if (index === 3 && Math.abs(Motion.dot(pose[1], pose[3])) > 0.65) throw Error('Twist the handle without swinging.')
        if (index === 4) axes = Motion.axes(pose[1], pose[2], pose[3], pose[4])
      } else {
        const read = Motion.stroke({ ...axes, bias })
        const hit = samples.map(read).find(s => s.ok)
        if (!hit) throw Error('No crossing. Swing back and through.')
        values[index - 5] = hit.raw
        if (index === steps.length - 1) {
          let points
          try { points = Motion.anchors(values) }
          catch (e) { index = 5; values = []; throw e }
          storageSet(token, JSON.stringify({ ...axes, bias, points }))
          if (!profile(source)) throw Error('Allow site storage to save calibration.')
        }
      }
      index++
      show()
    } catch (e) { show(e.message) }
  }

  action.onclick = () => {
    if (index === steps.length) return dialog.close()
    const Audio = window.AudioContext || window.webkitAudioContext
    if (Audio) {
      try {
        audio ||= new Audio()
        audio.resume().catch(() => {})
      } catch {}
    }
    if (!index) {
      source = sensors.source()
      token = key(source)
      storageSet('putt.hand', hand.value)
    }
    if (!source || !sensors.ready(source)) return show('Waiting for motion. Check permissions and retry.')
    if (token !== key(source)) return close()
    hand.disabled = reset.disabled = action.disabled = true
    const start = performance.now() + 2000
    const duration = index === 0 ? 2000 : 3500
    reading.textContent = 'Get ready · 2'
    timer = setInterval(() => {
      const dt = performance.now() - start
      if (token !== key(source)) return close()
      if (dt < 0) reading.textContent = 'Get ready · ' + Math.ceil(-dt / 1000)
      else if (dt < duration) {
        if (!samples) { samples = []; cue(880) }
        reading.textContent = 'Recording · ' + Math.ceil((duration - dt) / 1000)
      } else if (samples) { cue(440); complete() }
      else show('Recording interrupted. Try again.')
    }, 50)
  }

  function close() {
    clearInterval(timer)
    samples = null
    if (dialog.open) dialog.close()
  }
  hand.onchange = () => { storageSet('putt.hand', hand.value); show() }
  reset.onclick = () => { storageSet(key(sensors.source()), ''); show('Saved swing cleared.') }
  document.getElementById('closeCalibration').onclick = close
  dialog.oncancel = close
  return {
    profile, key, close,
    active: () => dialog.open,
    open() {
      index = 0
      pose = []
      values = []
      show()
      dialog.showModal()
    },
    feed(src, sample) {
      if (samples && src === source) samples.push(sample)
    }
  }
}
