import { statue, parkFeature, twilightSky } from './Twilight.js'
const { THREE: T, CANNON: C } = window

export function scenic(course, theme, hole) {
  const twilight = theme === 'twilight'
  const garden = theme === 'garden', harbor = theme === 'harbor'
  const root = new T.Group()
  course.sceneManager.add(root)
  const bodies = []
  const materials = new Map()
  function mesh(geometry, color, x, y, z, parent = root) {
    if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({color:new T.Color(color).convertSRGBToLinear()}))
    const m = new T.Mesh(geometry, materials.get(color))
    m.position.set(x,y,z)
    m.castShadow = m.receiveShadow = true
    parent.add(m)
    return m
  }
  function solid(shape,x,y,z,angle=0) {
    const b = new C.Body({mass:0})
    b.addShape(shape)
    b.position.set(x,y,z)
    b.quaternion.setFromAxisAngle(new C.Vec3(0,1,0),angle)
    course.physicsManager.addBody(b)
    bodies.push(b)
    return b
  }
  function box(x,y,z,w,h,d,color,hit=false,angle=0) {
    const m = mesh(new T.BoxGeometry(w,h,d),color,x,y,z)
    m.rotation.y = angle
    if(hit) solid(new C.Box(new C.Vec3(w/2,h/2,d/2)),x,y,z,angle)
    return m
  }
  const red = 0xd74728, cream = 0xffe6b3, ink = 0x193841, gold = 0xffb735
  const outline = hole.outline || (harbor
    ? [[-1.8,-7],[1.8,-7],[2,-4],[3.85,-2],[3.85,1],[2.2,3],[3.7,5],[3.7,7.3],[.3,7.3],[-1,5],[-1.2,3],[-3.85,1],[-3.85,-2],[-2,-4]]
    : garden
    ? [[-2,-7],[2,-7],[3.6,-5],[3.6,-2],[2,1],[1,2],[2,5],[1,7.5],[-2.6,7.5],[-3.7,6],[-3.7,2],[-1.6,-1],[-1.6,-4],[-2.7,-5]]
    : [[-1.7,-7],[1.7,-7],[2.5,-5],[2,-3],[3.8,-1],[3.8,1],[2,3],[3.4,5],[3.4,6.5],[2,7.5],[-1,7.5],[-2,6],[-2,3],[-3.6,1],[-3.6,-1],[-2,-3],[-2.5,-5]])
  const shape = new T.Shape(outline.map(([x,z])=>new T.Vector2(x,-z)))
  course.groundMesh.geometry.dispose()
  course.groundMesh.geometry = new T.ShapeGeometry(shape)
  const uv = course.groundMesh.geometry.attributes.uv
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/8,uv.getY(i)/16)
  mesh(new T.ExtrudeGeometry(shape,{depth:.38,bevelEnabled:false}),ink,0,-.39,0).rotation.x=-Math.PI/2
  outline.forEach(([x,z],i)=>{
    const [u,v] = outline[(i+1)%outline.length]
    const a = Math.atan2(z-v,u-x), len = Math.hypot(u-x,v-z)+.11
    box((x+u)/2,.12,(z+v)/2,len,.28,.22,twilight?0x563779:harbor?0x176187:garden?ink:0x924631,true,a)
    box((x+u)/2,.28,(z+v)/2,len,.05,.24,twilight?0xffbc70:garden?gold:cream,false,a)
    mesh(new T.CylinderGeometry(.16,.17,.36,10),twilight?0xd86597:garden?red:ink,x,.16,z)
  })
  function bank(x,z,w,d,h) {
    const step=.1, nx=Math.round(w/step), nz=Math.round(d/step)
    const vertices=[], indices=[], colors=[]
    const data=Array.from({length:nx+1},(_,i)=>Array.from({length:nz+1},(_,j)=>{
      const t=Math.max(0,1-(2*i/nx-1)**2-(2*j/nz-1)**2)
      const y=h*t*t-.005
      vertices.push(i*step,j*step,y)
      colors.push(.04+.16*t,.25+.24*t,.055)
      const k=i*(nz+1)+j
      if(i<nx && j<nz) indices.push(k,k+nz+1,k+1,k+1,k+nz+1,k+nz+2)
      return y
    }))
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(indices)
    g.computeVertexNormals()
    const m=mesh(g,0xffffff,x-w/2,0,z+d/2)
    m.material.vertexColors=true
    m.rotation.x=-Math.PI/2
    solid(new C.Heightfield(data,{elementSize:step}),m.position.x,0,m.position.z)
      .quaternion.setFromAxisAngle(new C.Vec3(1,0,0),-Math.PI/2)
  }
  let wheel, rotor, updateStatue
  const paint = twilight ? 0xcb568e : garden ? red : harbor ? 0x1977a2 : 0xa94c2c
  function post(x,z){
    if(garden){
      box(x,.38,z,.48,.76,.48,ink,true)
      box(x,.99,z,.6,.46,.6,gold)
      mesh(new T.CylinderGeometry(.1,.62,.34,4),ink,x,1.39,z).rotation.y=Math.PI/4
    } else if(harbor){
      box(x,.24,z,.5,.48,.5,ink,true)
      mesh(new T.TorusGeometry(.31,.105,10,32),red,x,.51,z).rotation.x=Math.PI/2
      mesh(new T.SphereGeometry(.16),cream,x,.62,z)
    } else {
      box(x,.38,z,.72,.76,.72,0xbd7138,true)
      for(const y of [.12,.62]) box(x,y,z,.75,.09,.75,ink)
      box(x,.38,z-.37,.85,.085,.04,cream).rotation.z=.76
    }
  }
  function gate(x,z){
    for(const side of [-1,1]){
      box(x+side*.93,.8,z,.42,1.6,.56,paint,true)
      box(x+side*.93,.18,z,.5,.36,.62,ink,true)
    }
    box(x,1.56,z,2.58,.24,.64,paint,true)
    if(garden){
      box(x,1.93,z,3,.15,.85,ink)
      box(x,1.78,z,.32,.5,.68,gold)
      for(const side of [-1,1]) box(x+side*1.5,2,z,.48,.15,.85,ink).rotation.z=side*.3
    } else if(harbor){
      for(const side of [-1,1]){
        box(x+side*.93,1.97,z,.12,.85,.12,ink)
        mesh(new T.SphereGeometry(.19),side===1?red:0x78da62,x+side*.93,2.43,z)
      }
      mesh(new T.TorusGeometry(.28,.085,8,24),cream,x,1.6,z-.36)
    } else {
      for(const side of [-1,1]) box(x+side*.69,2,z,1.64,.16,1,red).rotation.z=-side*.49
      box(x,1.77,z,1.5,.24,.75,cream)
    }
  }
  const restoreSky = twilight && twilightSky(course.sceneManager.scene || course.sceneManager, course.groundMesh)
  if(hole.outline){
    for(const {type,x,z,angle} of hole.obstacles){
      if(type==='pyramid'){
        box(x,.105,z,.98,.21,.98,0x545579,false,angle)
        const bumper=solid(new C.Box(new C.Vec3(.49,.105,.49)),x,.105,z,angle)
        bumper.material=course.physicsManager.bumperMaterial
        mesh(new T.ConeGeometry(.695,.69,4),0x609cac,x,.555,z).rotation.y=Math.PI/4+angle
        mesh(new T.ConeGeometry(.25,.25,4),gold,x,.79,z).rotation.y=Math.PI/4+angle
      } else if(type==='statue') updateStatue = statue(x,z,mesh,box,solid)
      else if(twilight) parkFeature(type,x,z,mesh,box)
      if(type==='bank') bank(x,z,1.6,2.4,.37)
      if(type==='post') post(x,z)
      if(type==='gate') gate(x,z)
      if(type==='rail'){
        box(x,.21,z,1.72,.42,.34,paint,true,angle)
        for(const side of [-1,0,1]){
          box(x+side*.7*Math.cos(angle),.46,z-side*.7*Math.sin(angle),.16,.12,.37,twilight?0xffbc70:garden?gold:cream,false,angle)
        }
      }
      if(type==='spinner'){
        wheel=new T.Group()
        root.add(wheel)
        wheel.position.set(x,.17,z)
        rotor=new C.Body({mass:0,type:C.Body.KINEMATIC})
        rotor.position.set(x,.17,z)
        rotor.angularVelocity.y=harbor?-.85:.72
        rotor.addShape(new C.Box(new C.Vec3(1.42,.17,.14)))
        course.physicsManager.addBody(rotor)
        bodies.push(rotor)
        mesh(new T.BoxGeometry(2.84,.34,.28),paint,0,0,0,wheel)
        for(const s of [-1,1]) mesh(new T.BoxGeometry(.24,.35,.29),cream,s*1.27,0,0,wheel)
        mesh(new T.CylinderGeometry(.21,.21,.43,12),gold,0,.06,0,wheel)
        mesh(new T.ConeGeometry(.32,.42,garden?4:10),ink,0,.48,0,wheel)
      }
    }
  } else if(harbor){
    bank(-2.38,-.8,2,3.2,.39)
    bank(1.89,1,1.65,2.8,.27)
    const tower=(r1,r2,h,y,color)=>mesh(new T.CylinderGeometry(r1,r2,h,32),color,0,y,0)
    tower(1.14,1.14,.38,.19,ink)
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6
      solid(new C.Box(new C.Vec3(.3,.2,.13)),Math.sin(a),.2,Math.cos(a),a)
    }
    for(let i=0;i<5;i++) tower(.9-i*.08,.98-i*.08,.55,.655+i*.55,i%2?red:cream)
    tower(.83,.83,.16,3.21,ink)
    tower(.45,.45,.72,3.65,gold)
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4
      box(.46*Math.cos(a),3.65,.46*Math.sin(a),.065,.76,.065,ink)
    }
    tower(.08,.72,.54,4.28,red)
    for(const [x,z] of [[-1.68,-2.42],[2.57,-1.68],[.06,3.84]]){
      post(x,z)
    }
  } else {
    bank(garden?-.55:-1,-2.6,1.6,3,.34)
    bank(garden?.25:-.65,3.7,2,3.2,.46)
    const cx=garden?-.35:.45
    for(const s of [-1,1]){
      const x=cx+s*.89
      box(x,.58,0,.78,1.16,1.25,garden?red:cream,true)
      box(x,.13,0,.84,.26,1.31,ink,true)
      box(x,.77,-.64,.31,.42,.05,ink)
      box(x,.77,-.68,.19,.3,.04,gold)
    }
    box(cx,1.31,0,2.65,.32,1.3,garden?red:cream,true)
    if(garden){
      for(const y of [1.55,2.22]){
        box(cx,y,0,3.2,.12,1.75,gold)
        mesh(new T.CylinderGeometry(.54,1.27,.53,4),ink,cx,y+.31,0).rotation.y=Math.PI/4
      }
      mesh(new T.SphereGeometry(.13),gold,cx,2.9,0)
      post(1.83,-1.9)
    } else {
      mesh(new T.CylinderGeometry(.72,1.13,1.65,12),cream,cx,2.27,0)
      mesh(new T.ConeGeometry(1,.94,12),red,cx,3.53,0)
      wheel=new T.Group()
      wheel.position.set(cx,2.32,-1.13)
      root.add(wheel)
      rotor=new C.Body({mass:0,type:C.Body.KINEMATIC})
      rotor.position.set(cx,2.32,-1.13)
      rotor.quaternion.setFromAxisAngle(new C.Vec3(0,0,1),.65)
      rotor.angularVelocity.z=.45
      course.physicsManager.addBody(rotor)
      bodies.push(rotor)
      for(let i=0;i<4;i++){
        const sail=new T.Group()
        wheel.add(sail)
        sail.rotation.z=i*Math.PI/2
        const q=new C.Quaternion()
        q.setFromAxisAngle(new C.Vec3(0,0,1),sail.rotation.z)
        function blade(w,h,d,x,y,color){
          mesh(new T.BoxGeometry(w,h,d),color,x,y,0,sail)
          rotor.addShape(new C.Box(new C.Vec3(w/2,h/2,d/2)),q.vmult(new C.Vec3(x,y,0)),q)
        }
        blade(.08,2.26,.1,0,1.13,ink)
        blade(.56,1.58,.12,0,1.47,red)
        for(let j=0;j<5;j++) mesh(new T.BoxGeometry(.56,.055,.13),cream,0,.81+j*.33,0,sail)
      }
      mesh(new T.SphereGeometry(.21),gold,0,0,0,wheel)
    }
  }
  const trees = hole.trees ?? (hole.outline
    ? [[-4.65,-3.6],[4.65,2.9],[-4.65,7],[4.65,-6.2]]
    : [[-3.3,-3.6],[3.45,2.9],[-3.3,7],[3.2,-6.2]])
  for(const [x,z] of trees){
    mesh(new T.CylinderGeometry(.62,.75,.48,12),ink,x,-.25,z)
    if(twilight){
      mesh(new T.CylinderGeometry(.12,.19,1.4,7),ink,x,.6,z)
      for(let i=-1;i<=1;i++) mesh(new T.DodecahedronGeometry(.78),i?0x146761:0x248572,x+i*.46,1.85-Math.abs(i)*.52,z)
      continue
    }
    if(harbor){
      mesh(new T.DodecahedronGeometry(.58),0x627987,x,.17,z)
      mesh(new T.DodecahedronGeometry(.34),0xa2b9bb,x+.43,.08,z)
      continue
    }
    for(let i=0;i<3;i++){
      const y=.45+i*.43
      mesh(garden?new T.DodecahedronGeometry(.62-i*.08):new T.ConeGeometry(.7-i*.12,1.1,9),
        (garden?[0xd65058,0xff9187,0xffbc99]:[0x115953,0x208065,0x55aa68])[i],x,y,z)
    }
  }
  const ray = new T.Raycaster()
  const faded = new Map()
  const translucent = new Map()
  function restore(){
    for(const [mesh,material] of faded) mesh.material=material
    faded.clear()
  }
  return {
    outline,
    reveal(camera,ball){
      restore()
      if(!camera || !ball) return
      const direction = ray.ray.direction.subVectors(ball,camera.position)
      ray.far = direction.length()-.1
      ray.ray.origin.copy(camera.position)
      direction.normalize()
      root.updateMatrixWorld()
      for(const {object} of ray.intersectObject(root,true)){
        if(faded.has(object)) continue
        const material=object.material
        if(!translucent.has(material)){
          const copy=material.clone()
          copy.transparent=true
          copy.opacity=.14
          copy.depthWrite=false
          translucent.set(material,copy)
        }
        faded.set(object,material)
        object.material=translucent.get(material)
      }
    },
    update(){
      if(wheel) wheel.quaternion.copy(rotor.quaternion)
      updateStatue?.()
    },
    remove(){
      if(restoreSky) restoreSky()
      restore()
      translucent.forEach(m=>m.dispose())
      course.sceneManager.remove(root)
      root.traverse(m=>m.geometry?.dispose())
      materials.forEach(m=>m.dispose())
      bodies.forEach(b=>course.physicsManager.removeBody(b))
    }
  }
}
