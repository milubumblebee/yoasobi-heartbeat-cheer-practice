import { shallowRef } from 'vue'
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
