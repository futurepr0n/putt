import assert from 'node:assert/strict'
import { tours } from '../public/js/course/Tours.js'
import { flight } from '../public/js/ui/Flight.js'

let checked = 0
for (const [theme,tour] of Object.entries(tours)) {
  for (const hole of tour.holes) {
    const place = flight(theme,hole)
    let previous = place(0)
    for (let i=1;i<=960;i++) {
      const {eye,focus} = place(i/960)
      assert.ok([...eye,...focus].every(Number.isFinite),hole.name)
      assert.ok(eye[1]>.3,hole.name)
      const step = Math.hypot(...eye.map((v,j)=>v-previous.eye[j]))
      assert.ok(step<.25,hole.name+' camera jump '+step)
      previous = {eye,focus}
    }
    const [x,z] = hole.cup
    assert.ok(Math.hypot(previous.focus[0]-x,previous.focus[2]-z)<.001,hole.name)
    checked++
  }
}
assert.equal(checked,36)
const castle = flight('twilight',tours.twilight.holes[0])(.5)
assert.ok(Math.abs(castle.eye[0])<.4 && castle.eye[1]<1 && Math.abs(castle.eye[2])<.5)
console.log(checked,'flyover routes end at the cup')
