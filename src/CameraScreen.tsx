import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AppState, BackHandler, Linking, Platform, Pressable, StatusBar, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native'
import { useKeepAwake } from 'expo-keep-awake'
import { LinearGradient } from 'expo-linear-gradient'
import { Asset, requestPermissionsAsync } from 'expo-media-library'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  Camera,
  type CameraRef,
  type CameraSessionConfig,
  CommonResolutions,
  type Constraint,
  type Recorder,
  useCameraDevice,
  useCameraPermission,
  useMicrophonePermission,
  useVideoOutput,
} from 'react-native-vision-camera'
import ScriptAudio from '../modules/script-audio'
import { ScriptAligner } from './aligner'
import { type Area, clampPlace, CONTROLS_GAP, EDGE, homeOf, linesIn, MIN_LINES, placeFor, type SavedPlace, type Size, type SizeRules } from './boxPlace'
import { Dial } from './camera/Dial'
import { FocusLayer } from './camera/FocusLayer'
import { LensPicker } from './camera/LensPicker'
import { RecordButton } from './camera/RecordButton'
import { Timer } from './camera/Timer'
import { EXPOSURE_LIMIT, useLook } from './camera/useLook'
import { thud } from './haptics'
import { Pacer } from './pacer'
import type { Setup } from './ScriptScreen'
import { ScriptBox } from './ScriptBox'
import { ScriptView } from './ScriptView'
import { startSpeech } from './speech'
import { colors, SCRIPT_LINE } from './theme'
import { Glass, GlassButton, Icon, icons, MAX_SCALE, Segmented, Toolbar, type ToolItem } from './ui'

type Props = {
  setup: Setup
  onFontSize(size: number): void
  onMoveBox(place: SavedPlace | null): void
  onResizeBox(size: Size): void
  onClose(): void
}
type Phase = 'idle' | 'starting' | 'recording' | 'saving'
type Tool = 'text' | 'exposure' | 'format' | 'voice'

const RATES = [24, 30, 60]
/** Larger text would break long words in the script box. */
const MAX_TEXT = 40
const BOX_PADDING = 16
/** Usual width of the script box, as a part of the screen. Narrow, so the eyes do not visibly move from side to side. */
const BOX_WIDTH = 0.7
/** Height of the AE/AF LOCK label with the space around it. */
const LOCK_SPACE = 52
const GALLERY = Platform.OS === 'ios' ? 'Photos' : 'your gallery'

/** Native errors can carry a whole stack trace after the first line. */
const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).split('\n')[0]

export function CameraScreen(props: Props) {
  const { setup, onClose } = props
  const camera = useCameraPermission()
  const microphone = useMicrophonePermission()
  const [asked, setAsked] = useState(false)
  const { requestPermission: askCamera } = camera
  const { requestPermission: askMicrophone } = microphone

  useEffect(() => {
    const ask = async () => {
      await askCamera()
      await askMicrophone()
      if (setup.engine === 'phone') await ScriptAudio.requestSpeechPermission?.()
      setAsked(true)
    }
    ask()
  }, [askCamera, askMicrophone, setup.engine])

  if (!asked) return <View style={styles.screen} />
  if (!camera.hasPermission || !microphone.hasPermission) {
    return (
      <View style={[styles.screen, styles.centred]}>
        <Text style={styles.message}>Allow the camera and the microphone in Settings to film your video.</Text>
        <GlassButton label="Open Settings" selected onPress={() => Linking.openSettings()} />
        <GlassButton label="Back to Script" onPress={onClose} />
      </View>
    )
  }
  return <Studio {...props} />
}

