import { File, Paths } from 'expo-file-system'
import type { SavedPlace, Size } from './boxPlace'

/** What the creator left behind, kept on this phone only. */
export type Saved = { script?: string; language?: string; fontSize?: number; box?: SavedPlace | null; boxSize?: Size | null }

const file = () => new File(Paths.document, 'teleprompter.json')

export function load(): Saved {
  try {
    const saved = file()
    return saved.exists ? (JSON.parse(saved.textSync()) as Saved) : {}
  } catch {
    // A damaged file must not stop the app from opening.
    return {}
  }
}

export function save(saved: Saved): void {
  try {
    file().writeSync(JSON.stringify(saved))
  } catch (error) {
    console.warn('The script could not be saved', error)
  }
}
