import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clampPlace, cornerAt, homeOf, placeFor, readPlace, readSize, resize, snapPlace } from '../src/boxPlace.ts'

const area = { left: 8, right: 392, top: 57, bottom: 668 }
const size = { width: 280, height: 232 }
const rules = { minWidth: 160, widths: [200, 280, 340], lineHeight: 40, padding: 16 }
const from = { x: 60, y: 200, ...size }
const bottomRight = { side: 'right', end: 'bottom' } as const
const topLeft = { side: 'left', end: 'top' } as const

test('the box stays inside its area', () => {
  assert.deepEqual(clampPlace({ x: -500, y: -500 }, area, size), { x: 8, y: 57 })
  assert.deepEqual(clampPlace({ x: 5000, y: 5000 }, area, size), { x: 112, y: 436 })
  assert.deepEqual(clampPlace({ x: 90, y: 200 }, area, size), { x: 90, y: 200 })
})

test('with too little room, the box stays below the lens and at the left edge', () => {
  assert.deepEqual(clampPlace({ x: 60, y: 400 }, { ...area, bottom: 200 }, { ...size, width: 500 }), { x: 8, y: 57 })
})

test('moving snaps to three columns and three rows', () => {
  assert.deepEqual(homeOf(area, size), { x: 60, y: 57 })
  assert.deepEqual(snapPlace({ x: 68, y: 66 }, area, size), { x: 60, y: 57, snappedX: true, snappedY: true })
  assert.deepEqual(snapPlace({ x: 105, y: 240 }, area, size), { x: 112, y: 247, snappedX: true, snappedY: true })
  assert.deepEqual(snapPlace({ x: 85, y: 430 }, area, size), { x: 85, y: 436, snappedX: false, snappedY: true })
  assert.deepEqual(snapPlace({ x: 85, y: 150 }, area, size), { x: 85, y: 150, snappedX: false, snappedY: false })
})

test('a corner moves while the opposite corner stays', () => {
  assert.deepEqual(resize(from, bottomRight, { x: -50, y: 45 }, area, rules), { x: 60, y: 200, width: 230, height: 272 })
  const next = resize(from, topLeft, { x: 50, y: 45 }, area, rules)
  assert.deepEqual(next, { x: 110, y: 240, width: 230, height: 192 })
  assert.equal(next.x + next.width, from.x + from.width)
  assert.equal(next.y + next.height, from.y + from.height)
})

test('the width snaps, and the height keeps whole lines', () => {
  assert.equal(resize(from, bottomRight, { x: -72, y: 0 }, area, rules).width, 200)
  for (let y = -300; y < 600; y += 7) {
    const { height } = resize(from, bottomRight, { x: 0, y }, area, rules)
    assert.equal((height - 32) % 40, 0)
    assert.ok(height >= 112)
  }
})

test('no corner can leave the area', () => {
  for (const side of ['left', 'right'] as const) {
    for (const end of ['top', 'bottom'] as const) {
      for (const far of [-5000, 5000]) {
        const r = resize(from, { side, end }, { x: far, y: far }, area, rules)
        assert.ok(r.x >= area.left && r.y >= area.top && r.x + r.width <= area.right && r.y + r.height <= area.bottom)
        assert.ok(r.width >= rules.minWidth)
      }
    }
  }
})

test('only the corners resize', () => {
  assert.deepEqual(cornerAt({ x: 335, y: 440 }, from, size), bottomRight)
  assert.deepEqual(cornerAt({ x: 50, y: 190 }, from, size), topLeft)
  assert.equal(cornerAt({ x: 200, y: 205 }, from, size), null)
  assert.equal(cornerAt({ x: 200, y: 300 }, from, size), null)
})

test('a box that grows with its text stays centred', () => {
  assert.deepEqual(placeFor({ x: 98, y: 200, width: 195 }, { width: 273, height: 200 }), { x: 59, y: 200 })
  assert.deepEqual(placeFor({ x: 98, y: 200 }, { width: 273, height: 200 }), { x: 98, y: 200 })
})

test('damaged saved values are ignored', () => {
  assert.deepEqual(readPlace({ x: 10, y: 20 }), { x: 10, y: 20 })
  assert.deepEqual(readPlace({ x: 10, y: 20, width: 30 }), { x: 10, y: 20, width: 30 })
  assert.deepEqual(readSize({ width: 10, height: 20 }), { width: 10, height: 20 })
  for (const bad of [undefined, null, 'x', {}, { x: 1, width: 1 }, { x: '1', y: 2 }, { x: null, y: 2 }]) {
    assert.equal(readPlace(bad), null)
    assert.equal(readSize(bad), null)
  }
})
