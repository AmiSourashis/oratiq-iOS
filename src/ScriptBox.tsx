import { type ReactNode, useEffect, useMemo, useRef } from 'react'
import { Animated, Easing, type GestureResponderEvent, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'
import { type Bounds, clampPlace, isNear, type Place } from './boxPlace'
import { thud, tick } from './haptics'
import { reduceMotion } from './motion'

type Props = {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  width: number
  height: number
  bounds: Bounds
  /** Directly below the front lens. */
  home: Place
  /** Where the creator put the box, or null for its usual place. */
  place: Place | null
  /** Whether the box wobbles and follows the finger. */
  moving: boolean
  /** The creator held the box. */
  onHold(): void
  onPlace(place: Place | null): void
}

const HOLD_MS = 500
const SLOP = 10
/** The box is much wider than an app icon, so a small angle already shows. */
const WOBBLE = '0.8deg'
const WOBBLE_MS = 125

/**
 * Hold the box and it wobbles, like the icons on an iPhone's Home Screen. Then
 * drag it anywhere inside its bounds.
 */
export function ScriptBox(props: Props) {
  const { children, style, width, height, bounds, home, place, moving } = props
  const latest = useRef(props)
  latest.current = props

  const shown = clampPlace(place ?? home, bounds)
  /** Where the box is, or is on its way to. */
  const at = useRef(shown)
  const held = useRef(false)
  const position = useRef(new Animated.ValueXY(shown)).current
  const turn = useRef(new Animated.Value(0)).current
  const lift = useRef(new Animated.Value(0)).current

  const hand = useMemo(() => {
    const glide = (to: Place) => {
      at.current = to
      if (reduceMotion()) position.setValue(to)
      else Animated.spring(position, { toValue: to, useNativeDriver: true, speed: 20, bounciness: 0 }).start()
    }
    const raise = (up: boolean) =>
      Animated.spring(lift, { toValue: up ? 1 : 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start()

    let finger: number | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let start = { x: 0, y: 0 }
    let grip = { x: 0, y: 0 }
    let dragged = false

    const touchOf = (event: GestureResponderEvent) => {
      const touch = event.nativeEvent.touches.find((t) => Number(t.identifier) === finger)
      return touch != null ? { x: touch.pageX, y: touch.pageY } : null
    }
    const take = () => {
      held.current = true
      dragged = false
      grip = { x: start.x - at.current.x, y: start.y - at.current.y }
      raise(true)
    }
    const letGo = () => {
      clearTimeout(timer)
      finger = null
      if (!held.current) return
      held.current = false
      raise(false)
      const { home, bounds, place, onPlace } = latest.current
      if (!dragged) {
        glide(clampPlace(place ?? home, bounds))
        return
      }
      const end = clampPlace(at.current, bounds)
      glide(end)
      onPlace(isNear(end, home) ? null : end)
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
          if (latest.current.moving) {
            take()
            return
          }
          timer = setTimeout(() => {
            thud()
            take()
            latest.current.onHold()
          }, HOLD_MS)
        },
        onTouchMove: (event: GestureResponderEvent) => {
          const now = touchOf(event)
          if (now == null) return
          if (!held.current) {
            if (Math.hypot(now.x - start.x, now.y - start.y) > SLOP) clearTimeout(timer)
            return
          }
          if (!dragged && Math.hypot(now.x - start.x, now.y - start.y) < 3) return
          dragged = true
          const { home, bounds } = latest.current
          const to = clampPlace({ x: now.x - grip.x, y: now.y - grip.y }, bounds)
          if (isNear(to, home)) {
            if (at.current.x === home.x && at.current.y === home.y) return
            tick()
            glide(home)
            return
          }
          at.current = to
          position.setValue(to)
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
    if (!moving) {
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
  }, [hand, moving, turn])

  useEffect(() => hand.letGo, [hand])

  return (
    <Animated.View
      {...hand.touches}
      style={[styles.box, { width, height, transform: position.getTranslateTransform() }]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            transform: [
              { rotate: turn.interpolate({ inputRange: [-1, 1], outputRange: [`-${WOBBLE}`, WOBBLE] }) },
              { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] }) },
            ],
          },
        ]}
      >
        {children}
        {moving && <View pointerEvents="none" style={[StyleSheet.absoluteFill, style, styles.outline]} />}
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  box: { position: 'absolute', left: 0, top: 0 },
  fill: { flex: 1 },
  outline: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)' },
})
