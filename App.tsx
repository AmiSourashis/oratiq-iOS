import { useEffect, useState } from 'react'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { readPlace, readSize } from './src/boxPlace'
import { CameraScreen } from './src/CameraScreen'
import { LANGUAGES } from './src/languages'
import { ScriptScreen, type Setup } from './src/ScriptScreen'
import { load, save } from './src/storage'

function restore(): Setup {
  const saved = load()
  return {
    script: saved.script ?? '',
    language: LANGUAGES.find((language) => language.label === saved.language) ?? LANGUAGES[0]!,
    engine: 'phone',
    fontSize: saved.fontSize ?? 28,
    box: readPlace(saved.box),
    boxSize: readSize(saved.boxSize),
  }
}

export default function App() {
  const [setup, setSetup] = useState<Setup>(restore)
  const [filming, setFilming] = useState(false)
  const { script, language, fontSize, box, boxSize } = setup

  useEffect(() => {
    const timer = setTimeout(() => save({ script, language: language.label, fontSize, box, boxSize }), 400)
    return () => clearTimeout(timer)
  }, [script, language, fontSize, box, boxSize])

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {filming ? (
        <CameraScreen
          setup={setup}
          onFontSize={(size) => setSetup((current) => ({ ...current, fontSize: size }))}
          onMoveBox={(place) => setSetup((current) => ({ ...current, box: place }))}
          onResizeBox={(size) => setSetup((current) => ({ ...current, boxSize: size }))}
          onClose={() => setFilming(false)}
        />
      ) : (
        <ScriptScreen setup={setup} onChange={setSetup} onStart={() => setFilming(true)} />
      )}
    </SafeAreaProvider>
  )
}
