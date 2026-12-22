export function flight(theme,hole) {
  const points = hole.route || [hole.tee, ...{
    mill: [[.45,-2],[.45,1]],
    garden: [[.6,-2],[-.35,0],[-1.7,2]],
    harbor: [[1.6,-2],[2,0],[1.3,3]]
  }[theme], hole.cup]
  const lengths = points.slice(1).map(([x,z],i) => Math.hypot(x-points[i][0],z-points[i][1]))
  const length = lengths.reduce((sum,n)=>sum+n,0)
  function at(distance) {
    for (let i=0;i<lengths.length;i++) {
      const [x,z] = points[i]
      const [u,v] = points[i+1]
      if (distance<=lengths[i] || i===lengths.length-1) {
        return [x+(u-x)*distance/lengths[i],z+(v-z)*distance/lengths[i]]
      }
      distance -= lengths[i]
    }
  }
  const castle = hole.obstacles.find(o=>o.type==='castle')
  const pass = castle && castle.z === 0
  return t => {
    const distance = t*length
    const [x,z] = at(distance)
    const [fx,fz] = at(Math.min(length,distance+3.3))
    const [bx,bz] = at(distance-1.8)
    const heading = Math.atan2(fx-bx,fz-bz)
    const sway = 2.6*Math.sin(t*2*Math.PI+.8)
    const back = 1.2 + 5.3*(1-t)**1.4
    const height = 5.8+1.3*Math.sin(t*Math.PI)-1.8*t**4
    const eye = [x-Math.sin(heading)*back+Math.cos(heading)*sway,height,z-Math.cos(heading)*back-Math.sin(heading)*sway]
    const focus = [fx,.48*(1-t**4),fz]
    if (pass) {
      const k = Math.min(1,Math.max(0,(5-Math.abs(z-castle.z))/3))
      const blend = k*k*(3-2*k)
      eye[0] += (castle.x-eye[0])*blend
      eye[1] += (.45-eye[1])*blend
      eye[2] = z - Math.max(0,-z-2)*1.25
    }
    return {eye,focus}
  }
}
