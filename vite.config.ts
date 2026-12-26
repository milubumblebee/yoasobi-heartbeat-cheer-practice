import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  base: './',
  plugins: [
    vue(),
    VitePWA({
      manifest: {
        name: 'YOASOBI Heart Beat - Taipei Doom Cheer Practice',
        short_name: 'Heart Beat',
        theme_color: '#0b0b18',
        background_color: '#0b0b18',
        icons: [{ src: 'heart.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
    }),
  ],
})
