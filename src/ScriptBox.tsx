import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Easing, type GestureResponderEvent, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'
import {
  type Area, clampPlace, type Corner, cornerAt, homeOf, type Place, resize, type SavedPlace, type Size, type SizeRules, snapPlace,
} from './boxPlace'
import { thud, tick } from './haptics'
import { reduceMotion } from './motion'
import { colors } from './theme'

type Props = {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  size: Size
  sizeRules: SizeRules
  area: Area
  /** Where the creator put the box, or null for its usual place below the lens. */
  place: Place | null
  /** Whether the box wobbles, and can be moved and resized. */
  editing: boolean
  /** The creator held the box. */
  onHold(): void
  onMove(place: SavedPlace | null): void
  onResize(size: Size): void
}

const HOLD_MS = 500
const SLOP = 10
/** The box is much wider than an app icon, so a small angle already shows. */
const WOBBLE = '0.8deg'
const WOBBLE_MS = 125
const CORNERS: Corner[] = [
  { side: 'left', end: 'top' },
  { side: 'right', end: 'top' },
  { side: 'left', end: 'bottom' },
  { side: 'right', end: 'bottom' },
]

/**
 * Hold the box and it wobbles, like the icons on an iPhone's Home Screen. Then
 * drag it to move it, or drag a corner to resize it.
 */
