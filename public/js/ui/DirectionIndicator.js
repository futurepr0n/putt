const T = window.THREE

const pointerLength = 1.6

function createPointer() {
  const vertices = [], colors = []
  const ink = 0x112537, bronze = 0xad4b18, gold = 0xffad22, cream = 0xffec98
  const midpoint = (a,b) => a.map((v,i) => (v+b[i])/2)
  function triangle(tint,a,b,c,depth) {
    if (depth) {
      const ab = midpoint(a,b), bc = midpoint(b,c), ca = midpoint(c,a)
      triangle(tint,a,ab,ca,depth-1)
      triangle(tint,ab,b,bc,depth-1)
      triangle(tint,ca,bc,c,depth-1)
      triangle(tint,ab,bc,ca,depth-1)
      return
    }
    for (const [x,y,z] of [a,b,c]) {
      const t = (z+.57)/1.16
      const lift = .26 * Math.sin(Math.PI * t * .8)
      vertices.push(x,y+lift,(t-.5)*pointerLength)
      colors.push(tint.r,tint.g,tint.b)
    }
  }
  function face(color, ...points) {
    const tint = new T.Color(color).convertSRGBToLinear()
    for (let i = 2; i < points.length; i++) {
      triangle(tint,points[0],points[i-1],points[i],3)
    }
  }
  function rim(points) {
    const layers = [[1.11, .025], [1.11, .074], [1.035, .092], [1, .121]]
    const bands = [ink, ink, bronze]
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i+1)%points.length]
      const at = ([x,z], [scale,y]) => [x*scale, y, z*scale]
      bands.forEach((color,j) => face(color, at(a,layers[j]), at(b,layers[j]),
        at(b,layers[j+1]), at(a,layers[j+1])))
    }
  }
  rim([[0,.53],[.306,.062],[.105,.123],[.105,-.246],[0,-.315],[-.105,-.246],[-.105,.123],[-.306,.062]])
  const crest = [0,.168,.205], spine = [0,.17,-.215]
  for (const side of [-1,1]) {
    const wing = [side*.306,.121,.062]
    const shoulder = [side*.105,.121,.123]
    const heel = [side*.105,.121,-.246]
    const top = side > 0 ? cream : gold
    face(top, [0,.121,.53], wing, crest)
    face(side > 0 ? gold : bronze, wing, shoulder, crest)
    face(top, crest, shoulder, heel, spine)
    face(side > 0 ? gold : bronze, spine, heel, [0,.121,-.315])
    for (const z of [-.37,-.495]) {
      const a = [0,.1,z], b = [side*.13,.08,z+.068]
      const c = [side*.13,.08,z-.003], d = [0,.1,z-.074]
      face(top, a,b,c,d)
      face(ink, d,c,[c[0],.026,c[2]],[0,.026,d[2]])
      face(bronze, b,c,[c[0],.026,c[2]],[b[0],.026,b[2]])
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  const pointer = new T.Mesh(geometry,new T.MeshStandardMaterial({
    vertexColors:true, side:T.DoubleSide, roughness:.48, metalness:.1
  }))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const shade = ctx.createRadialGradient(64,64,0,64,64,64)
  shade.addColorStop(0,'rgba(5,22,34,.55)')
  shade.addColorStop(1,'rgba(5,22,34,0)')
  ctx.fillStyle = shade
  ctx.fillRect(0,0,128,128)
  const shadow = new T.Mesh(new T.PlaneGeometry(.85,2),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(canvas), transparent:true, depthWrite:false
  }))
  shadow.rotation.x = -Math.PI/2
  shadow.position.set(.025,-.009,-.03)
  pointer.add(shadow)
  return pointer
}

function edgeDistance(p, dx, dz, outline) {
  let distance = Infinity
  for (let i = 0; i < outline.length; i++) {
    const [x,z] = outline[i]
    const [u,v] = outline[(i+1)%outline.length]
    const a = u-x, b = v-z
    const cross = dx*b - dz*a
    if (Math.abs(cross) < 1e-8) continue
    const t = ((x-p.x)*b - (z-p.z)*a)/cross
    const k = ((x-p.x)*dz - (z-p.z)*dx)/cross
    if (t >= 0 && k >= 0 && k <= 1) distance = Math.min(distance,t)
  }
  return Math.max(0,distance-.16)
}

export class DirectionIndicator {
  constructor(scene) {
    this.root = new T.Group()
    this.root.visible = false
    scene.add(this.root)
    const ink = new T.MeshBasicMaterial({color:0x071923})
    this.accent = new T.MeshBasicMaterial()
    const ring = (inner,outer,y,material) => {
      const m = new T.Mesh(new T.RingGeometry(inner,outer,64,1,-Math.PI/2+.45,Math.PI*2-.9),material)
      m.rotation.x = -Math.PI/2
      m.position.y = y
      this.root.add(m)
    }
    ring(.135,.22,0,ink)
    ring(.15,.202,.004,this.accent)
    this.pointer = createPointer()
    this.root.add(this.pointer)
    this.dots = new T.InstancedMesh(new T.SphereGeometry(.04,10,6),new T.MeshBasicMaterial({
      color:new T.Color('#fff1be').convertSRGBToLinear()
    }),72)
    this.dots.frustumCulled = false
    this.root.add(this.dots)
    this.matrix = new T.Matrix4()
  }

  update(p, angle, length, color, outline) {
    if (!p) return this.hide()
    this.root.visible = true
    this.root.position.set(p.x,Math.max(.018,p.y-.058),p.z)
    this.root.rotation.y = angle
    this.accent.color.setHex(color)
    const limit = Math.min(length,edgeDistance(p,Math.sin(angle),Math.cos(angle),outline))
    const size = Math.min(pointerLength,Math.max(.24,limit-.24))
    this.pointer.scale.setScalar(size/pointerLength)
    this.pointer.position.set(0,.015,.24+size/2)
    let count = 0
    for (let d = pointerLength+.84; d <= limit && count < 72; d += .245) {
      const scale = 1-.55*d/limit
      this.matrix.makeScale(scale,scale,scale).setPosition(0,.012,d)
      this.dots.setMatrixAt(count++,this.matrix)
    }
    this.dots.count = count
    this.dots.instanceMatrix.needsUpdate = true
  }

  hide() {
    this.root.visible = false
  }
}
