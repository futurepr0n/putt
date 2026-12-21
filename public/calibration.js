function createCalibration(sensors, record, isPro) {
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
  const arcadeSteps = ['Gentle putt', 'Normal putt', 'Firm putt']
  const demo = document.getElementById('demo')
  let steps, pro
  const skip = document.getElementById('skipStep')
  const live = document.getElementById('calLive')
  const handKey = () => isPro() ? 'putt.pro.hand' : 'putt.hand'
  function selectHand() {
    hand.value = storageGet(handKey()) || 'right'
  }
  selectHand()
  const key = source => [isPro() ? 'putt.pro.v1' : 'putt.profile.v1', source, hand.value, screen.orientation?.angle ?? window.orientation ?? 0].join('.')
  const memory = new Map()
  function profile(source) {
    try {
      const p = memory.get(key(source)) || JSON.parse(storageGet(key(source)))
      const fields = ['axis','bias','twist','points']
      if (isPro()) fields.push('aim', 'steering')
      if (p && fields.every(k => Array.isArray(p[k]) && p[k].length === 3 && p[k].every(Number.isFinite)) &&
        p.points.every((v, i) => v > (p.points[i-1] || 0))) return p
    } catch {}
    return null
  }

  let source, token, timer, phase, start, samples, bias, learn, result, hits
  const rehearsal = () => pro && hits.length < 4
  const turning = () => rehearsal() && hits.length >= 2

  function illustrate() {
    const index = hits.length
    const side = turning() ? (index === 2 ? 'left' : 'right') : hand.value
    const strength = pro ? Math.floor((index - 4) / 3) : index
    demo.hidden = false
    demo.setAttribute('data-phase', phase)
    demo.setAttribute('data-kind', turning() ? 'turn' : rehearsal() ? 'back' : 'putt')
    demo.setAttribute('data-side', side)
    demo.style.setProperty('--reach', ['14deg', '24deg', '36deg'][strength] || '24deg')
    if (turning()) return Pro.prompts[index][1]
    if (rehearsal()) return 'Rock the phone to your ' + side + ', pause, then bring it back to the ball.'
    return 'Rock back to your ' + side + ', then swing through the ball toward your ' +
      (side === 'left' ? 'right.' : 'left.')
  }

  function ready(message = '') {
    clearInterval(timer)
    phase = 'ready'
    meter.value = hits.length
    title.textContent = hits.length || message ? steps[hits.length] : pro ? 'Pro calibration' : 'Three practice putts'
    const instruction = illustrate()
    guide.textContent = hits.length || message ? instruction :
      pro ? 'Two backswings, two gentle twists, then nine putts. Follow the moving phone.' :
      'Follow the phone for a gentle, normal and firm putt.'
    reading.textContent = message || 'Start with the phone still'
    live.textContent = hits.some(Boolean) ? 'Your earlier movements are saved.' : 'Choose your grip. No buttons to hold.'
    action.disabled = false
    action.textContent = message ? 'Try again' : 'Start calibration'
    hand.disabled = hits.some(Boolean)
    reset.disabled = hand.disabled || !profile(sensors.source())
    skip.hidden = pro ? !rehearsal() : !hits.length
    skip.textContent = pro ? 'Skip to putts' : 'Use saved putts'
  }

  function report(ok, reason) {
    record('calibration', reason, samples, source, {
      scheme: pro ? 'pro' : 'arcade', step: hits.length + 1, phase, ok, peak: result?.peak, axis: result?.axis
    })
  }

  function fail(reason) {
    report(false, reason)
    ready(reason)
  }

  function save() {
    clearInterval(timer)
    const p = pro ? Pro.fit(hits, bias, profile(source)) : Motion.fitGrip(hits, bias, profile(source))
    demo.hidden = true
    memory.set(token, p)
    const json = JSON.stringify(p)
    storageSet(token, json)
    phase = 'done'
    meter.value = steps.length
    title.textContent = pro ? 'Pro grip calibrated' : 'Grip calibrated'
    guide.textContent = (p.tuned ? 'Custom power curve.' : 'Standard power curve. Your swing direction is saved.') +
      (p.straight ? ' Straight aim assist is on.' : '') + ' Try a putt in Practice.'
    reading.textContent = storageGet(token) === json ? 'Saved on this phone' : 'Saved for this tab only'
    live.textContent = p.assisted ? 'Use a small turn to aim. Twist correction is off for this grip.' : 'Your practice putts are ready to try.'
    action.disabled = false
    action.textContent = 'Done'
    skip.hidden = true
  }

  function prepare() {
    phase = 'settling'
    start = performance.now()
    samples = []
    result = null
    title.textContent = steps[hits.length] + ' · ' + (hits.length + 1) + '/' + steps.length
    guide.textContent = illustrate()
    reading.textContent = hits.length ? 'Return to center and hold still' : 'Hold still at the ball'
    live.textContent = hits[hits.length - 1] ? '✓ Got it. Wait for the next high tone.' : 'Wait for the high tone.'
    action.disabled = reset.disabled = hand.disabled = true
    action.textContent = 'Listening for motion'
    skip.hidden = !rehearsal()
    skip.textContent = 'Skip to putts'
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
        if (rehearsal()) return fail('Try the movement shown, or skip to putts.')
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
      if (performance.now() - start < (pro ? 2100 : 1200)) return
      const recent = samples.filter(s => sample.t - s.t <= 450)
      if (recent.length < 8 || sample.t - recent[0].t < 340) return
      const stable = recent.filter(s => Math.hypot(s.x, s.y, s.z) <= 8)
      const still = stable.length >= recent.length * 0.85 && Motion.baseline(stable)
      if (!still) {
        reading.textContent = 'Hold still for half a second'
        return
      }
      bias = still
      learn = rehearsal() ? Motion.learnPose(bias) : Motion.learnSwing(bias)
      samples = [sample]
      learn(sample)
      phase = 'swing'
      demo.setAttribute('data-phase', phase)
      start = performance.now()
      cue(880)
      reading.textContent = turning() ? (hits.length === 2 ? 'Turn left now' : 'Turn right now') :
        rehearsal() ? 'Swing back now' : 'Swing now'
      live.textContent = turning() ? 'Twist gently and pause.' : 'Follow the gold arrow.'
      return
    }
    result = learn(sample)
    if (result.peak > 100) return fail('Try a smaller movement.')
    if (samples.length % 4 === 0) {
      if (rehearsal()) {
        live.textContent = result.peak >= 5 ? 'Good. Pause or come back to center.' :
          turning() ? 'Turn the screen a little farther.' : 'Rock back a little farther.'
      } else {
        live.textContent = result.peak < 3 ? 'Rock back a little farther.' :
          result.returning ? 'Keep going through the ball.' : 'Now swing forward.'
      }
    }
    if (!result.through) return
    report(true, rehearsal() ? 'Pose recorded' : 'Through ball')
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
    if (!hits.some(Boolean)) {
      source = sensors.source()
      token = key(source)
      storageSet(handKey(), hand.value)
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
  skip.onclick = () => {
    if (!pro) {
      if (phase === 'ready' && hits.length) save()
      return
    }
    if (!rehearsal()) return
    if (phase !== 'ready') report(false, 'Skipped warm-up')
    while (hits.length < 4) hits.push(null)
    ready('Warm-up skipped. Ready for gentle putts.')
    action.textContent = 'Start putts'
  }
  hand.onchange = () => {
    storageSet(handKey(), hand.value)
    ready()
  }
  reset.onclick = () => {
    const id = key(sensors.source())
    memory.delete(id)
    storageSet(id, '')
    ready('Saved grip cleared.')
  }
  document.getElementById('closeCalibration').onclick = close
  dialog.oncancel = close
  return {
    profile, key, close, feed, selectHand,
    active: () => dialog.open,
    open() {
      pro = isPro()
      steps = pro ? Pro.prompts.map(p => p[0]) : arcadeSteps
      meter.max = steps.length
      hits = []
      ready()
      dialog.showModal()
    }
  }
}
