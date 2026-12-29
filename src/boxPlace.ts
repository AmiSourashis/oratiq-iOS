/** Where the script box may go and how large it may be, in points from the top left of the screen. */

export type Place = { x: number; y: number }
/** The width is the one the box had when it was put there. */
export type SavedPlace = Place & { width?: number }
export type Size = { width: number; height: number }
/** The part of the screen that the box may use. */
export type Area = { left: number; right: number; top: number; bottom: number }
export type Corner = { side: 'left' | 'right'; end: 'top' | 'bottom' }

export type SizeRules = {
  minWidth: number
  /** Widths that pull the edge towards them. */
  widths: number[]
  /** The height is always a number of whole lines, so that no line is cut in half. */
  lineHeight: number
  padding: number
}

/** Space kept free at the sides and above the camera controls. */
export const EDGE = 8
export const CONTROLS_GAP = 12
export const MIN_LINES = 2
/** From this close, a snap point pulls. */
const PULL = 12
/** How far from a corner a finger still takes its handle. */
const REACH = 34

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function snap(value: number, points: number[]): number {
  const nearest = points.reduce((a, b) => (Math.abs(b - value) < Math.abs(a - value) ? b : a), Infinity)
  return Math.abs(nearest - value) <= PULL ? nearest : value
}

/** With too little room, the box keeps its top left corner in the area. */
const limitsOf = (area: Area, size: Size) => ({
  maxX: Math.max(area.left, area.right - size.width),
  maxY: Math.max(area.top, area.bottom - size.height),
})

/** Centred, directly below the front lens. */
export const homeOf = (area: Area, size: Size): Place => ({
  x: Math.round((area.left + area.right - size.width) / 2),
  y: area.top,
})

export function clampPlace({ x, y }: Place, area: Area, size: Size): Place {
  const { maxX, maxY } = limitsOf(area, size)
  return { x: clamp(x, area.left, maxX), y: clamp(y, area.top, maxY) }
}

/** A box that became wider or narrower since it was placed keeps its middle where it was. */
export const placeFor = ({ x, y, width }: SavedPlace, size: Size): Place => ({
  x: width == null ? x : Math.round(x - (size.width - width) / 2),
  y,
})

/** Snaps to the left, centre and right, and to the top, middle and bottom. */
export function snapPlace(place: Place, area: Area, size: Size) {
  const { maxX, maxY } = limitsOf(area, size)
  const { x, y } = clampPlace(place, area, size)
  const columns = [area.left, homeOf(area, size).x, maxX]
  const rows = [area.top, Math.round((area.top + maxY) / 2), maxY]
  const to = { x: snap(x, columns), y: snap(y, rows) }
  return { ...to, snappedX: columns.includes(to.x), snappedY: rows.includes(to.y) }
}

export const linesIn = (height: number, { lineHeight, padding }: Pick<SizeRules, 'lineHeight' | 'padding'>) =>
  // The small addition keeps rounding errors from costing a line.
  Math.floor((height - padding * 2) / lineHeight + 0.01)

export function cornerAt(finger: Place, place: Place, { width, height }: Size): Corner | null {
  const left = Math.abs(finger.x - place.x)
  const right = Math.abs(finger.x - place.x - width)
  const top = Math.abs(finger.y - place.y)
  const bottom = Math.abs(finger.y - place.y - height)
  if (Math.min(left, right) > REACH || Math.min(top, bottom) > REACH) return null
  return { side: left < right ? 'left' : 'right', end: top < bottom ? 'top' : 'bottom' }
}

/** Moves one corner by a distance, while the opposite corner stays where it is. */
export function resize(from: Place & Size, corner: Corner, by: Place, area: Area, rules: SizeRules): Place & Size {
  const { minWidth, widths, lineHeight, padding } = rules
  const right = from.x + from.width
  const bottom = from.y + from.height
  const isLeft = corner.side === 'left'
  const isTop = corner.end === 'top'

  const maxWidth = Math.max(minWidth, isLeft ? right - area.left : area.right - from.x)
  const points = [...widths, maxWidth].filter((w) => w >= minWidth && w <= maxWidth)
  const width = snap(clamp(from.width + (isLeft ? -by.x : by.x), minWidth, maxWidth), points)

  const maxHeight = isTop ? bottom - area.top : area.bottom - from.y
  const wanted = Math.round((from.height + (isTop ? -by.y : by.y) - padding * 2) / lineHeight)
  const lines = clamp(wanted, MIN_LINES, Math.max(MIN_LINES, linesIn(maxHeight, rules)))
  const height = lines * lineHeight + padding * 2

  return { x: isLeft ? right - width : from.x, y: isTop ? bottom - height : from.y, width, height }
}

const numbers = (value: unknown, keys: string[]) =>
  typeof value === 'object' && value !== null && keys.every((key) => Number.isFinite((value as Record<string, unknown>)[key]))

/** A place read from storage, unless it is damaged. */
export function readPlace(value: unknown): SavedPlace | null {
  if (!numbers(value, ['x', 'y'])) return null
  const { x, y, width } = value as SavedPlace
  return numbers(value, ['width']) ? { x, y, width } : { x, y }
}

/** A size read from storage, unless it is damaged. */
export function readSize(value: unknown): Size | null {
  if (!numbers(value, ['width', 'height'])) return null
  const { width, height } = value as Size
  return { width, height }
}
