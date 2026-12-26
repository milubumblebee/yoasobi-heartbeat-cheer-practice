<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
const p = defineProps<{
  theme: string
  part: string
  ready: string
  playing: boolean
  time: number
}>()
const canvas = ref<HTMLCanvasElement>()
let context: CanvasRenderingContext2D
const plates: HTMLCanvasElement[] = []
// Pre-render both halves independently so the animation only blends cached textures.
function build() {
  const light = p.theme === 'white'
  plates.length = 0
  for (let side = 0; side < 2; side++)
    for (let on = 0; on < 2; on++) {
      const surface = document.createElement('canvas')
      surface.width = 1440
      surface.height = 760
      plates.push(surface)
      const c = surface.getContext('2d')!
      c.scale(2, 2)
      c.translate(360, 0)
      if (!side) c.scale(-1, 1)
      const tint = side
        ? light
          ? '#0075be'
          : '#44caff'
        : light
          ? '#df185d'
          : '#ff5298'
      let seed = 123 + side
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      function block(
        cols: number,
        rows: number,
        xy: (i: number, j: number) => number[],
        radius = 1.22,
      ) {
        c.beginPath()
        for (let j = 0; j <= 12; j++)
          c.lineTo(...(xy(j / 12, 0) as [number, number]))
        for (let j = 12; j >= 0; j--)
          c.lineTo(...(xy(j / 12, 1) as [number, number]))
        c.closePath()
        c.fillStyle = tint + (on ? '64' : '1c')
        c.strokeStyle = tint + (on ? 'ef' : '80')
        c.lineWidth = 0.9
        c.fill()
        c.stroke()
        for (let i = 0; i < cols; i++)
          for (let j = 0; j < rows; j++) {
            const [x, y] = xy((i + 0.5) / cols, (j + 0.5) / rows)
            c.globalAlpha = (on ? 0.84 : 0.36) + rand() * 0.46
            c.fillStyle = rand() < (on ? 0.45 : 0.12) && !light ? '#fff' : tint
            c.beginPath()
            c.arc(x!, y!, radius * (0.65 + rand() * 0.53), 0, Math.PI * 2)
            c.fill()
          }
        c.globalAlpha = 1
      }
      // Floor sections, including the two halves of the central block.
      for (const [x, y, w, h] of [
        [30, 42, 37, 47],
        [72, 42, 37, 47],
        [114, 42, 23, 47],
        [30, 94, 37, 42],
        [72, 94, 37, 42],
        [114, 94, 23, 42],
        [2, 143, 28, 24],
        [35, 143, 42, 30],
        [82, 143, 42, 30],
        [19, 178, 38, 18],
        [62, 178, 35, 18],
      ]) {
        block(Math.floor(w / 4), Math.floor(h / 4), (i, j) => [
          (x + w * i) * (1 + 0.00095 * (y + h * j)),
          y + h * j,
        ])
      }
      for (const [r, d, count, rows] of [
        [204, 42, 11, 8],
        [253, 37, 13, 7],
        [297, 26, 15, 5],
        [329, 17, 16, 3],
      ]) {
        for (let i = 0; i < count; i++) {
          if ((r === 297 && i >= 13) || (r === 329 && i >= 12)) continue
          const span = 1.646 / count
          block(Math.floor((span * r) / 5), rows, (u, v) => {
            const angle = (i + 0.048 + u * 0.904) * span
            const rad = r + d * v
            return [
              rad * Math.sin(angle),
              80 + (rad * 0.815 - 28) * Math.cos(angle),
            ]
          })
        }
      }
    }
  context = canvas.value!.getContext('2d')!
  render()
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function render() {
  if (!context) return
  context.clearRect(0, 0, 1440, 760)
  for (let i = 0; i < 2; i++) {
    const matches = (s: string) =>
      s === 'all' || s === 'hum' || s === (i ? 'boy' : 'girl')
    const pulse =
      p.playing && !reduced.matches ? Math.sin(p.time * 10.2 + i * 0.25) : 0
    context.globalAlpha = 1
    context.drawImage(plates[i * 2]!, 0, 0)
    context.globalAlpha = matches(p.part)
      ? p.part === 'hum'
        ? 0.52 + 0.25 * pulse
        : 0.91 + 0.09 * pulse
      : matches(p.ready)
        ? 0.31
        : 0
    context.drawImage(plates[i * 2 + 1]!, 0, 0)
    if (p.part === 'all' && p.playing && p.time >= 290 && !reduced.matches) {
      const y = ((p.time * 440) % 940) - 120
      context.save()
      context.globalCompositeOperation = 'lighter'
      context.globalAlpha = 0.55
      context.beginPath()
      context.rect(0, y, 1440, 85)
      context.clip()
      context.drawImage(plates[i * 2 + 1]!, 0, 0)
      context.restore()
    }
  }
}
onMounted(build)
watch(() => p.theme, build)
watch(() => [p.part, p.ready, p.time, p.playing], render)
onUnmounted(() => (plates.length = 0))
</script>
<template>
  <div class="bowl" aria-hidden="true">
    <canvas ref="canvas" width="1440" height="760"></canvas>
    <svg viewBox="0 0 720 380">
      <defs>
        <linearGradient id="deck" x2="0" y2="1">
          <stop stop-color="#584579" />
          <stop offset="1" stop-color="#18122e" />
        </linearGradient>
      </defs>
      <path
        d="M275 4H445V20L415 31H366V94H380V127H340V94H354V31H305L275 20Z"
        fill="url(#deck)"
        stroke="#dfcaff"
        stroke-width="1.6"
        style="filter: drop-shadow(0 0 5px #bc74fe)"
      />
      <text
        x="360"
        y="21"
        fill="white"
        font-size="13"
        letter-spacing="4"
        font-weight="800"
        text-anchor="middle"
      >
        STAGE
      </text>
      <path
        d="M350 110H355L358 105L362 115L365 110H370"
        stroke="#ffe0f9"
        fill="none"
        stroke-width="1.8"
      />
    </svg>
  </div>
</template>
