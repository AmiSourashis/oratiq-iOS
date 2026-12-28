import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  type TextLayoutEvent,
  View,
} from 'react-native'
import type { ScriptToken } from './aligner'
import { colors, SCRIPT_WEIGHT } from './theme'

type Props = {
  script: string
  tokens: ScriptToken[]
  /** Index of the next word to read. */
  position: number
  fontSize: number
  lineHeight: number
  /** Distance from the top of this view to the line being read. */
  readingLine: number
  /** Whether the script ignores the finger, because the box is being moved. */
  locked: boolean
  /** Called when the reader drags the script by hand. */
  onSeek(position: number): void
}

type Line = { start: number; y: number; height: number }

export const ScriptView = memo(function ScriptView({
  script, tokens, position, fontSize, lineHeight, readingLine, locked, onSeek,
}: Props) {
  const scroll = useRef<ScrollViewInstance>(null)
  const [height, setHeight] = useState(0)
  const paragraphY = useRef(new Map<number, number>())
  const paragraphLines = useRef(new Map<number, Line[]>())
  const dragging = useRef(false)

  const paragraphs = useMemo(() => {
    const result: { start: number; text: string }[] = []
    let start = 0
    for (const text of script.split('\n')) {
      result.push({ start, text })
      start += text.length + 1
    }
    return result
  }, [script])

  const token = tokens[position]
  const offset = token?.start ?? script.length
  // At the end, stay on the last words instead of any blank lines after them.
  const scrollOffset = token?.start ?? tokens.at(-1)?.start ?? 0

  const scrollToOffset = useCallback(
    (target: number, animated: boolean) => {
      if (dragging.current) return
      let index = paragraphs.length - 1
      while (index > 0 && paragraphs[index]!.start > target) index--
      const y = paragraphY.current.get(index)
      const lines = paragraphLines.current.get(index)
      if (y == null || lines == null) return
      const inside = target - paragraphs[index]!.start
      const line = lines.findLast((l) => l.start <= inside) ?? lines[0]
      scroll.current?.scrollTo({ y: Math.max(0, y + (line?.y ?? 0) - readingLine), animated })
    },
    [paragraphs, readingLine],
  )

  // A lock can cut a drag short, and the phone may never report its end.
  useEffect(() => {
    if (locked) dragging.current = false
  }, [locked])

  useEffect(() => scrollToOffset(scrollOffset, true), [scrollOffset, scrollToOffset, locked])

  const onTextLayout = (index: number) => (event: TextLayoutEvent) => {
    let start = 0
    const lines = event.nativeEvent.lines.map((line) => {
      const measured = { start, y: line.y, height: line.height }
      start += line.text.length
      return measured
    })
    paragraphLines.current.set(index, lines)
    scrollToOffset(scrollOffset, false)
  }

  const onParagraphLayout = (index: number) => (event: LayoutChangeEvent) => {
    paragraphY.current.set(index, event.nativeEvent.layout.y)
    // Text layout is reported first, while the paragraph tops are still old.
    const { start, text } = paragraphs[index]!
    if (scrollOffset >= start && scrollOffset <= start + text.length) {
      scrollToOffset(scrollOffset, false)
    }
  }

  const finishDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!dragging.current) return
    dragging.current = false
    const y = event.nativeEvent.contentOffset.y
    let target = 0
    paragraphs.forEach((paragraph, index) => {
      const top = paragraphY.current.get(index)
      if (top == null) return
      for (const line of paragraphLines.current.get(index) ?? []) {
        // The line whose middle has not yet passed the reading line.
        if (top + line.y <= y + readingLine + line.height / 2) target = paragraph.start + line.start
      }
    })
    const next = tokens.findIndex((t) => t.start >= target)
    onSeek(next === -1 ? tokens.length : next)
    // Line the text up again, also when the word did not change.
    scrollToOffset(tokens[next]?.start ?? tokens.at(-1)?.start ?? 0, true)
  }

  return (
    <View
      style={styles.fill}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
    >
      <ScrollView
        ref={scroll}
        scrollEnabled={!locked}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: readingLine, paddingBottom: height }}
        onScrollBeginDrag={() => {
          dragging.current = true
        }}
        onScrollEndDrag={(e) => {
          // With momentum, onMomentumScrollEnd reports the resting place.
          if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) finishDrag(e)
        }}
        onMomentumScrollEnd={finishDrag}
      >
        {paragraphs.map((paragraph, index) => {
          const end = paragraph.start + paragraph.text.length
          const readTo = Math.min(Math.max(offset, paragraph.start), end) - paragraph.start
          const wordEnd =
            token != null && token.start >= paragraph.start && token.start < end
              ? token.end - paragraph.start
              : readTo
          return (
            <Text
              key={index}
              // The camera screen has its own text size control.
              allowFontScaling={false}
              onLayout={onParagraphLayout(index)}
              onTextLayout={onTextLayout(index)}
              style={[styles.text, { fontSize, lineHeight }]}
            >
              <Text style={styles.read}>{paragraph.text.slice(0, readTo)}</Text>
              <Text style={styles.current}>{paragraph.text.slice(readTo, wordEnd)}</Text>
              {paragraph.text.slice(wordEnd)}
            </Text>
          )
        })}
      </ScrollView>
    </View>
  )
})

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The weight must not change between states, or lines would re-wrap while reading.
  text: { color: colors.text, fontWeight: SCRIPT_WEIGHT, textAlign: 'center' },
  read: { color: colors.read },
  current: { color: colors.active },
})
