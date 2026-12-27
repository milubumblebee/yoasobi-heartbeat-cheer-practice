import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { lyricsWriter } from './dev/lyrics'
export default defineConfig(({ command, mode, isPreview }) => {
  const editor = command === 'serve' && !isPreview && mode === 'development'
  return {
    define: { __CHEER_EDITOR__: JSON.stringify(editor) },
    base: './',
    server: { host: isPreview ? 'localhost' : '0.0.0.0' },
    plugins: [
      vue(),
      editor && lyricsWriter(),
      VitePWA({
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
