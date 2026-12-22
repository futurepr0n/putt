import assert from 'node:assert/strict'
import { tours } from '../public/js/course/Tours.js'
import { PlayerManager } from '../public/js/core/PlayerManager.js'

globalThis.window = { THREE: {} }
const { Game } = await import('../public/js/core/Game.js')
const noop = () => {}
const timeout = globalThis.setTimeout
try {
  globalThis.setTimeout = fn => fn()
  const layouts = new Set()
  for (const [theme, tour] of Object.entries(tours)) {
    const players = new PlayerManager()
    const { player } = players.addOrReconnect('p', 'Player')
    const pars = tour.holes.map(h => h.par)
    assert.equal(pars.length, 9)
    assert.equal(new Set(tour.holes.map(h => h.name)).size, 9)
    let results, turn
    const game = Object.assign(Object.create(Game.prototype), {
      theme, tour, players, pars, currentCourse: 0,
      sceneManager: { focusOn: noop },
      courseManager: { createCourse: noop, tee: { getPosition: noop } },
      uiManager: {
        updateCourseInfo: noop, updateScoreboard: noop, hideAim: noop, showHoleResults: noop,
        showGameComplete: standings => { results = standings }
      },
      socketManager: { emitTurn: data => { turn = data }, emitStatus: noop },
      advanceTurn: noop
    })
    game.startHole()
    for (const [index, hole] of tour.holes.entries()) {
      assert.equal(game.currentCourse, index)
      assert.equal(game.par, hole.par)
      assert.ok(hole.par >= 2 && hole.par <= 5)
      if (hole.outline) {
        layouts.add(JSON.stringify(hole.outline))
        assert.ok(hole.outline.every(([x,z]) => Math.abs(x) <= 4 && Math.abs(z) <= 8))
      }
      player.strokes = hole.par
      players.markHoled(player.id)
      game.endHole()
      assert.equal(!!results, index === 8)
    }
    assert.equal(turn.phase, 'game_over')
    assert.equal(turn.hole, 9)
    assert.deepEqual(player.scores, pars)
    assert.equal(results[0].toPar, 0)
    assert.equal(results[0].played, 9)
    console.log(tour.name, results[0].total, 'strokes at par')
  }
  assert.equal(layouts.size, 33)
} finally {
  globalThis.setTimeout = timeout
}
