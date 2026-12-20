const test = require('node:test')
const assert = require('node:assert/strict')
const { petSize, fitPet, dockPet, dragOffset } = require('../desktop/pet-placement.cjs')

const area = { x: -1280, y: 30, width: 1280, height: 770 }

test('桌面秘书按四边缩成不同方向的局部窗口', () => {
  const cases = [
    ['top', { x: -710, y: 36 }, { x: -645, y: 38 }, { x: -710, y: 30, width: 124, height: 50 }],
    ['bottom', { x: -710, y: 568 }, { x: -645, y: 792 }, { x: -710, y: 750, width: 124, height: 50 }],
    ['left', { x: -1275, y: 290 }, { x: -1276, y: 346 }, { x: -1280, y: 308, width: 48, height: 112 }],
    ['right', { x: -125, y: 290 }, { x: -4, y: 346 }, { x: -48, y: 308, width: 48, height: 112 }],
  ]
  for (const [edge, position, cursor, bounds] of cases) {
    assert.deepEqual(dockPet({ ...position, ...petSize }, area, cursor), { edge, bounds })
  }
})

test('角落优先吸附到更靠近鼠标的边，屏幕中间保持展开', () => {
  const corner = { x: area.x, y: area.y, ...petSize }
  assert.equal(dockPet(corner, area, { x: area.x + 7, y: area.y + 80 }).edge, 'left')
  assert.equal(dockPet(corner, area, { x: area.x + 70, y: area.y + 7 }).edge, 'top')
  assert.equal(dockPet({ x: -700, y: 290, ...petSize }, area, { x: -650, y: 330 }), null)
})

test('从横向或纵向收起区拖回时，完整窗口仍在当前显示器工作区', () => {
  for (const bounds of [
    { x: area.x, y: 260, width: 48, height: 112 },
    { x: -700, y: area.y + area.height - 50, width: 124, height: 50 },
  ]) {
    const offset = dragOffset({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }, bounds)
    assert.deepEqual(offset, { x: 62, y: 116 })
    const cursor = { x: -640, y: 420 }
    const restored = fitPet({ x: cursor.x - offset.x, y: cursor.y - offset.y, ...petSize }, area)
    assert.deepEqual(restored, { x: -702, y: 304, ...petSize })
    assert.equal(dockPet(restored, area, cursor), null)
  }
})
