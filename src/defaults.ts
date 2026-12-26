import { useStorage } from '@vueuse/core'
import { timeline, sheetError, type Sheet } from './claps'
import { duration } from './voices'
import clapFile from './claps.json'

import { computed, shallowRef } from 'vue'
import type { Row } from './voices'
import song from './song.json'

declare const __CHEER_EDITOR__: boolean
export const canEdit =
  __CHEER_EDITOR__ &&
  import.meta.env.DEV &&
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
export const defaults = shallowRef<Row[]>(song)
if (import.meta.hot) {
  // Keep playback, open editor and unsaved draft intact on a project write.
  import.meta.hot.accept('./song.json', (m) => {
    if (m) defaults.value = m.default
  })
}

export const clapDefaults = shallowRef<Sheet>(clapFile)
export const clapBase = shallowRef<Sheet>(clapFile)
export const clapDraft = canEdit
  ? useStorage<Sheet>('hb-claps-v1', structuredClone(clapFile))
  : clapDefaults
if (canEdit && sheetError(clapDraft.value, duration))
  clapDraft.value = structuredClone(clapFile)
export const clapTrack = computed(() => timeline(clapDraft.value))
if (import.meta.hot) {
  import.meta.hot.accept('./claps.json', (m) => {
    if (m) clapDefaults.value = m.default
  })
}
