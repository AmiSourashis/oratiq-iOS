import { useEffect, useRef, useState } from 'react'
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { SavedPlace, Size } from './boxPlace'
import { LANGUAGES, type Language } from './languages'
import { readingTime, wordCount } from './reading'
import { type EngineName, engineProblem } from './speech'
import { colors } from './theme'
import { GlassButton, Icon, icons, Segmented } from './ui'

export type Setup = {
  script: string
  language: Language
  engine: EngineName
  fontSize: number
  /** Where the creator put the script box, or null for its usual place below the lens. */
  box: SavedPlace | null
  /** The size the creator gave the script box, or null for its usual size. */
  boxSize: Size | null
}

const SAMPLE = `Hello everyone and welcome back to my channel. Today I want to show you three simple tricks that will make your videos look professional.

The first trick is about light. Stand in front of a window and let the sun do the work.

The second trick is about sound. Record in a small room and keep the phone close to your mouth.

The third trick is about energy. Smile before you press record, because people can hear it in your voice.`

const LABELS = LANGUAGES.map((language) => language.label)

type Props = { setup: Setup; onChange(setup: Setup): void; onStart(): void }

export function ScriptScreen({ setup, onChange, onStart }: Props) {
  const insets = useSafeAreaInsets()
  const input = useRef<TextInputInstance>(null)
  const [writing, setWriting] = useState(false)

  // Android can hide the keyboard and leave the text field focused.
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const subscription = Keyboard.addListener('keyboardDidHide', () => input.current?.blur())
    return () => subscription.remove()
  }, [])

  const words = wordCount(setup.script)
  const empty = words === 0
  const problem = engineProblem(setup.engine)
  // Cloud speech needs a developer key, so most people never see this choice.
  const cloudReady = engineProblem('cloud') == null

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">Script</Text>
        {writing ? (
          <GlassButton label="Done" size={40} onPress={() => input.current?.blur()} />
        ) : (
          empty && <GlassButton label="Try a Sample" size={40} onPress={() => onChange({ ...setup, script: SAMPLE })} />
        )}
      </View>

      <TextInput
        ref={input}
        style={styles.input}
        multiline
        textAlignVertical="top"
        keyboardAppearance="dark"
        selectionColor={colors.active}
        placeholder="Write or paste what you want to say. It scrolls as you speak."
        placeholderTextColor={colors.secondary}
        value={setup.script}
        onChangeText={(script) => onChange({ ...setup, script })}
        onFocus={() => setWriting(true)}
        onBlur={() => setWriting(false)}
      />

      {!writing && (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          <Segmented
            options={LABELS}
            value={setup.language.label}
            onChange={(label) => onChange({ ...setup, language: LANGUAGES.find((l) => l.label === label)! })}
          />
          {cloudReady && (
            <Segmented
              options={['Phone speech', 'Cloud speech']}
              value={setup.engine === 'cloud' ? 'Cloud speech' : 'Phone speech'}
              onChange={(label) => onChange({ ...setup, engine: label === 'Cloud speech' ? 'cloud' : 'phone' })}
            />
          )}
          {problem != null && <Text style={styles.problem}>{problem}</Text>}
          <View style={styles.start}>
            <Text maxFontSizeMultiplier={1.4} style={styles.length}>{empty ? 'No words yet' : `${words} ${words === 1 ? 'word' : 'words'}\n${readingTime(words)}`}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Camera"
              accessibilityState={{ disabled: empty }}
              disabled={empty}
              onPress={onStart}
              style={({ pressed }) => [styles.primary, empty && styles.primaryDisabled, pressed && styles.pressed]}
            >
              <Icon name={icons.video} size={20} color={empty ? colors.secondary : '#000000'} />
              <Text maxFontSizeMultiplier={1.3} style={[styles.primaryLabel, empty && { color: colors.secondary }]}>Open Camera</Text>
            </Pressable>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56, paddingHorizontal: 20 },
  title: { color: colors.text, fontSize: 34, fontWeight: '700' },
  input: { flex: 1, paddingHorizontal: 20, paddingTop: 8, color: colors.text, fontSize: 20, lineHeight: 30 },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  problem: { color: '#FF9F0A', fontSize: 15, paddingHorizontal: 4 },
  start: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 4 },
  length: { color: colors.secondary, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  primary: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 54, borderRadius: 27, paddingHorizontal: 24, backgroundColor: colors.active },
  primaryDisabled: { backgroundColor: 'rgba(120,120,128,0.32)' },
  pressed: { opacity: 0.75 },
  primaryLabel: { color: '#000000', fontSize: 17, fontWeight: '600' },
})
