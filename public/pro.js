const Pro = (function (motion) {
  const { dot } = motion
  const unit = v => v.map(n => n / (Math.hypot(...v) || 1))
  const subtract = (a, b) => a.map((n, i) => n - b[i])
  const reject = (v, axis) => unit(subtract(v, axis.map(n => n * dot(v, axis))))
  const pair = (left, right) => unit(subtract(left.axis, right.axis))
  const median = values => [...values].sort((a, b) => a - b)[1]
  const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v))

  const prompts = [
    ['Aim left', 'Turn your grip left as if aiming. Return to center without swinging.'],
    ['Aim right', 'Turn your grip right, then return to center.'],
    ['Face left', 'Twist the handle so the club face points left. Untwist to center.'],
    ['Face right', 'Twist the handle so the club face points right. Untwist to center.'],
    ...Array.from({ length: 9 }, (_, i) => [
      ['Gentle', 'Normal', 'Firm'][Math.floor(i / 3)] + ' putt ' + (i % 3 + 1),
      'Putt straight back and through. Keep the same grip.'
    ])
  ]

  function validate(hits, hit) {
    const i = hits.length
    if (i < 4) {
      if (hit.peak < 6) return 'Turn a little farther, then come back to center.'
      if (i % 2 && dot(hits[i - 1].axis, hit.axis) > -0.4)
        return 'Turn right first. Use Redo pair if the left example was off.'
      return
    }
    if (Math.abs(dot(pair(hits[0], hits[1]), hit.axis)) > 0.85)
      return 'Rock the phone back like a putter. Keep the aiming turn separate.'
    if (Math.abs(dot(pair(hits[2], hits[3]), hit.axis)) > 0.85)
      return 'Rock the phone back without twisting the handle.'
  }

  function fit(hits, bias) {
    const swings = hits.slice(4)
    const groups = swings.map(h => swings.filter(other => dot(h.axis, other.axis) >= 0.6))
    const group = groups.sort((a, b) => b.length - a.length)[0]
    if (group.length < 6) return null
    const axis = unit([0, 1, 2].map(i => group.reduce((sum, h) => sum + h.axis[i], 0)))
    const steering = pair(hits[0], hits[1])
    const shaft = pair(hits[2], hits[3])
    if (Math.max(Math.abs(dot(axis, steering)), Math.abs(dot(axis, shaft))) > 0.9) return null
    const aim = reject(steering, axis)
    const twist = reject(shaft, axis)
    const points = [0, 3, 6].map(i => median(swings.slice(i, i + 3).map(h => h.raw)))
    const tuned = points.every((v, i) => v > (points[i - 1] || 0) + 0.04)
    return { axis, aim, twist, bias, steering, tuned, points: tuned ? points : [0.24, 0.54, 0.9] }
  }

  function stroke(profile, scale = 1) {
    const { bias, axis, aim, steering } = profile
    const back = reject(axis, steering)
    const read = motion.stroke(profile, scale)
    let previous, lastAimRate = 0, aimDeg = 0, candidate = [], locked = false
    let travel = 0, frozen, hit

    return sample => {
      if (hit) return hit
      if (!locked) {
        const rate = subtract([sample.x, sample.y, sample.z], bias)
        const dt = previous ? (sample.t - previous.t) / 1000 : 0
        if (previous && (!(dt > 0) || dt > 0.2)) throw Error('Sensor gap. Try again.')
        const steer = dot(rate, aim)
        const roll = dot(rate, back)
        const takingBack = roll > 5 && roll > Math.abs(steer) * 0.6
        if (takingBack) {
          if (!candidate.length) frozen = aimDeg
          candidate.push(sample)
          travel += roll * dt
        } else {
          candidate = []
          travel = 0
        }
        aimDeg = clamp(aimDeg + (lastAimRate + steer) * 0.5 * dt, 90)
        lastAimRate = steer
        previous = sample
        if (travel < 1.5 || candidate.length < 2) {
          return { ok: false, phase: 'aim', aimDeg, face: 0, power: 0, reason: 'Start your backswing' }
        }
        locked = true
        for (const earlier of candidate.slice(0, -1)) read(earlier)
        candidate = []
      }
      const result = read(sample)
      const state = { ...result, phase: result.ok ? 'contact' : 'swing', aimDeg: frozen }
      if (state.ok) hit = state
      return state
    }
  }

  return { prompts, validate, fit, stroke }
})(typeof module !== 'undefined' && module.exports ? require('./motion') : Motion)

if (typeof module !== 'undefined') module.exports = Pro
