import type { ReactNode } from 'react'
import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { type AndroidSymbol, type SFSymbol, SymbolView } from 'expo-symbols'
import { colors } from './theme'

const HAS_GLASS = isLiquidGlassAvailable() && isGlassEffectAPIAvailable()

type GlassProps = {
  children?: ReactNode
  style?: StyleProp<ViewStyle>
  interactive?: boolean
  /** Lets more of the camera picture through. Not for panels with much text. */
  clear?: boolean
}

/** Labels grow with the phone's text size, but not until they break the controls. */
export const MAX_SCALE = 1.3

/** Apple's Liquid Glass from iOS 26, and a dark translucent panel elsewhere. */
export function Glass({ children, style, interactive = false, clear = false }: GlassProps) {
  if (!HAS_GLASS) return <View style={[styles.panel, style]}>{children}</View>
  return (
    <GlassView colorScheme="dark" glassEffectStyle={clear ? 'clear' : 'regular'} isInteractive={interactive} style={style}>
      {children}
    </GlassView>
  )
}

export type IconName = { ios: SFSymbol; android: AndroidSymbol }

export const icons = {
  script: { ios: 'doc.text', android: 'description' },
  flip: { ios: 'arrow.triangle.2.circlepath', android: 'cameraswitch' },
  exposure: { ios: 'plusminus.circle', android: 'exposure' },
  textSize: { ios: 'textformat.size', android: 'format_size' },
  light: { ios: 'flashlight.on.fill', android: 'flashlight_on' },
  voice: { ios: 'waveform', android: 'graphic_eq' },
  sun: { ios: 'sun.max.fill', android: 'light_mode' },
  done: { ios: 'checkmark', android: 'check' },
  top: { ios: 'arrow.up', android: 'arrow_upward' },
  video: { ios: 'video.fill', android: 'videocam' },
} satisfies Record<string, IconName>

export function Icon({ name, size = 22, color = colors.text }: { name: IconName; size?: number; color?: string }) {
  return (
    <SymbolView
      name={{ ...name, web: name.android }}
      size={size}
      tintColor={color}
      style={{ width: size, height: size }}
    />
  )
}

type ButtonProps = {
  /** Read aloud by screen readers. Shown too, unless there is an icon. */
  label: string
  onPress(): void
  icon?: IconName
  /** Text shown in place of the label. */
  children?: string
  size?: number
  selected?: boolean
  disabled?: boolean
}

/** A round button with an icon, or a capsule with text. */
export function GlassButton({ label, onPress, icon, children, size = 48, selected = false, disabled = false }: ButtonProps) {
  const color = selected ? colors.active : colors.text
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
    >
      <Glass
        clear
        interactive={!disabled}
        style={[
          styles.button,
          { minWidth: size, height: size, borderRadius: size / 2 },
          icon == null && styles.capsule,
        ]}
      >
        {icon != null ? (
          <Icon name={icon} size={Math.round(size * 0.46)} color={disabled ? colors.secondary : color} />
        ) : (
          <Text maxFontSizeMultiplier={MAX_SCALE} style={[styles.label, { color: disabled ? colors.secondary : color }]}>{children ?? label}</Text>
        )}
      </Glass>
    </Pressable>
  )
}

export type ToolItem = {
  key: string
  label: string
  icon?: IconName
  text?: string
  selected: boolean
  onPress(): void
}

/** Several tools on one piece of glass, so the picture stays in charge. */
export function Toolbar({ items }: { items: ToolItem[] }) {
  return (
    <Glass clear style={styles.toolbar}>
      {items.map(({ key, label, icon, text, selected, onPress }) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ selected }}
          onPress={onPress}
          style={({ pressed }) => [styles.tool, (selected || pressed) && styles.toolSelected]}
        >
          {icon != null ? (
            <Icon name={icon} color={selected ? colors.active : colors.text} />
          ) : (
            <Text maxFontSizeMultiplier={MAX_SCALE} style={[styles.label, { color: selected ? colors.active : colors.text }]}>
              {text}
            </Text>
          )}
        </Pressable>
      ))}
    </Glass>
  )
}

type SegmentedProps<T extends string> = { options: readonly T[]; value: T; onChange(value: T): void }

export function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  return (
    <View style={styles.segments}>
      {options.map((option) => {
        const selected = option === value
        return (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option)}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text numberOfLines={1} maxFontSizeMultiplier={MAX_SCALE} style={[styles.label, { color: selected ? colors.text : colors.secondary }]}>
              {option}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.panel },
  button: { alignItems: 'center', justifyContent: 'center' },
  capsule: { paddingHorizontal: 16 },
  label: { fontSize: 15, fontWeight: '600' },
  segments: { flexDirection: 'row', borderRadius: 24, padding: 4, backgroundColor: 'rgba(118,118,128,0.24)' },
  toolbar: { flexDirection: 'row', borderRadius: 26, padding: 4 },
  tool: { minWidth: 48, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  toolSelected: { backgroundColor: 'rgba(0,0,0,0.35)' },
  segment: { flex: 1, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segmentSelected: { backgroundColor: 'rgba(255,255,255,0.2)' },
})