export function ScriptBox(props: Props) {
  const { children, style, size, area, place, editing } = props
  const latest = useRef(props)
  latest.current = props

  const shown = clampPlace(place ?? homeOf(area, size), area, size)
  /** Where the box is, or is on its way to. */
  const at = useRef(shown)
  const held = useRef(false)
  const position = useRef(new Animated.ValueXY(shown)).current
  // Resizing from the left or the top also moves the box. That part is laid out
  // together with the size, or the opposite edge would tremble.
  const shift = useRef({ x: 0, y: 0 })
  const [frame, setFrame] = useState<{ left: number; top: number; size: Size | null }>({ left: 0, top: 0, size: null })
  const { width, height } = frame.size ?? size
  const turn = useRef(new Animated.Value(0)).current
  const lift = useRef(new Animated.Value(0)).current

  const hand = useMemo(() => {
    const slide = (axis: 'x' | 'y', to: number, smooth: boolean) => {
      at.current = { ...at.current, [axis]: to }
      const toValue = to - shift.current[axis]
      if (!smooth || reduceMotion()) position[axis].setValue(toValue)
      else Animated.spring(position[axis], { toValue, useNativeDriver: true, speed: 24, bounciness: 0 }).start()
    }
    const glide = (to: Place) => {
      slide('x', to.x, true)
      slide('y', to.y, true)
    }
    const raise = (up: boolean) =>
      Animated.spring(lift, { toValue: up ? 1 : 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start()

    let finger: number | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let start = { x: 0, y: 0 }
    let from: Place & Size = { x: 0, y: 0, width: 0, height: 0 }
    let current = from
    let corner: Corner | null = null
    let dragged = false

    const touchOf = (event: GestureResponderEvent) => {
      const touch = event.nativeEvent.touches.find((t) => Number(t.identifier) === finger)
      return touch != null ? { x: touch.pageX, y: touch.pageY } : null
    }
    const take = (by: Corner | null) => {
      held.current = true
      dragged = false
      corner = by
      from = { ...at.current, ...latest.current.size }
      current = from
      if (corner == null) raise(true)
    }
    const letGo = () => {
      clearTimeout(timer)
      finger = null
      if (!held.current) return
      held.current = false
      raise(false)
      const { area, size, place, onMove, onResize } = latest.current
      if (!dragged) {
        glide(clampPlace(place ?? homeOf(area, size), area, size))
        return
      }
      const next = corner != null ? { width: current.width, height: current.height } : size
      if (corner != null) {
        setFrame({ left: shift.current.x, top: shift.current.y, size: null })
        onResize(next)
      }
      const home = homeOf(area, next)
      const { x, y } = at.current
      onMove(x === home.x && y === home.y ? null : { x, y, width: next.width })
    }

    const moveTo = (to: Place) => {
      const { area, size } = latest.current
      const next = snapPlace(to, area, size)
      let clicked = false
      for (const axis of ['x', 'y'] as const) {
        if (next[axis] === at.current[axis]) continue
        const snapped = axis === 'x' ? next.snappedX : next.snappedY
        clicked ||= snapped
        slide(axis, next[axis], snapped)
      }
      if (clicked) tick()
    }
    const resizeBy = (by: Place, corner: Corner) => {
      const { area, sizeRules } = latest.current
      const next = resize(from, corner, by, area, sizeRules)
      if (next.width === current.width && next.height === current.height) return
      const widthClicked = next.width !== current.width && sizeRules.widths.includes(next.width)
      if (widthClicked || next.height !== current.height) tick()
      shift.current = { x: shift.current.x + next.x - current.x, y: shift.current.y + next.y - current.y }
      at.current = { x: next.x, y: next.y }
      current = next
      setFrame({ left: shift.current.x, top: shift.current.y, size: { width: next.width, height: next.height } })
    }

    return {
      glide,
      letGo,
      // These only watch the touches, so the script below still scrolls by hand.
      touches: {
        onTouchStart: (event: GestureResponderEvent) => {
          // A second finger does not take over.
          if (finger != null && event.nativeEvent.touches.length > 1) return
          letGo()
          finger = Number(event.nativeEvent.identifier)
          start = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }
          if (latest.current.editing) {
            take(cornerAt(start, at.current, latest.current.size))
            return
          }
          timer = setTimeout(() => {
            thud()
            take(null)
            latest.current.onHold()
          }, HOLD_MS)
        },
        onTouchMove: (event: GestureResponderEvent) => {
          const now = touchOf(event)
          if (now == null) return
          const by = { x: now.x - start.x, y: now.y - start.y }
          if (!held.current) {
            if (Math.hypot(by.x, by.y) > SLOP) clearTimeout(timer)
            return
          }
          if (!dragged && Math.hypot(by.x, by.y) < 3) return
          dragged = true
          if (corner != null) resizeBy(by, corner)
          else moveTo({ x: from.x + by.x, y: from.y + by.y })
        },
        onTouchEnd: (event: GestureResponderEvent) => {
          if (finger == null || touchOf(event) == null) letGo()
        },
        onTouchCancel: letGo,
      },
    }
  }, [position, lift])

  // The room changes with the text size and with the controls that are open.
  useEffect(() => {
    if (held.current) return
    if (at.current.x !== shown.x || at.current.y !== shown.y) hand.glide(shown)
  }, [hand, shown.x, shown.y])

  useEffect(() => {
    if (!editing) {
      hand.letGo()
      return
    }
    if (reduceMotion()) return
    const to = (toValue: number, duration: number) =>
      Animated.timing(turn, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true })
    const wobble = Animated.loop(Animated.sequence([to(1, WOBBLE_MS), to(-1, WOBBLE_MS * 2), to(0, WOBBLE_MS)]))
    wobble.start()
    return () => {
      wobble.stop()
      to(0, WOBBLE_MS).start()
    }
  }, [hand, editing, turn])

  useEffect(() => hand.letGo, [hand])

  return (
    <Animated.View
      {...hand.touches}
      pointerEvents="box-none"
      style={[styles.box, { left: frame.left, top: frame.top, transform: position.getTranslateTransform() }]}
    >
      <Animated.View
        style={{
          width,
          height,
          transform: [
            { rotate: turn.interpolate({ inputRange: [-1, 1], outputRange: [`-${WOBBLE}`, WOBBLE] }) },
            { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] }) },
          ],
        }}
      >
        {children}
        {editing && (
          <>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, style, styles.outline]} />
            {CORNERS.map(({ side, end }) => (
              // The part you see is a piece of a rounded frame. The part you touch is
              // larger, and React Native would drop it as empty without collapsable.
              <View key={side + end} collapsable={false} style={[styles.reach, { [side]: -OUTSIDE, [end]: -OUTSIDE }]}>
                <View style={[styles.handle, { [side]: OUTSIDE, [end]: OUTSIDE }]}>
                  <View style={[styles.arc, { [side]: 0, [end]: 0 }]} />
                </View>
              </View>
            ))}
          </>
        )}
      </Animated.View>
    </Animated.View>
  )
}

/** How far the touch area of a handle reaches outside the box. */
const OUTSIDE = 14

const styles = StyleSheet.create({
  box: { position: 'absolute' },
  outline: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.5)' },
  reach: { position: 'absolute', width: 48, height: 48 },
  // Inside the dark box, so it also shows in front of a white wall.
  handle: { position: 'absolute', width: 36, height: 36, overflow: 'hidden' },
  arc: { position: 'absolute', width: 100, height: 100, borderRadius: 30, borderCurve: 'continuous', borderWidth: 5, borderColor: colors.active },
})
