import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boundsOf, clampPlace, isNear, readPlace } from '../src/boxPlace.ts'

const room = { screenWidth: 400, boxWidth: 280, boxHeight: 260, top: 57, bottom: 680, left: 0, right: 0 }

test('the box stays on screen, below the lens and above the controls', () => {
  const bounds = boundsOf(room)
  assert.deepEqual(clampPlace({ x: -500, y: -500 }, bounds), { x: 8, y: 57 })
  const low = clampPlace({ x: 5000, y: 5000 }, bounds)
  assert.equal(low.x + room.boxWidth, 392)
  assert.equal(low.y + room.boxHeight, 668)
  assert.deepEqual(clampPlace({ x: 60, y: 200 }, bounds), { x: 60, y: 200 })
})

test('taller controls push the box up, and never above the lens', () => {
  assert.equal(clampPlace({ x: 60, y: 408 }, boundsOf({ ...room, bottom: 600 })).y, 328)
  assert.equal(clampPlace({ x: 60, y: 408 }, boundsOf({ ...room, bottom: 200 })).y, 57)
})

test('a box wider than the screen keeps its left edge visible', () => {
  assert.equal(clampPlace({ x: 60, y: 60 }, boundsOf({ ...room, boxWidth: 500 })).x, 8)
})

test('the usual place pulls from close by only', () => {
  assert.ok(isNear({ x: 60, y: 57 }, { x: 68, y: 65 }))
  assert.ok(!isNear({ x: 60, y: 57 }, { x: 60, y: 80 }))
})

test('a damaged saved place is ignored', () => {
  assert.deepEqual(readPlace({ x: 10, y: 20 }), { x: 10, y: 20 })
  for (const bad of [undefined, null, 'x', {}, { x: 1 }, { x: '1', y: 2 }, { x: null, y: 2 }]) assert.equal(readPlace(bad), null)
})
