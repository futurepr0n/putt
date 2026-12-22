import { CourseManager } from '../course/CourseManager.js'
import { PhysicsManager } from '../core/PhysicsManager.js'
import { roughTexture, skyTexture } from '../utils/Textures.js'
import { flight } from './Flight.js'

const T = window.THREE

export class CoursePreview {
  constructor(container) {
    this.scene = new T.Scene()
    this.camera = new T.PerspectiveCamera(49,1,.04,110)
    this.target = new T.Vector3()
    this.physics = new PhysicsManager()
    this.course = new CourseManager(this,this.physics)
    this.renderer = new T.WebGLRenderer({antialias:true})
    const mobile = matchMedia('(pointer: coarse)').matches
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.25:2))
    this.renderer.outputEncoding = T.sRGBEncoding
    this.renderer.shadowMap.enabled = !mobile
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    const canvas = this.renderer.domElement
    container.append(canvas)
    this.environment()
    this.controls(canvas)
    const resize = () => {
      const w = container.clientWidth, h = container.clientHeight
      if (!w || !h) return
      this.renderer.setSize(w,h)
      this.camera.fov = w/h < 1.25 ? 61 : 49
      this.camera.setViewOffset(w,h,innerWidth>800 ? -w*.19 : 0,h*.035,w,h)
      this.dirty = true
    }
    resize()
    new ResizeObserver(resize).observe(container)
    this.last = performance.now()
    this.time = 0
    this.renderer.setAnimationLoop(now=>this.render(now))
  }

  add(object) {
    this.scene.add(object)
  }

  remove(object) {
    this.scene.remove(object)
    object.traverse(child=>{
      child.geometry?.dispose()
      child.material?.dispose()
    })
  }

  environment() {
    this.scene.background = skyTexture()
    this.scene.fog = new T.Fog(0xc7e3da,19,49)
    this.sun = new T.DirectionalLight(0xffeed0,1.1)
    this.sun.position.set(7,14,-7)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1536,1536)
    Object.assign(this.sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12})
    this.sun.shadow.normalBias = .018
    this.scene.add(this.sun,new T.HemisphereLight(0xf2f7ff,0x8da8ab,.65))
    this.ground = new T.Mesh(new T.PlaneGeometry(130,130),new T.MeshStandardMaterial({map:roughTexture()}))
    this.ground.rotation.x = -Math.PI/2
    this.ground.position.y = -.26
    this.ground.receiveShadow = true
    this.add(this.ground)
    const grove = new T.InstancedMesh(new T.ConeGeometry(1,2.7,7),new T.MeshStandardMaterial({flatShading:true}),144)
    const hills = new T.InstancedMesh(new T.DodecahedronGeometry(1,1),new T.MeshStandardMaterial({flatShading:true}),24)
    const dummy = new T.Object3D()
    for(let i=0;i<72;i++){
      const a=i*2.4, r=12+i%11, scale=.8+(i%7)*.22
      dummy.scale.setScalar(scale)
      for(let j=0;j<2;j++){
        dummy.position.set(r*Math.sin(a),scale*(1+j),r*Math.cos(a))
        dummy.updateMatrix()
        grove.setMatrixAt(i*2+j,dummy.matrix)
        grove.setColorAt(i*2+j,new T.Color(j?0x126348:0x074639))
      }
      if(i<24){
        dummy.position.set(31*Math.sin(a),-2,31*Math.cos(a))
        dummy.scale.set(12,6+i%6,12)
        dummy.updateMatrix()
        hills.setMatrixAt(i,dummy.matrix)
        hills.setColorAt(i,new T.Color(i%2?0x327756:0x548557))
      }
    }
    this.scene.add(hills,grove)
  }

  show(theme,hole) {
    this.course.createCourse(theme,hole)
    const night = theme==='twilight'
    this.scene.fog.color.setHex(night?0x46365a:0xc7e3da)
    this.ground.material.color.setHex(night?0x3573a1:0xffffff)
    this.place = flight(theme,hole)
    this.elapsed = 0
    this.manual = null
    this.frame(0,true)
    this.dirty = true
  }

  controls(canvas) {
    let drag
    const takeOver = () => {
      if (!this.manual) this.manual = new T.Spherical().setFromVector3(this.camera.position.clone().sub(this.target))
      this.resume = performance.now()+7000
      this.dirty = true
      return this.manual
    }
    canvas.onpointerdown = e => {
      drag = e
      canvas.setPointerCapture(e.pointerId)
      takeOver()
    }
    canvas.onpointermove = e => {
      if (!drag || drag.pointerId!==e.pointerId) return
      const orbit = takeOver()
      orbit.theta -= (e.clientX-drag.clientX)*.007
      orbit.phi = T.MathUtils.clamp(orbit.phi-(e.clientY-drag.clientY)*.005,.12,1.47)
      drag = e
    }
    canvas.onlostpointercapture = () => { drag=null }
    canvas.onwheel = e => {
      e.preventDefault()
      const orbit = takeOver()
      orbit.radius = T.MathUtils.clamp(orbit.radius*Math.exp(e.deltaY*.001),2,30)
    }
    this.dragging = () => Boolean(drag)
  }

  frame(dt,snap=false) {
    const t = Math.min(1,this.elapsed/16)
    const {eye,focus} = this.place(t*t*(3-2*t))
    const k = snap ? 1 : 1-Math.exp(-dt*5)
    this.camera.position.lerp(new T.Vector3(...eye),k)
    this.target.lerp(new T.Vector3(...focus),k)
  }

  render(now) {
    const dt = T.MathUtils.clamp((now-this.last)/1000,0,.08)
    this.last = now
    if (!this.place || document.hidden || (this.paused && !this.dirty)) return
    if (!this.paused) {
      this.time += dt
      if (dt>0) this.physics.update(dt)
      if (this.manual && !this.dragging() && now>this.resume) this.manual=null
    }
    if (this.manual) {
      this.camera.position.setFromSpherical(this.manual).add(this.target)
    } else if (!this.paused) {
      this.elapsed += dt
      if (this.elapsed>18) this.elapsed=0
      this.frame(dt,this.elapsed===0)
    }
    this.camera.position.y = Math.max(.32,this.camera.position.y)
    this.camera.lookAt(this.target)
    this.course.update(this.time*1000)
    this.renderer.render(this.scene,this.camera)
    this.dirty = false
  }
}
