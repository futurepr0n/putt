function sanitizeAttempt(data) {
  if (!data || !['calibration', 'practice', 'live'].includes(data.mode) ||
      !['gyroscope-api', 'devicemotion', 'orientation', 'none'].includes(data.source) ||
      typeof data.session !== 'string' || !/^[a-f0-9]{8}$/.test(data.session) ||
      typeof data.attemptId !== 'string' || !/^[a-f0-9]{24}$/.test(data.attemptId) ||
      typeof data.ok !== 'boolean' || !Array.isArray(data.trace) || data.trace.length > 96) return null
  const log = { v: 2, session: data.session, attemptId: data.attemptId, mode: data.mode, source: data.source, ok: data.ok }
  if (data.scheme === 'arcade' || data.scheme === 'pro') log.scheme = data.scheme
  for (const k of ['aimDeg', 'seq', 'step', 'samples', 'maxGap', 'duration', 'backswing', 'power', 'face', 'contacts', 'decisionMs', 'endAngle']) {
    if (Number.isFinite(data[k]) && Math.abs(data[k]) <= 1e6) log[k] = Math.round(data[k] * 100) / 100
  }
  for (const k of ['reason', 'phase', 'model']) {
    if (typeof data[k] === 'string') log[k] = data[k].replace(/[\r\n]/g, ' ').slice(0, 80)
  }
  if (typeof data.calibrated === 'boolean') log.calibrated = data.calibrated
  for (const k of ['axis', 'twist', 'aim', 'points']) {
    const a = data[k]
    if (Array.isArray(a) && a.length === 3 && a.every(v => Number.isFinite(v) && Math.abs(v) <= (k === 'points' ? 20 : 1))) {
      log[k] = a.map(v => Math.round(v * 1000) / 1000)
    }
  }
  let last = 0
  for (const row of data.trace) {
    if (!Array.isArray(row) || ![4, 7].includes(row.length) || row[0] < last ||
        !row.every(v => Number.isFinite(v) && Math.abs(v) <= 60000)) return null
    last = row[0]
  }
  log.trace = data.trace.map(row => row.map(v => Math.round(v * 10) / 10))
  return log
}

module.exports = sanitizeAttempt
