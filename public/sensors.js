function createSensors(onSample) {
  const streams = new Map()
  const priority = ['gyroscope-api', 'devicemotion', 'orientation']
  let heading, prev, acceleration, gyro
  const triple = a => a && [a.x, a.y, a.z].every(Number.isFinite)
  const fresh = s => s && performance.now() - s.time < 220
  const source = () => priority.find(key => {
    const s = streams.get(key)
    return fresh(s) && s.samples.length >= 3
  })

  function feed(key, t, x, y, z) {
    if (![t, x, y, z].every(Number.isFinite)) return
    const s = streams.get(key) || { samples: [] }
    if (t <= s.t) return
    if (!fresh(s) || t - s.t > 200) s.samples = []
    const sample = { t, x, y, z }
    if (fresh(acceleration)) sample.acc = acceleration.value
    if (fresh(heading)) sample.orientation = heading.value
    s.samples.push(sample)
    while (s.samples[0].t < t - 500) s.samples.shift()
    s.time = performance.now()
    s.t = t
    streams.set(key, s)
    onSample(key, sample)
  }

  function orientation(e) {
    const { alpha, beta, gamma } = e
    const t = e.timeStamp || performance.now()
    if (Number.isFinite(alpha)) heading = { time: performance.now(), value: [alpha, beta, gamma] }
    if (![alpha, beta, gamma].every(Number.isFinite)) return
    const last = prev
    prev = { t, alpha, beta, gamma }
    if (!last || t <= last.t || t - last.t > 200) return
    const rate = k => (((e[k] - last[k] + 540) % 360) - 180) * 1000 / (t - last.t)
    feed('orientation', t, rate('beta'), rate('gamma'), rate('alpha'))
  }

  function motion(e) {
    const a = e.acceleration
    if (triple(a)) acceleration = { time: performance.now(), value: [a.x, a.y, a.z] }
    const r = e.rotationRate
    if (r) feed('devicemotion', e.timeStamp || performance.now(), r.beta, r.gamma, r.alpha)
  }

  function start() {
    window.addEventListener('deviceorientation', orientation)
    window.addEventListener('devicemotion', motion)
    if (!window.Gyroscope || gyro) return
    try {
      gyro = new Gyroscope({ frequency: 120 })
      const d = 180 / Math.PI
      gyro.addEventListener('reading', () => {
        if (triple(gyro)) feed('gyroscope-api', gyro.timestamp || performance.now(), gyro.x*d, gyro.y*d, gyro.z*d)
      })
      gyro.addEventListener('error', () => { gyro = null; streams.delete('gyroscope-api') })
      gyro.start()
    } catch { gyro = null }
  }

  return {
    start, source, samples: key => streams.get(key)?.samples || [],
    ready: key => fresh(streams.get(key)),
    heading: () => fresh(heading) ? heading.value[0] : null
  }
}
