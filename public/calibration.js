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
  const steps = ['Gentle putt', 'Normal putt', 'Firm putt']
  const skip = document.getElementById('skipStep')
  const live = document.getElementById('calLive')
  hand.value = storageGet('putt.hand') || 'right'
  const key = source => ['putt.profile.v1', source, hand.value, screen.orientation?.angle ?? window.orientation ?? 0].join('.')
  const memory = new Map()
  function profile(source) {
    try {
      const p = memory.get(key(source)) || JSON.parse(storageGet(key(source)))
      if (p && ['axis','bias','twist','points'].every(k => Array.isArray(p[k]) && p[k].length === 3 && p[k].every(Number.isFinite)) &&
        p.points.every((v, i) => v > (p.points[i-1] || 0))) return p
    } catch {}
    return null
  }

  let source, token, timer, phase, start, samples, bias, learn, result, hits
  function ready(message = '') {
    clearInterval(timer)
    phase = 'ready'
    meter.value = hits.length
    title.textContent = hits.length ? steps[hits.length] : 'Three practice putts'
    guide.textContent = hits.length ? 'Return to your starting position. Your earlier putts are saved.' :
      'One tap starts the sequence. Hold still at the ball, then putt gently, normally and firmly at the prompts.'
    reading.textContent = message || 'No buttons to hold. No shots count.'
    live.textContent = ''
    action.disabled = false
    action.textContent = message ? 'Try again' : 'Start calibration'
    hand.disabled = hits.length > 0
    reset.disabled = hand.disabled || !profile(sensors.source())
    skip.hidden = !hits.length
  }

  function report(ok, reason) {
    record('calibration', reason, samples, source, {
      step: hits.length + 1, phase, ok, peak: result?.peak, axis: result?.axis
    })
  }

  function fail(reason) {
    report(false, reason)
    ready(reason)
  }

  function save() {
    clearInterval(timer)
    const p = Motion.fitGrip(hits, bias, profile(source))
    memory.set(token, p)
    const json = JSON.stringify(p)
    storageSet(token, json)
    phase = 'done'
    meter.value = 3
    title.textContent = 'Grip calibrated'
    guide.textContent = (p.tuned ? 'Custom power curve.' : 'Standard power curve. Your swing direction is saved.') +
      (p.straight ? ' Straight aim assist is on.' : '') + ' Try a putt in Practice.'
    reading.textContent = storageGet(token) === json ? 'Saved on this phone' : 'Saved for this tab only'
    live.textContent = hits.map(h => Math.round(h.peak) + '°').join('  ·  ')
    action.disabled = false
    action.textContent = 'Done'
    skip.hidden = true
  }

  function prepare() {
    phase = 'settling'
    start = performance.now()
    samples = []
    result = null
    title.textContent = steps[hits.length] + ' · ' + (hits.length + 1) + '/3'
    guide.textContent = 'Hold the phone still at the ball. Wait for the high tone.'
    reading.textContent = hits.length ? 'Return to the ball' : 'Getting ready'
    live.textContent = hits.length ? 'Last backswing ' + Math.round(hits[hits.length - 1].peak) + '°' : ''
    action.disabled = reset.disabled = hand.disabled = true
    action.textContent = 'Listening for motion'
    skip.hidden = true
    clearInterval(timer)
    timer = setInterval(() => {
      const elapsed = performance.now() - start
      if (key(source) !== token) {
        report(false, 'Screen rotated')
        hits = []
        return ready('Screen rotated. Start again in your preferred grip.')
      }
      if (elapsed > 800 && !sensors.ready(source)) return fail('Sensor stopped. Check motion access and retry.')
      if (phase === 'settling' && elapsed > 9000) return fail('Rest your hands briefly before swinging.')
      if (phase === 'swing' && elapsed > 8000) {
        return fail(result?.peak >= 3 ? 'Swing past the starting point in one smooth motion.' : 'Rock the phone back a little farther, then swing through.')
      }
    }, 100)
  }

  function feed(src, sample) {
    if (src !== source || !['settling', 'swing'].includes(phase)) return
    if (key(source) !== token) return
    const last = samples[samples.length - 1]
    samples.push(sample)
    if (last && sample.t - last.t > 200) return fail('Motion readings paused. Try again.')
    if (phase === 'settling') {
      if (performance.now() - start < 1200) return
      const recent = samples.filter(s => sample.t - s.t <= 450)
      if (recent.length < 8 || sample.t - recent[0].t < 340) return
      const stable = recent.filter(s => Math.hypot(s.x, s.y, s.z) <= 8)
      const still = stable.length >= recent.length * 0.85 && Motion.baseline(stable)
      if (!still) {
        reading.textContent = 'Hold still for half a second'
        return
      }
      bias = still
      learn = Motion.learnSwing(bias)
      samples = [sample]
      learn(sample)
      phase = 'swing'
      start = performance.now()
      cue(880)
      guide.textContent = 'Swing back and through the imaginary ball. Let the phone tilt with your hands.'
      reading.textContent = 'Swing now'
      live.textContent = 'Waiting for backswing'
      return
    }
    result = learn(sample)
    if (result.peak > 100) return fail('Use a smaller putting motion.')
    if (samples.length % 4 === 0) live.textContent = Math.round(result.peak) + '° back · ' + samples.length + ' readings'
    if (!result.through) return
    report(true, 'Through ball')
    hits.push(result)
    meter.value = hits.length
    cue(440)
    if (hits.length === steps.length) save()
    else prepare()
  }

  action.onclick = () => {
    if (phase === 'done') return close()
    if (phase !== 'ready') return
    const Audio = window.AudioContext || window.webkitAudioContext
    if (Audio) {
      try {
        audio ||= new Audio()
        audio.resume().catch(() => {})
      } catch {}
    }
    if (!hits.length) {
      source = sensors.source()
      token = key(source)
      storageSet('putt.hand', hand.value)
    }
    samples = []
    result = null
    if (!source || !sensors.ready(source)) {
      if (hits.length && sensors.source()) {
        hits = []
        return fail('Sensor changed. Start again with the new source.')
      }
      return fail('No motion readings. Check permissions and retry.')
    }
    prepare()
  }

  function close() {
    if (phase === 'settling' || phase === 'swing') report(false, 'Interrupted')
    phase = 'closed'
    clearInterval(timer)
    samples = []
    if (dialog.open) dialog.close()
  }
  skip.onclick = () => { if (phase === 'ready' && hits.length) save() }
  hand.onchange = () => { storageSet('putt.hand', hand.value); ready() }
  reset.onclick = () => {
    const id = key(sensors.source())
    memory.delete(id)
    storageSet(id, '')
    ready('Saved grip cleared.')
  }
  document.getElementById('closeCalibration').onclick = close
  dialog.oncancel = close
  return {
    profile, key, close, feed,
    active: () => dialog.open,
    open() {
      hits = []
      ready()
      dialog.showModal()
    }
  }
}