function Studio({ setup, onFontSize, onMoveBox, onResizeBox, onClose }: Props) {
  useKeepAwake()
  const insets = useSafeAreaInsets()
  const screen = useWindowDimensions()
  const camera = useRef<CameraRef>(null)
  const [facing, setFacing] = useState<'front' | 'back'>('front')
  // On iPhones, ask for the camera that joins all lenses, so zoom can switch between them.
  const device = useCameraDevice(facing, Platform.OS === 'ios' && facing === 'back' ? ALL_LENSES : undefined)
  const look = useLook(camera, device)
  const [light, setLight] = useState(false)
  const [ultraHd, setUltraHd] = useState(false)
  const [rate, setRate] = useState(30)
  const [tool, setTool] = useState<Tool | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [editing, setEditing] = useState(false)
  /** Where the camera controls begin, once they have been laid out. */
  const [controlsTop, setControlsTop] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [heard, setHeard] = useState('')
  const [sound, setSound] = useState({ seconds: 0, level: 0 })
  const fontSize = Math.min(setup.fontSize, MAX_TEXT)

  const aligner = useMemo(() => new ScriptAligner(setup.script), [setup.script])
  const pacer = useMemo(() => new Pacer(aligner.tokens.length), [aligner])
  const [position, setPosition] = useState(0)

  const formats = useMemo(() => {
    if (device == null) return { ultraHd: false, rates: [30] }
    const sizes = device.getSupportedResolutions('video')
    return {
      ultraHd: sizes.some((size) => Math.max(size.width, size.height) >= 3840),
      rates: RATES.filter((fps) => device.supportsFPS(fps)),
    }
  }, [device])
  const uses4k = ultraHd && formats.ultraHd
  const fps = formats.rates.includes(rate) ? rate : 30

  const videoOutput = useVideoOutput({
    targetResolution: uses4k ? CommonResolutions.UHD_16_9 : CommonResolutions.FHD_16_9,
    enableAudio: true,
    // On iOS only this recording path hands over the audio buffers.
    enablePersistentRecorder: Platform.OS === 'ios',
  })
  const outputs = useMemo(() => [videoOutput], [videoOutput])
  const constraints = useMemo<Constraint[]>(() => [{ resolutionBias: videoOutput }, { fps }], [videoOutput, fps])
  // Recording before the camera has finished switching would lose the take.
  const wanted = useMemo(() => ({ device, outputs, constraints }), [device, outputs, constraints])
  const [configured, setConfigured] = useState<object | null>(null)
  const ready = configured === wanted
  const recorder = useRef<Recorder | null>(null)
  const speech = useRef<{ stop(): void } | null>(null)

  const stopSpeech = useCallback(() => {
    speech.current?.stop()
    speech.current = null
  }, [])

  useEffect(() => {
    const stats = ScriptAudio.addListener('onStats', (stats) => {
      setSound(stats)
      pacer.sound(stats.level, Date.now())
    })
    return () => {
      stats.remove()
      stopSpeech()
      recorder.current?.stopRecording().catch(() => {})
    }
  }, [stopSpeech, pacer])

  useEffect(() => {
    if (phase !== 'recording') return
    const timer = setInterval(() => setPosition(pacer.tick(Date.now())), 80)
    return () => clearInterval(timer)
  }, [phase, pacer])

  // Good news goes away by itself. Problems stay until tapped.
  useEffect(() => {
    if (notice == null || !notice.startsWith('Saved')) return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    ScriptAudio.setHapticsAllowed?.(phase === 'idle')
  }, [phase])

  const { reset } = look
  const leave = useCallback(() => {
    reset()
    onClose()
  }, [reset, onClose])

  // Closes any open tool, so that the box can also go where the tool was.
  const hold = useCallback(() => {
    setTool(null)
    setEditing(true)
  }, [])

  // Android's back gesture returns to the script, and never interrupts a take.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (editing) setEditing(false)
      else if (phase === 'idle') {
        if (tool != null) setTool(null)
        else leave()
      }
      return true
    })
    return () => subscription.remove()
  }, [editing, phase, tool, leave])

  // iPhones turn the light off in the background and leave it off.
  useEffect(() => {
    if (Platform.OS !== 'ios') return
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') setLight(false)
    })
    return () => subscription.remove()
  }, [])

  const save = async (path: string) => {
    recorder.current = null
    stopSpeech()
    setPhase('saving')
    try {
      const permission = await requestPermissionsAsync(true, ['video'])
      if (!permission.granted) {
        setNotice(`The video was not saved. Allow access to ${GALLERY} in Settings, then record again.`)
        return
      }
      await Asset.create(path.startsWith('file://') ? path : `file://${path}`)
      ScriptAudio.deleteRecording(path)
      setNotice(`Saved to ${GALLERY}`)
    } catch (error) {
      setNotice(`The video could not be saved: ${message(error)}`)
    } finally {
      setPhase('idle')
    }
  }

  const start = async () => {
    thud()
    setPhase('starting')
    setTool(null)
    setEditing(false)
    setNotice(null)
    setHeard('')
    setSound({ seconds: 0, level: 0 })
    aligner.beginTake()
    pacer.seek(aligner.position)
    try {
      // A speech problem must not cost the creator their take.
      try {
        speech.current = startSpeech(setup.engine, setup.language, setup.script, {
          onTranscript: (text, droppedWords) => {
            setHeard(text.slice(-80))
            const before = aligner.position
            const after = aligner.update(text, droppedWords)
            if (after === before) return
            pacer.confirm(after, Date.now())
            setPosition(pacer.position)
          },
          onError: setNotice,
        })
      } catch (error) {
        setNotice(`${message(error)} Scroll by hand instead.`)
      }
      const next = await videoOutput.createRecorder({})
      recorder.current = next
      await next.startRecording(save, (error) => {
        recorder.current = null
        stopSpeech()
        setPhase('idle')
        setNotice(`Recording failed: ${message(error)}`)
      })
      setPhase('recording')
    } catch (error) {
      recorder.current = null
      stopSpeech()
      setPhase('idle')
      setNotice(`Recording could not start: ${message(error)}`)
    }
  }

  const stop = async () => {
    setPhase('saving')
    try {
      await recorder.current?.stopRecording()
    } catch (error) {
      setPhase('idle')
      setNotice(`Recording could not stop: ${message(error)}`)
    }
  }

  // iOS discards an unfinished video when the app goes to the background, so
  // finish the take while the app is still on its way out.
  useEffect(() => {
    if (Platform.OS !== 'ios' || phase !== 'recording') return
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') return
      subscription.remove()
      stop()
    })
    return () => subscription.remove()
  }, [phase])

  const seek = useCallback(
    (next: number) => {
      aligner.seek(next)
      pacer.seek(aligner.position)
      setPosition(aligner.position)
    },
    [aligner, pacer],
  )

  const onConfig = (config: CameraSessionConfig) => {
    ScriptAudio.setHapticsAllowed?.(phase === 'idle')
    const actual = config.selectedFPS
    if (actual == null || Math.round(actual) === fps || !formats.rates.includes(Math.round(actual))) return
    setRate(Math.round(actual))
    setNotice(`This camera films ${uses4k ? '4K' : 'HD'} at ${Math.round(actual)} frames per second.`)
  }

  const idle = phase === 'idle'
  const recording = phase === 'recording'
  const lineHeight = Math.round(fontSize * SCRIPT_LINE)
  // The box starts directly below the front lens, so the eyes stay on the camera.
  // On iPhones the safe area already leaves some space below the lens.
  const lensBottom = Math.max(insets.top, StatusBar.currentHeight ?? 0)
  const boxTop = Platform.OS === 'ios' ? Math.max(8, lensBottom - 5) : lensBottom + 6
  const area: Area = {
    left: insets.left + EDGE,
    right: screen.width - insets.right - EDGE,
    top: boxTop,
    bottom: (controlsTop ?? screen.height) - CONTROLS_GAP,
  }
  const share = (part: number) => Math.round(screen.width * part)
  // Letters of small text are a little wider for their size.
  const textWidth = Math.ceil(((share(BOX_WIDTH) - BOX_PADDING * 2) * fontSize) / MAX_TEXT) + 4
  const sizeRules: SizeRules = {
    // Larger text needs a wider box, or long words would break.
    minWidth: Math.min(share(BOX_WIDTH), Math.max(share(0.4), textWidth + BOX_PADDING * 2)),
    widths: [share(0.5), share(BOX_WIDTH), share(0.85)],
    lineHeight,
    padding: BOX_PADDING,
  }
  // On a small phone, tall controls leave room for fewer lines.
  const lines = Math.max(
    MIN_LINES,
    Math.min(
      setup.boxSize != null ? linesIn(setup.boxSize.height, sizeRules) : Math.max(3, Math.floor((screen.height * 0.3) / lineHeight)),
      linesIn(area.bottom - area.top, sizeRules),
    ),
  )
  const boxSize: Size = {
    width: Math.min(area.right - area.left, Math.max(sizeRules.minWidth, setup.boxSize?.width ?? share(BOX_WIDTH))),
    height: lines * lineHeight + BOX_PADDING * 2,
  }
  const place = setup.box != null ? placeFor(setup.box, boxSize) : null
  const box = clampPlace(place ?? homeOf(area, boxSize), area, boxSize)
  // Below the script if there is room, else above it, else inside its lower edge.
  const lockPlace =
    box.y + boxSize.height + LOCK_SPACE <= (controlsTop ?? screen.height)
      ? { top: boxSize.height + 12 }
      : box.y - LOCK_SPACE >= lensBottom
        ? { bottom: boxSize.height + 12 }
        : { bottom: idle && position > 0 ? 50 : 8 }
  const pick = (next: Tool) => {
    setEditing(false)
    setTool((current) => (current === next ? null : next))
  }

  const quality = `${uses4k ? '4K' : 'HD'} ${fps}`
  const tools: ToolItem[] = [
    { key: 'text', label: 'Text size', icon: icons.textSize, selected: tool === 'text', onPress: () => pick('text') },
  ]
  if (device?.supportsExposureBias) {
    const selected = tool === 'exposure' || look.exposure !== 0
    tools.push({ key: 'exposure', label: 'Exposure', icon: icons.exposure, selected, onPress: () => pick('exposure') })
  }
  if (device?.hasTorch) {
    tools.push({ key: 'light', label: 'Light', icon: icons.light, selected: light, onPress: () => setLight((on) => !on) })
  }
  tools.push({ key: 'voice', label: 'Voice check', icon: icons.voice, selected: tool === 'voice', onPress: () => pick('voice') })
  if (idle) {
    tools.push({ key: 'format', label: `Video quality, ${quality} frames per second`, text: quality, selected: tool === 'format', onPress: () => pick('format') })
  }

  return (
    <View style={styles.screen}>
      <StatusBar hidden />
      {device != null ? (
        <>
          <Camera
            ref={camera}
            style={StyleSheet.absoluteFill}
            device={device}
            outputs={outputs}
            constraints={constraints}
            onSessionConfigSelected={onConfig}
            onConfigured={() => {
              setConfigured(wanted)
              // A new video format makes the camera forget its focus.
              if (look.focus != null) look.release()
            }}
            isActive
            zoom={look.zoom}
            exposure={look.deviceExposure}
            torchMode={device.hasTorch ? (light ? 'on' : 'off') : undefined}
            // Turning the phone during a take would distort the rest of the video.
            orientationSource={idle ? 'device' : 'custom'}
            onSubjectAreaChanged={() => {
              if (look.focus != null && !look.focus.locked) look.release()
            }}
            onError={(error) => {
              // Android cancels a brightness change when a newer one replaces it.
              if (!error.message.includes('OperationCanceledException')) {
                setNotice(`Camera: ${message(error)}`)
              }
            }}
          />
          <FocusLayer
            focus={look.focus}
            sun={look.sun}
            width={screen.width}
            onFocus={look.onFocus}
            onLock={look.onLock}
            onSunStart={look.onSunStart}
            onSun={look.onSun}
            onPinchStart={look.onPinchStart}
            onPinch={look.onPinch}
          />
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.centred]}>
          <Text style={styles.message}>This phone has no {facing} camera.</Text>
        </View>
      )}

      {editing && (
        // A tap on the picture ends the editing, and must not also set the focus.
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setEditing(false)} />
      )}

      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)']}
        style={[styles.bottomShade, { height: insets.bottom + 200 }]}
      />
      {controlsTop != null && (
        <ScriptBox
          style={styles.script}
          size={boxSize}
          sizeRules={sizeRules}
          area={area}
          place={place}
          editing={editing}
          onHold={hold}
          onMove={onMoveBox}
          onResize={onResizeBox}
        >
          <Glass style={[styles.script, styles.scriptPanel]}>
            <ScriptView
              script={setup.script}
              tokens={aligner.tokens}
              position={position}
              fontSize={fontSize}
              lineHeight={lineHeight}
              readingLine={0}
              locked={editing}
              onSeek={seek}
            />
          </Glass>
          {idle && position > 0 && !editing && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to the start of the script"
              hitSlop={8}
              onPress={() => seek(0)}
              style={({ pressed }) => [styles.toTop, pressed && styles.toTopPressed]}
            >
              <Icon name={icons.top} size={16} color="#000000" />
            </Pressable>
          )}
          {look.focus?.locked && !editing && (
            <View style={[styles.lock, lockPlace]} pointerEvents="none">
              <Text maxFontSizeMultiplier={MAX_SCALE} style={styles.lockLabel}>AE/AF LOCK</Text>
            </View>
          )}
        </ScriptBox>
      )}
      <View style={[styles.controls, { paddingBottom: insets.bottom + 12 }]} pointerEvents="box-none" onLayout={(e) => setControlsTop(e.nativeEvent.layout.y)}>
        {notice != null && (
          <Pressable accessibilityRole="button" accessibilityHint="Hides this message" onPress={() => setNotice(null)}>
            <Glass style={styles.notice}>
              <Text maxFontSizeMultiplier={1.6} style={styles.noticeText}>{notice}</Text>
            </Glass>
          </Pressable>
        )}
        {recording && <Timer />}
        {tool == null && look.lenses != null && look.lenses.stops.length > 1 && (facing === 'back' || Platform.OS === 'android') && (
          <LensPicker lenses={look.lenses} zoom={look.zoom} onPick={look.glideTo} />
        )}

        {tool === 'text' && (
          <Dial label="Text size" min={18} max={MAX_TEXT} step={2} major={5} value={fontSize} format={(v) => String(v)} onChange={onFontSize} />
        )}
        {tool === 'exposure' && (
          <Dial
            key={facing}
            label="Exposure"
            min={-EXPOSURE_LIMIT}
            max={EXPOSURE_LIMIT}
            step={0.1}
            major={10}
            value={look.exposure}
            format={(v) => (Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`)}
            onChange={look.setExposure}
          />
        )}
        {tool === 'format' && idle && (
          <View style={styles.panel}>
            {formats.ultraHd && (
              <Segmented options={['HD', '4K']} value={uses4k ? '4K' : 'HD'} onChange={(value) => setUltraHd(value === '4K')} />
            )}
            <Segmented
              options={formats.rates.map((r) => `${r} fps`)}
              value={`${fps} fps`}
              onChange={(value) => setRate(Number.parseInt(value, 10))}
            />
          </View>
        )}
        {tool === 'voice' && (
          <Glass style={styles.voice}>
            <View style={styles.meter}>
              <View style={[styles.meterFill, { width: `${Math.min(100, Math.round(sound.level * 100))}%` }]} />
            </View>
            <Text maxFontSizeMultiplier={MAX_SCALE} style={styles.voiceText} numberOfLines={2}>
              {heard !== '' ? heard : recording ? 'Listening…' : 'Start recording to check that your voice is heard.'}
            </Text>
            <Text maxFontSizeMultiplier={MAX_SCALE} style={styles.voiceDetail}>
              Word {position} of {aligner.tokens.length}, {sound.seconds.toFixed(0)} sec of sound
            </Text>
          </Glass>
        )}

        {phase !== 'saving' && <Toolbar items={tools} />}

        <View style={styles.shutterRow}>
          <View style={styles.side}>
            {idle && <GlassButton label="Edit script" icon={icons.script} size={52} onPress={leave} />}
          </View>
          <RecordButton recording={recording} disabled={device == null || !(recording || (idle && ready))} onPress={recording ? stop : start} />
          <View style={styles.side}>
            {editing && <GlassButton label="Finish changing the script box" icon={icons.done} size={52} selected onPress={() => setEditing(false)} />}
            {idle && !editing && (
              <GlassButton
                label={facing === 'front' ? 'Use the back camera' : 'Use the front camera'}
                icon={icons.flip}
                size={52}
                onPress={() => {
                  look.reset()
                  setLight(false)
                  setFacing((f) => (f === 'front' ? 'back' : 'front'))
                }}
              />
            )}
          </View>
        </View>
      </View>
    </View>
  )
}

const ALL_LENSES = { physicalDevices: ['ultra-wide-angle', 'wide-angle', 'telephoto'] } satisfies Parameters<typeof useCameraDevice>[1]

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  centred: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 },
  message: { color: colors.text, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  script: { borderRadius: 30, borderCurve: 'continuous' },
  scriptPanel: { flex: 1, overflow: 'hidden', padding: BOX_PADDING },
  // White with a dark rim, so it stands out from the script behind it.
  toTop: { position: 'absolute', right: 8, bottom: 8, width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: '#3A3A3C', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  toTopPressed: { backgroundColor: '#C7C7CC' },
  bottomShade: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  lock: { position: 'absolute', alignSelf: 'center', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.active },
  lockLabel: { color: '#000000', fontSize: 14, fontWeight: '600' },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: 14, paddingHorizontal: 16 },
  notice: { borderRadius: 22, paddingHorizontal: 18, paddingVertical: 11, maxWidth: 340 },
  noticeText: { color: colors.text, fontSize: 15, lineHeight: 20, textAlign: 'center', fontWeight: '500' },
  panel: { alignSelf: 'stretch', gap: 8, borderRadius: 30, padding: 6, backgroundColor: 'rgba(20,20,22,0.78)' },
  voice: { alignSelf: 'stretch', borderRadius: 24, padding: 16, gap: 10 },
  meter: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.2)' },
  meterFill: { height: 6, borderRadius: 3, backgroundColor: colors.active },
  voiceText: { color: colors.text, fontSize: 15, lineHeight: 20 },
  voiceDetail: { color: colors.secondary, fontSize: 13, fontVariant: ['tabular-nums'] },
  shutterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: 12 },
  side: { width: 52, height: 52 },
})
