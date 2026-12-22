const T = window.THREE

export function twilightSky(scene, green) {
  const previous = scene.background
  const color = green.material.color.clone()
  green.material.color.setRGB(.38,.88,1.65)
  const sky = document.createElement('canvas')
  sky.width = 1600
  sky.height = 1000
  const ctx = sky.getContext('2d')
  const gradient = ctx.createLinearGradient(0,0,0,1000)
  gradient.addColorStop(0,'#211239')
  gradient.addColorStop(.55,'#563571')
  gradient.addColorStop(1,'#192a4a')
  ctx.fillStyle = gradient
  ctx.fillRect(0,0,1600,1000)
  for(let i=1;i<=340;i++){
    const x = (i*613+i*i*37)%1600, y = i*i*113%997
    ctx.fillStyle = i%7 ? '#ebcfff70' : '#fff2b5'
    ctx.fillRect(x,y,2,2)
    if(!(i%7)){
      ctx.fillRect(x-3,y,8,1)
      ctx.fillRect(x,y-3,1,8)
    }
  }
  const texture = new T.CanvasTexture(sky)
  texture.encoding = T.sRGBEncoding
  scene.background = texture
  return () => {
    green.material.color.copy(color)
    scene.background = previous
    texture.dispose()
  }
}

export function parkFeature(type,x,z,mesh,box) {
  const rose=0xe18aa8, plum=0x522b63, coral=0xf15a49, pink=0xc13683
  const gold=0xffba52, light=0xffe6a0, stone=0x8888a6, slate=0x545579
  const block=(u,y,v,w,h,d,c,hit=false)=>box(x+u,y,z+v,w,h,d,c,hit)
  const round=(u,y,v,r,h,c,top=r)=>mesh(new T.CylinderGeometry(top,r,h,14),c,x+u,y,z+v)
  function oval(u,y,v,w,h,d,c){
    const m=mesh(new T.SphereGeometry(1,16,12),c,x+u,y,z+v)
    m.scale.set(w,h,d)
    return m
  }
  function beam(a,b,width,c){
    const start=new T.Vector3(...a), end=new T.Vector3(...b)
    const pos=start.clone().lerp(end,.5)
    const m=block(pos.x,pos.y,pos.z,width,start.distanceTo(end),width,c)
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(start).normalize())
  }
  function arch(y,r,c){
    mesh(new T.TorusGeometry(r,.105,8,24,Math.PI),c,x,y,z-.53)
    for(const s of [-1,1]) block(s*r,y/2,-.53,.21,y,.21,c)
  }
  function roof(u,y,v,r,c){
    round(u,y+.56,v,r,1.12,c,.035)
    for(let i=0;i<4;i++) round(u,y+i*.22,v,r*(1-i*.18),.045,plum)
    round(u,y+1.36,v,.024,.55,gold)
    block(u+.19,y+1.54,v,.37,.2,.04,c===pink?gold:pink)
  }
  if(type==='raptor'){
    const hide=0xe67832, belly=0xffbe61, stripe=0xaa402b
    const path=new T.CatmullRomCurve3([[0,1.63,.4],[1.2,1.57,1.25],[2.16,2.4,1.55],[2.36,3.65,1.05]].map(p=>new T.Vector3(...p)))
    const tail=new T.TubeGeometry(path,32,1,12,false)
    const vertices=tail.attributes.position
    for(let i=0;i<=32;i++){
      const center=path.getPointAt(i/32)
      for(let j=0;j<=12;j++){
        const k=i*13+j
        const v=new T.Vector3().fromBufferAttribute(vertices,k).sub(center).multiplyScalar(.59*(1-i/32)+.015).add(center)
        vertices.setXYZ(k,v.x,v.y,v.z)
      }
    }
    tail.computeVertexNormals()
    mesh(tail,hide,x,0,z)
    oval(0,1.96,0,1.14,1.32,.95,hide)
    oval(0,1.9,-.48,.89,1.07,.57,belly)
    oval(-.18,3,-.3,.75,1.07,.71,hide)
    for(const s of [-1,1]){
      const u=s*1.01
      oval(u,1.29,0,.55,.96,.64,hide)
      block(u,.46,0,.67,.92,.74,hide,true)
      block(u,.145,-.36,.86,.29,1.14,hide,true)
      for(const i of [-1,0,1]) oval(u+i*.27,.14,-.91,.115,.12,.23,light)
      beam([s*.72,2.59,-.37],[s*1.13,2.31,-.78],.24,hide)
      beam([s*1.13,2.31,-.78],[s*1.23,2.01,-1.1],.19,hide)
      for(const i of [-1,1]) beam([s*1.23,2,-1.1],[s*1.23+i*.09,1.86,-1.21],.065,light)
      for(let i=0;i<3;i++) oval(u,1.2+i*.26,-.59,.22-i*.04,.07,.065,stripe)
    }
    oval(-.21,3.92,-.55,.87,.75,.84,hide)
    oval(-.3,3.38,-1.29,.82,.24,.81,hide)
    oval(-.3,3.49,-1.31,.78,.17,.79,plum)
    oval(-.3,4.08,-1.27,.94,.4,.94,hide)
    for(const s of [-1,1]){
      oval(-.25+s*.51,4.39,-1.04,.225,.27,.18,light)
      oval(-.25+s*.51,4.38,-1.2,.08,.16,.05,plum)
      oval(-.3+s*.31,4.18,-2.12,.075,.055,.045,stripe)
      for(let i=0;i<3;i++){
        const u=s*(.12+i*.23)
        round(-.3+u,3.73,-2.01+u*u*.58,.01,.26,light,.108)
        round(-.3+u,3.56,-1.92+u*u*.58,.075,.17,light,.005)
      }
    }
  } else if(type==='marker'){
    round(0,.21,0,.045,.42,slate)
    round(0,.48,0,.16,.22,pink,.085)
    oval(0,.59,0,.085,.07,.085,light)
  } else if(type==='sphinx'){
    const sand=0xe1b460, blue=0x215688, shadow=0x855034
    oval(0,1.27,.18,1.5,1.02,.79,sand)
    for(const s of [-1,1]){
      const u=s*1.23
      block(u,.25,-.5,1,.5,2.65,sand,true)
      oval(u,.84,.06,.66,.97,.88,sand)
      for(const i of [-1,0,1]) oval(u+i*.29,.28,-1.73,.18,.26,.32,sand)
      for(let i=0;i<9;i++){
        const width=1.92-Math.abs(i-4)*.245
        block(s*width/2,2.1+i*.235,0,width,.24,.76,i%2?blue:gold)
      }
    }
    block(0,1.48,0,1.55,1.04,.9,sand,true)
    for(let i=0;i<5;i++) block(0,1.3+i*.17,-.5,.38,.175,.17,i%2?gold:blue)
    oval(0,3.03,-.44,.96,1.16,.76,sand)
    round(0,3.86,-.44,.81,.16,blue)
    oval(0,3.91,-1.25,.14,.26,.12,gold)
    for(const s of [-1,1]){
      const u=s*.4
      oval(u,3.14,-1.126,.24,.085,.054,light)
      oval(u,3.14,-1.18,.066,.079,.03,plum)
      beam([u-s*.2,3.33,-1.19],[u+s*.23,3.38,-1.07],.064,blue)
      beam([u,3.08,-1.17],[s*.78,3.18,-.94],.047,blue)
    }
    oval(0,2.94,-1.2,.13,.29,.19,sand)
    oval(0,2.59,-1.14,.26,.04,.047,shadow)
  } else if(type==='castle'){
    for(const s of [-1,1]){
      block(s*1.16,.96,0,1.06,1.92,1,rose,true)
      block(s*1.66,1.07,0,.76,2.14,1.32,rose,true)
      for(const y of [.16,1.88,2.12]) block(s*1.66,y,0,.87,.14,1.4,plum)
      round(s*1.66,2.57,0,.425,.85,rose)
      roof(s*1.66,3,0,.62,s>0?coral:0xee7836)
      for(const y of [.92,2.57]){
        const v=y>2?-.43:-.67
        oval(s*1.66,y,v,.125,.28,.045,plum)
        oval(s*1.66,y,v-.035,.062,.2,.03,light)
      }
      for(let i=0;i<4;i++) block(s*(.88+i%2*.19),.3+i*.36,-.51,.23,.09,.06,0xb95d89)
    }
    block(0,1.62,0,1.3,.6,1,rose,true)
    block(0,1.93,0,2.62,.15,1.1,plum)
    for(let i=-4;i<=4;i++) block(i*.29,2.12,-.41,.17,.28,.24,rose)
    arch(.72,.66,plum)
    round(0,2.68,.32,.55,1.52,rose)
    for(const s of [-1,0,1]) oval(s*.32,2.75,-.22+Math.abs(s)*.1,.08,.32,.05,plum)
    roof(0,3.43,.32,.77,pink)
  } else if(type==='tower'){
    for(const s of [-1,1]) for(const t of [-1,1]){
      block(s*1.18,.15,t*.77,.52,.3,.5,plum,true)
      beam([s*1.18,.23,t*.77],[s*.47,1.94,t*.36],.21,coral)
      beam([s*.47,1.94,t*.36],[0,4.3,0],.12,coral)
      beam([s*.95,.88,t*.61],[s*.47,1.94,-t*.36],.08,gold)
      beam([s*.47,1.94,t*.36],[-s*.22,3.13,t*.17],.07,gold)
    }
    block(0,1.96,0,1.42,.18,1.14,plum)
    block(0,3.24,0,.76,.15,.7,gold)
    oval(0,4.32,0,.12,.12,.12,light)
    block(.27,4.08,0,.51,.24,.04,pink)
  } else if(type==='stone'){
    block(0,.3,0,.92,.6,.84,slate,true)
    block(0,1.15,0,.86,1.52,.79,stone)
    block(0,1.66,-.34,1.04,.22,.42,slate)
    block(0,1.24,-.52,.22,.72,.37,stone)
    block(0,.7,-.42,.55,.08,.06,slate)
    for(const s of [-1,1]) block(s*.23,1.44,-.4,.16,.07,.04,light)
  } else if(type==='elephant'){
    oval(0,1.23,.05,1.15,.88,.78,stone)
    for(const s of [-1,1]){
      block(s*.71,.47,0,.51,.94,.78,stone,true)
      oval(s*.65,1.82,-.53,.55,.66,.21,slate)
      oval(s*.65,1.82,-.69,.36,.45,.12,rose)
    }
    oval(0,1.75,-.68,.7,.72,.63,stone)
    for(const s of [-1,1]) oval(s*.29,1.9,-1.26,.079,.1,.055,plum)
    const curve=new T.CatmullRomCurve3([new T.Vector3(0,1.65,-1.1),new T.Vector3(0,1,-1.58),new T.Vector3(.45,1.24,-1.66)])
    mesh(new T.TubeGeometry(curve,18,.16,10,false),stone,x,0,z)
    round(0,2.49,-.63,.34,.38,pink,.24)
    oval(0,2.73,-.63,.11,.11,.11,gold)
  } else if(type==='boot'){
    block(-.87,.51,0,.74,1.02,1,gold,true)
    block(.99,.51,0,.88,1.02,1,gold,true)
    block(0,1.17,0,2.58,.48,1,gold,true)
    oval(1.16,.84,0,.69,.62,.55,gold)
    block(-.48,1.99,0,1.5,1.24,1,0xe78735)
    for(const s of [-1,1]) block(-.48+s*.44,2.85,0,1.2,.16,1.44,coral).rotation.z=-s*.62
    oval(-.71,2.12,-.51,.26,.26,.05,plum)
    for(let i=0;i<4;i++) block(.13,1.52+i*.23,-.53,.48,.08,.09,light)
    arch(.48,.55,plum)
  } else if(type==='bridge'){
    for(const s of [-1,1]){
      block(s*1.1,.56,0,.54,1.12,1,stone,true)
      block(s*1.1,1.46,0,.22,.72,.28,plum)
      oval(s*1.1,1.91,0,.15,.17,.15,light)
    }
    block(0,1.18,0,2.8,.28,1,stone,true)
    arch(.31,.84,slate)
    block(0,1.68,0,2.35,.09,.12,plum)
    for(let i=-3;i<=3;i++) block(i*.28,1.48,0,.06,.35,.08,plum)
  } else if(type==='lamp'){
    block(0,.22,0,.4,.44,.4,plum,true)
    round(0,.88,0,.085,1,gold)
    oval(0,1.48,0,.28,.33,.28,light)
    round(0,1.85,0,.33,.26,pink,.02)
  }
}

