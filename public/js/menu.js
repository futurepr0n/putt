import { tours } from './course/Tours.js'

const get = id => document.getElementById(id)
const keys = Object.keys(tours)
const descriptions = {
  mill: 'Windmills and orchard lanes',
  garden: 'Lanterns and temple gates',
  harbor: 'Lighthouses and breakwaters',
  twilight: 'Castles and giant statues'
}
let theme = 'mill', index = 0, stage, mode
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches

function select(key, number) {
  theme = key
  const tour = tours[key]
  index = (number + tour.holes.length) % tour.holes.length
  const hole = tour.holes[index]
  for (const button of get('list').children) {
    button.setAttribute('aria-pressed', String(button.dataset.theme === key))
  }
  get('facts').innerHTML = `<b>${hole.name}</b>${tour.name} · ${index+1}/9 · Par ${hole.par}`
  get('start').href = mode === 'practice'
    ? `/scenic.html?hole=${keys.indexOf(key)+1}&n=${index+1}&tee=1`
    : `/create-room?theme=${key}`
  get('start').textContent = mode === 'practice' ? `Practice hole ${index+1}` : 'Open room · 9 holes'
  stage?.show(key,hole)
}

for (const key of keys) {
  const tour = tours[key]
  const button = document.createElement('button')
  button.className = 'course'
  button.dataset.theme = key
  button.append(get(key).content.cloneNode(true))
  const text = document.createElement('span')
  const par = tour.holes.reduce((sum,hole) => sum+hole.par,0)
  text.innerHTML = `${tour.name}<small>9 holes · Par ${par}</small><small>${descriptions[key]}</small>`
  button.append(text)
  button.onclick = () => select(key,0)
  get('list').append(button)
}

async function rooms() {
  if (mode !== 'join') return
  const list = get('rooms')
  try {
    const response = await fetch('/rooms')
    if (!response.ok) throw Error()
    const { rooms } = await response.json()
    list.replaceChildren(...rooms.map(id => {
      const button = document.createElement('button')
      button.textContent = id
      button.onclick = () => {
        get('code').value = id
        get('error').textContent = ''
        get('code').focus()
      }
      return button
    }))
    if (!rooms.length) list.textContent = 'No rooms open. Host a game to get started.'
  } catch {
    list.textContent = 'Room list unavailable. Enter a room ID above.'
  }
}

get('joinRoom').onsubmit = async event => {
  event.preventDefault()
  const id = get('code').value.trim().toLowerCase()
  if (!/^[0-9a-f]{8}$/.test(id)) {
    get('error').textContent = 'Enter the eight characters shown on the host screen.'
    return
  }
  const screen = event.submitter?.value || 'controller'
  try {
    const response = await fetch('/rooms/'+id)
    if (mode !== 'join') return
    if (response.status === 404) {
      get('error').textContent = 'Room not found. Check the ID with the host.'
      return
    }
    if (!response.ok) throw Error()
    location.assign(`/${screen}.html?room=${id}`)
  } catch {
    get('error').textContent = 'Cannot reach the room. Try again.'
  }
}

function screen() {
  const hash = location.hash.slice(1)
  mode = ['host','practice','join'].includes(hash) ? hash : 'home'
  get('home').hidden = mode !== 'home'
  get('back').hidden = mode === 'home'
  get('join').hidden = mode !== 'join'
  get('courses').hidden = mode !== 'host' && mode !== 'practice'
  get('preview').hidden = mode === 'join'
  select(theme,index)
  rooms()
  window.scrollTo(0,0)
}

function pause(value) {
  paused = value
  get('pause').textContent = value ? '▶' : 'Ⅱ'
  get('pause').setAttribute('aria-label',value ? 'Play flyover' : 'Pause flyover')
  if (stage) stage.paused = paused
}

get('back').onclick = () => { location.hash = '' }
get('prev').onclick = () => select(theme,index-1)
get('next').onclick = () => select(theme,index+1)
get('pause').onclick = () => pause(!paused)
setInterval(rooms,30000)
window.addEventListener('hashchange',screen)
screen()
pause(paused)

try {
  const { CoursePreview } = await import('./ui/CoursePreview.js')
  stage = new CoursePreview(get('stage'))
  stage.paused = paused
  stage.show(theme,tours[theme].holes[index])
} catch (error) {
  console.warn('3D preview unavailable',error)
  get('pause').hidden = true
  get('hint').textContent = '3D preview unavailable'
}
