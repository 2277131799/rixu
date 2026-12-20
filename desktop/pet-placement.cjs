const petSize = { width: 124, height: 232 }
const dockDistance = 26
const horizontalPeek = { width: petSize.width, height: 50 }
const verticalPeek = { width: 48, height: 112 }

function fitPet(bounds, area) {
  const width = Math.min(bounds.width, area.width)
  const height = Math.min(bounds.height, area.height)
  return {
    x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
    width,
    height,
  }
}

function dockPet(bounds, area, cursor) {
  const gaps = {
    top: bounds.y - area.y,
    bottom: area.y + area.height - bounds.y - bounds.height,
    left: bounds.x - area.x,
    right: area.x + area.width - bounds.x - bounds.width,
  }
  const cursorGaps = {
    top: cursor.y - area.y,
    bottom: area.y + area.height - cursor.y,
    left: cursor.x - area.x,
    right: area.x + area.width - cursor.x,
  }
  const [edge] = Object.keys(gaps).sort((a, b) => gaps[a] - gaps[b] || cursorGaps[a] - cursorGaps[b])
  if (gaps[edge] > dockDistance) return null

  const side = edge === 'left' || edge === 'right'
  const size = side ? verticalPeek : horizontalPeek
  const result = fitPet({ x: bounds.x, y: bounds.y + (side ? 18 : 0), ...size }, area)
  if (edge === 'top') result.y = area.y
  if (edge === 'bottom') result.y = area.y + area.height - result.height
  if (edge === 'left') result.x = area.x
  if (edge === 'right') result.x = area.x + area.width - result.width
  return { edge, bounds: result }
}

function dragOffset(point, bounds) {
  return {
    x: Math.round(petSize.width * Math.max(0, Math.min(1, (point.x - bounds.x) / bounds.width))),
    y: Math.round(petSize.height * Math.max(0, Math.min(1, (point.y - bounds.y) / bounds.height))),
  }
}

module.exports = { petSize, fitPet, dockPet, dragOffset }
