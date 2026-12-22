function createDiagnostics(socket, makeId) {
  const toggle = document.getElementById('serverCapture')
  const status = document.getElementById('serverStatus')
  const modal = document.getElementById('calServerStatus')
  const session = makeId().slice(0, 8)
  let latest = 0
  toggle.checked = storageGet('putt.serverCapture') !== 'off'
  function show(message) {
    const text = toggle.checked ? message + ' · ' + session : 'Server recording off'
    status.textContent = text
    modal.textContent = toggle.checked ? message.split(' #')[0] : 'Server recording off'
  }
  toggle.onchange = () => {
    latest++
    storageSet('putt.serverCapture', toggle.checked ? 'on' : 'off')
    show('Recording ready')
  }
  show('Recording ready')

  return function send(mode, reason, samples, source, meta) {
    if (!toggle.checked) return
    const seq = ++latest
    if (!socket.connected) return show('Offline · not sent')
    const origin = samples[0]?.t || 0
    const count = Math.min(96, samples.length)
    const round = x => Math.round(x * 10) / 10
    const trace = Array.from({ length: count }, (_, i) => {
      const s = samples[Math.round(i * (samples.length - 1) / Math.max(1, count - 1))]
      return [Math.round(s.t - origin), ...[s.x, s.y, s.z, ...(s.acc || [])].map(round)]
    })
    const summary = meta.summary || {}
    const gap = samples.reduce((max, s, i) => i ? Math.max(max, s.t - samples[i - 1].t) : 0, 0)
    const data = {
      session, seq, mode, scheme: meta.scheme, aimDeg: summary.aimDeg, reason, source: source || 'none', trace,
      attemptId: summary.attemptId || makeId(), step: meta.step,
      ok: summary.ok ?? meta.ok, samples: samples.length, maxGap: Math.round(gap),
      duration: Math.round((samples[samples.length - 1]?.t || origin) - origin),
      backswing: summary.backswing ?? meta.peak, power: summary.power, face: summary.face,
      contacts: summary.contacts, model: summary.model, calibrated: summary.calibrated,
      decisionMs: summary.decisionMs, axis: meta.axis, phase: meta.phase
    }
    if (meta.saved) {
      data.points = meta.saved.points
      data.axis = meta.saved.axis
      data.twist = meta.saved.twist
      data.aim = meta.saved.aim
    }
    data.endAngle = meta.endAngle
    show('Sending attempt')
    socket.timeout(5000).emit('motion_attempt', data, (err, saved) => {
      if (seq === latest) show(!err && saved ? 'Server received #' + seq : 'Upload not confirmed')
    })
  }
}
