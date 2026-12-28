/** Where the script box may go. All values are in points from the top left of the screen. */

export type Place = { x: number; y: number }
export type Bounds = { minX: number; maxX: number; minY: number; maxY: number }

type Room = {
  screenWidth: number
  boxWidth: number
  boxHeight: number
  /** First free line below the front lens. */
  top: number
  /** First line taken by the camera controls. */
  bottom: number
  left: number
  right: number
}

/** Space kept free at the sides and above the camera controls. */
export const EDGE = 8
export const CONTROLS_GAP = 12
/** Close to its usual place, the box is pulled back into it. */
const PULL = 14

export function boundsOf({ screenWidth, boxWidth, boxHeight, top, bottom, left, right }: Room): Bounds {
  const minX = left + EDGE
  return {
    minX,
    maxX: Math.max(minX, screenWidth - right - EDGE - boxWidth),
    minY: top,
    // With too little room, stay below the lens.
    maxY: Math.max(top, bottom - CONTROLS_GAP - boxHeight),
  }
}

export const clampPlace = ({ x, y }: Place, { minX, maxX, minY, maxY }: Bounds): Place => ({
  x: Math.min(maxX, Math.max(minX, x)),
  y: Math.min(maxY, Math.max(minY, y)),
})

export const isNear = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) <= PULL

/** A place read from storage, unless it is damaged. */
export function readPlace(value: unknown): Place | null {
  if (typeof value !== 'object' || value === null) return null
  const { x, y } = value as Partial<Place>
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x!, y: y! } : null
}