export function statue(x,z,mesh,box,solid) {
  const C = window.CANNON
  const velvet=0x92376d, trim=0xf1b553, suit=0x242337, lapel=0x403957
  const bronze=0xe5a45f, beard=0x523338, ivory=0xffeed2
  const block=(u,y,v,w,h,d,c,hit=false)=>box(x+u,y,z+v,w,h,d,c,hit)
  function oval(u,y,v,w,h,d,c){
    const m=mesh(new T.SphereGeometry(1,20,14),c,x+u,y,z+v)
    m.scale.set(w,h,d)
    return m
  }
  function rod(a,b,r,c){
    const mid=a.clone().lerp(b,.5)
    const m=mesh(new T.CylinderGeometry(r,r,a.distanceTo(b),12),c,mid.x,mid.y,mid.z)
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize())
    return m
  }
  block(0,2.72,.69,3.15,3.26,.42,velvet)
  block(0,4.36,.69,3.32,.12,.54,trim)
  block(0,1.26,0,3.14,.32,1.48,velvet,true)
  block(0,1.12,-.72,3.14,.1,.08,trim)
  mesh(new T.CylinderGeometry(.77,.6,1.44,12),suit,x,2.14,z)
  block(0,2.53,-.64,.55,.65,.12,ivory)
  oval(0,3.13,0,.54,.51,.51,beard)
  oval(0,3.4,-.09,.52,.58,.51,bronze)
  oval(0,3.34,-.61,.085,.145,.1,bronze)
  oval(0,3.1,-.54,.18,.028,.04,beard)
  mesh(new T.CylinderGeometry(.78,.78,.1,24),suit,x,3.91,z)
  mesh(new T.CylinderGeometry(.52,.48,.79,24),suit,x,4.34,z)
  mesh(new T.CylinderGeometry(.5,.5,.13,24),lapel,x,4.07,z)
  const legs=[-1,1].map(s=>{
    block(s*1.33,.55,0,1.36,1.1,1.44,velvet,true)
    block(s*1.35,1.6,0,.47,.74,1.46,velvet)
    block(s*1.35,2,0,.53,.1,1.5,trim)
    block(s*1.52,2.89,.44,.1,2.96,.12,trim)
    oval(s*1.52,4.46,.56,.15,.15,.15,trim)
    block(s*.3,2.44,-.69,.21,.9,.1,lapel).rotation.z=-s*.44
    oval(s*.12,2.72,-.78,.14,.095,.055,suit)
    oval(s*.22,3.5,-.56,.056,.067,.038,suit)
    block(s*.22,3.62,-.56,.21,.05,.04,beard).rotation.z=s*.14
    oval(s*.49,3.32,-.02,.1,.17,.12,bronze)
    rod(new T.Vector3(x+s*.52,2.65,z),new T.Vector3(x+s*1.27,2.09,z+.12),.22,suit)
    oval(s*1.27,2.12,-.22,.2,.19,.49,suit)
    oval(s*1.27,2.04,-.71,.21,.2,.24,bronze)
    const hip=new T.Vector3(x+s*.38,1.62,z-.94)
    oval(s*.38,1.62,-.61,.29,.26,.58,suit)
    const shoe=solid(new C.Box(new C.Vec3(.26,.15,.42)),x+s*1.18,.15,z-1.26)
    shoe.type=C.Body.KINEMATIC
    let elapsed=0
    shoe.preStep=()=>{
      const dt=shoe.world.dt
      elapsed+=dt
      const spread=Math.max(0,Math.min(1,.5+Math.cos(elapsed*Math.PI/2)))
      const target=x+s*(.26+.92*spread*spread*(3-2*spread))
      shoe.velocity.x=(target-shoe.position.x)/dt
    }
    const sole=block(s*1.18,.06,-1.26,.52,.12,.84,suit)
    const boot=oval(s*1.18,.19,-1.26,.26,.17,.43,lapel)
    const ankle=new T.Vector3()
    const shin=mesh(new T.CylinderGeometry(.235,.19,1,14),suit,x,0,z)
    const up=new T.Vector3(0,1,0)
    return ()=>{
      sole.position.x=boot.position.x=shoe.position.x
      ankle.set(shoe.position.x,.21,z-1.13)
      shin.position.lerpVectors(ankle,hip,.5)
      shin.scale.y=ankle.distanceTo(hip)
      shin.quaternion.setFromUnitVectors(up,ankle.sub(hip).normalize().negate())
    }
  })
  return ()=>legs.forEach(update=>update())
}
