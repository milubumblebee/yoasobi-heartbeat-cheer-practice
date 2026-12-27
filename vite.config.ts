import { execFileSync } from 'node:child_process'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { lyricsWriter } from './dev/lyrics'
function buildVersion() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).slice(0, 7)
  } catch {
    return 'local'
  }
}
export default defineConfig(({ command, mode, isPreview }) => {
  const editor = command === 'serve' && !isPreview && mode === 'development'
  return {
    define: {
      __CHEER_EDITOR__: JSON.stringify(editor),
      __APP_VERSION__: JSON.stringify(buildVersion()),
    },
    base: './',
    server: { host: isPreview ? 'localhost' : '0.0.0.0' },
    plugins: [
      vue(),
      editor && lyricsWriter(),
      VitePWA({
        // useUpdate registers the worker and activates it on user confirmation.
        injectRegister: false,
        registerType: 'prompt',
        manifest: {
          name: 'YOASOBI Heart Beat - Taipei Dome Cheer Practice',
          short_name: 'Heart Beat',
          theme_color: '#0b0b18',
          background_color: '#0b0b18',
          icons: [{ src: 'heart.svg', sizes: 'any', type: 'image/svg+xml' }],
        },
      }),
    ],
  }
})
