const surface = document.querySelector('#desktop-avatar')
const bridge = window.rixuDesktop
let pointer = null
let skipClick = false

bridge?.onMode((mode) => {
  surface.dataset.mode = mode
})
surface.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || pointer) return
  skipClick = false
  pointer = { id: event.pointerId, x: event.screenX, y: event.screenY, dragging: false }
  surface.setPointerCapture(event.pointerId)
})
surface.addEventListener('pointermove', (event) => {
  if (pointer?.id !== event.pointerId || pointer.dragging || Math.hypot(event.screenX - pointer.x, event.screenY - pointer.y) < 5) return
  pointer.dragging = true
  skipClick = true
  bridge?.pet('drag-start')
})
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) surface.addEventListener(name, (event) => {
  if (pointer?.id !== event.pointerId) return
  if (pointer.dragging) bridge?.pet('drag-end')
  pointer = null
})
surface.addEventListener('click', (event) => { if (!skipClick || !event.detail) bridge?.pet('open'); skipClick = false })
surface.addEventListener('contextmenu', (event) => { event.preventDefault(); bridge?.pet('menu') })
