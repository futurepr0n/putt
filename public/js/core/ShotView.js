const { Vector3 } = window.THREE

export function frameShot(camera, target, ball, angle, dt) {
  const x = Math.sin(angle), z = Math.cos(angle)
  const k = 1 - Math.exp(-dt * 5)
  const y = Math.max(0, (ball.y || 0) - .08)
  const distance = camera.aspect < 1 ? 5.6 : 4.8
  camera.position.lerp(new Vector3(ball.x - x * distance, y + 2.95, ball.z - z * distance), k)
  target.lerp(new Vector3(ball.x + x * 2.4, y + .27, ball.z + z * 2.4), k)
  camera.lookAt(target)
}
