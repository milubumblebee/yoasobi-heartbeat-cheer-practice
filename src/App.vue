<script setup lang="ts">
import { useUpdate, version } from './useUpdate';
import CopyrightNotice from './CopyrightNotice.vue';
import ClapCue from './ClapCue.vue';
import {
  computed,
  ref,
  watch,
  nextTick,
  onMounted,
  onUnmounted,
  defineAsyncComponent,
  shallowRef,
} from 'vue';
import {
  useStorage,
  useEventListener,
  useMediaQuery,
  onClickOutside,
} from '@vueuse/core';
import {
  Activity,
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Repeat,
  Repeat1,
  Repeat2,
  Volume2,
  VolumeX,
  SlidersHorizontal,
  Music2,
  AudioLines,
  Palette,
  X,
  Download,
  Upload,
  SquarePen,
  FolderOpen,
  ExternalLink,
  MicVocal,
  Users,
  LocateFixed,
  LoaderCircle,
  RefreshCw,
  Github,
  HandHeart,
  Copyright,
  Info,
  Menu,
  MessageCircle,
  CircleQuestionMark,
  HeartPulse,
} from 'lucide-vue-next';
import { clock, duration, links, modes, player } from './player';
import { canEdit, defaults } from './defaults';
const repository =
  'https://github.com/milubumblebee/yoasobi-heartbeat-cheer-practice';
const issuesUrl = repository + '/issues';
const editingEnabled = !!canEdit;
const Editor = canEdit
  ? defineAsyncComponent(() => import('./Editor.vue'))
  : null;
import {
  voices,
  type Line,
  fillMissingReadings,
  phrases,
  spotlight,
  migrate,
  type Row,
  type Lanes,
  summary,
  validLanes,
  validSheet,
  linesOf,
  backingAt,
} from './voices';
import Arena from './Arena.vue';

const {
  time,
  mode,
  volume,
  muted,
  canAdjust,
  speed,
  playing,
  pending,
  screen,
  files,
  error,
  youtube,
  loop,
  repeatSong,
  toggleRepeatSong,
  restart,
  offset,
  offsets,
  seek,
  play,
  toggle,
  pause,
  change,
  attach,
} = player();
const {
  available,
  dismissed,
  busy,
  applying,
  status: updateStatus,
  supported,
  check,
  apply,
} = useUpdate(pause);
const production = import.meta.env.PROD;
const theme = useStorage('hb-theme', 'space'),
  side = useStorage('hb-side', 'all');
const aids = ['羅馬拼音', '中文空耳', '無輔助'] as const;
const aid = useStorage<(typeof aids)[number]>(
  'hb-lyric-aid',
  useStorage('hb-rom', true, undefined, { writeDefaults: false }).value
    ? '羅馬拼音'
    : '無輔助',
);
const nextAid = computed(() => aids[(aids.indexOf(aid.value) + 1) % aids.length]);
function hint(line: Line) {
  if (aid.value === '中文空耳') return line.soramimi ?? '';
  return aid.value === '羅馬拼音' && line.rom !== line.text ? line.rom : '';
}
const themes = { space: '深色宇宙', white: '白晝紅線', anime: '動漫星空' };
const roles: Record<string, string> = {
  lead: 'ikura',
  girl: '女聲',
  boy: '男聲',
  all: '合唱',
  hum: '和聲',
  music: '演奏',
};
const sections = [
  [0, '前奏'],
  [18.32, '第一段'],
  [55.68, '男女接唱'],
  [79.53, '第一次副歌'],
  [125.77, '大合唱'],
  [144.52, '間奏'],
  [163.75, '第二段'],
  [188.32, '第二次副歌'],
  [208.06, '橋段'],
  [235.03, '最後高潮'],
  [290.34, '尾聲'],
] as const;
const section = computed(
  () => [...sections].reverse().find((s) => time.value >= s[0]) ?? sections[0],
);
const base = shallowRef(defaults.value);
const data = canEdit
  ? useStorage<Row[]>('hb-lyrics-v1', structuredClone(base.value))
  : defaults;

if (canEdit && data.value.some((r) => r.id === -1))
  data.value = migrate(data.value);
if (canEdit) fillMissingReadings(data.value, base.value);
const rows = computed(() =>
  data.value.map(summary).sort((a, b) => a.start - b.start),
);
const now = computed(() => time.value + offset());
const idx = computed(() =>
  Math.max(
    0,
    rows.value.findLastIndex((r) => r.start <= now.value),
  ),
);
const tracks = computed(() =>
  voices.map((voice) => ({ voice, items: phrases(rows.value, voice) })),
);
const spots = computed(() =>
  tracks.value.map(({ voice, items }) => ({
    voice,
    ...spotlight(items, now.value),
  })),
);
const browsing = ref(false);
const current = computed(() => rows.value[idx.value]);
const active = computed(() => backingAt(tracks.value, now.value));
function matches(r: Row) {
  return (
    side.value === 'all' ||
    r.part === side.value ||
    ['all', 'hum'].includes(r.part)
  );
}
const part = computed(() => {
  const live = active.value;
  if (!live.length) return '';
  const both = new Set(live.map((p) => p.voice)).size === 2;
  return both
    ? live.every((p) => p.row.part === 'hum')
      ? 'hum'
      : 'all'
    : live[0].voice;
});
const preparing = computed(() => {
  const relevant = tracks.value.filter(
    (t) =>
      t.voice !== 'lead' && (side.value === 'all' || side.value === t.voice),
  );
  if (active.value.some((p) => side.value === 'all' || p.voice === side.value))
    return;
  const upcoming = relevant
    .flatMap((t) =>
      t.items
        .filter((p) => p.start > now.value && p.start - now.value <= 3)
        .map((p) => ({ part: t.voice, enter: p.start })),
    )
    .sort((a, b) => a.enter - b.enter);
  const first = upcoming[0];
  if (!first) return;
  return upcoming.some((s) => s.enter === first.enter && s.part !== first.part)
    ? { part: 'all', enter: first.enter }
    : first;
});
const editing = ref<number | null>(null);
const editorKey = ref(0);
const list = ref<HTMLElement>(),
  dlg = ref<HTMLDialogElement>(),
  panel = ref(''),
  message = ref(''),
  free = ref(false);
let resumeTimer = 0;
function center() {
  const node = list.value?.children[idx.value] as HTMLElement;
  if (node && list.value && !free.value)
    list.value.scrollTo({
      top:
        node.offsetTop - list.value.clientHeight * 0.39 + node.offsetHeight / 2,
      behavior: matchMedia('(prefers-reduced-motion:reduce)').matches
        ? 'instant'
        : 'smooth',
    });
}
function goToPhrase(start: number) {
  loop.value = [];
  seek(start - offset() - 2);
  follow();
}
function toggleLyrics() {
  clearTimeout(resumeTimer);
  free.value = false;
  browsing.value = !browsing.value;
  nextTick(() => {
    if (browsing.value)
      list.value?.children[idx.value]?.scrollIntoView({ block: 'center' });
    else center();
  });
}
function scroll() {
  free.value = true;
  clearTimeout(resumeTimer);
  resumeTimer = window.setTimeout(() => {
    free.value = false;
    center();
  }, 4500);
}
function follow() {
  free.value = false;
  browsing.value = false;
  nextTick(center);
}
watch([idx, aid], () => nextTick(center));
const compactHeader = useMediaQuery(
  '(max-width: 800px), (orientation: landscape) and (max-height: 560px)',
);
const menuOpen = ref(false);
const themeOpen = ref(false);
const themeButton = ref<HTMLButtonElement>();
const themePicker = ref<HTMLElement>();
function closeTheme() {
  themeOpen.value = false;
  themeButton.value?.focus({ preventScroll: true });
}
onClickOutside(themePicker, () => (themeOpen.value = false));
watch(menuOpen, () => (themeOpen.value = false));
const tools = ref<HTMLElement>();
const menuButton = ref<HTMLButtonElement>();
function closeMenu() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
  menuButton.value?.focus({ preventScroll: true });
}
function onThemeBlur(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !themePicker.value?.contains(event.relatedTarget))
    themeOpen.value = false;
}
function onToolsBlur(event: FocusEvent) {
  if (
    event.relatedTarget instanceof Node &&
    !tools.value?.contains(event.relatedTarget)
  )
    menuOpen.value = false;
}
onClickOutside(tools, () => (menuOpen.value = false));
watch(compactHeader, () => {
  menuOpen.value = false;
  themeOpen.value = false;
});
const showHelpLabel = ref(true);
let helpTimer: number;
onMounted(() => {
  center();
  helpTimer = window.setTimeout(() => (showHelpLabel.value = false), 10_000);
});
onUnmounted(() => window.clearTimeout(helpTimer));
useEventListener(window, 'resize', center);
function jump(r: Row, pre = 0) {
  if (!r) return;
  loop.value = [];
  seek(r.start - offset() - pre);
  follow();
}
const partners = [
  {
    name: '超惑星｜YOASOBI應援站',
    url: 'https://yoasobi2027.caibo-design.cc/',
    description: '跟著歌詞練唱、試算演唱會周邊預算，也能逛逛粉絲創作市集。',
  },
  {
    name: 'YOASOBEATS｜節奏應援',
    url: 'https://yoasobeats.vercel.app/',
    description: '夜遊台灣精選 10 首歌曲，帶你跟著音樂打拍子、合唱，熟悉應援手勢。',
  },
  {
    name: 'YOASOBI 應援教室',
    url: 'https://yoasouentw.com/',
    description: '搭配 YouTube 影片和繁體中文教學，分段練習應援口號、日文讀音與拍手節奏。',
  },
];
const headings: Record<string, string> = {
  伙伴: '其他應援伙伴',
  設定: '練習設定',
  音源: '練習音源',
  回報問題: '練習時遇到問題嗎？',
  聲明: '著作權聲明 · 著作権について',
};
const closing = ref(false);
let startedOnBackdrop = false;
function onBackdrop(event: MouseEvent) {
  const dialog = dlg.value;
  if (!dialog || event.target !== dialog || event.button !== 0) return false;
  const { left, right, top, bottom } = dialog.getBoundingClientRect();
  return (
    event.clientX < left || event.clientX >= right ||
    event.clientY < top || event.clientY >= bottom
  );
}
function handleDialogClick(event: MouseEvent) {
  if (startedOnBackdrop && onBackdrop(event)) closeDialog();
  startedOnBackdrop = false;
}
async function closeDialog() {
  const dialog = dlg.value;
  if (!dialog?.open || closing.value) return;
  closing.value = true;
  await nextTick();
  // Keep the native dialog and its backdrop in the top layer until both fade out.
  await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished));
  dialog.close();
  closing.value = false;
}
function show(name: string) {
  message.value = '';
  panel.value = name;
  nextTick(() => {
    dlg.value?.showModal();
    dlg.value?.scrollTo(0, 0);
  });
}
function edit(r: Row) {
  closeDialog();
  editing.value = r.id;
  editorKey.value++;
}
function updateLanes(id: number, lanes: Lanes) {
  const target = data.value.find((r) => r.id === id);
  if (target && validLanes(lanes, duration)) target.lanes = lanes;
}
function listen(start: number, end?: number) {
  const a = Math.max(0, start - offset() - (end === undefined ? 1 : 0));
  const b = Math.min(duration, (end ?? duration) - offset());
  if (end !== undefined && loop.value[0] === a && loop.value[1] === b) {
    loop.value = [];
    return;
  }
  loop.value = end !== undefined && a < b ? [a, b] : [];
  seek(a);
  if (!playing.value && !pending.value) play();
}
function closeEditor() {
  editing.value = null;
  follow();
}
function download() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data.value, null, 2)], {
      type: 'application/json',
    }),
  );
  a.download = 'heart-beat.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}
async function restore(e: Event) {
  const input = e.target as HTMLInputElement;
  try {
    const v = migrate(JSON.parse(await input.files![0].text()));
    if (!validSheet(v, base.value)) throw Error();
    data.value = fillMissingReadings(v, base.value);
    editorKey.value++;
    message.value = '已匯入時間軸';
  } catch {
    message.value = '格式錯誤，請使用本頁匯出的 JSON。';
  }
  input.value = '';
}
function single() {
  const r = current.value,
    a = Math.max(0, r.start - offset()),
    b = Math.min(duration, r.end - offset());
  if (loop.value[0] === a && loop.value[1] === b) {
    loop.value = [];
    return;
  }
  loop.value = [a, b];
  seek(a);
  if (!playing.value) play();
}
function ab() {
  if (!loop.value.length) loop.value = [time.value];
  else if (
    loop.value.length === 1 &&
    Math.abs(time.value - loop.value[0]) > 0.2
  ) {
    loop.value = [loop.value[0], time.value].sort((a, b) => a - b);
    seek(loop.value[0]);
  } else loop.value = [];
}
function inputFile(e: Event) {
  const el = e.target as HTMLInputElement;
  if (el.files?.[0]) {
    attach(el.files[0]);
    closeDialog();
  }
  el.value = '';
}
useEventListener(window, 'keydown', (e) => {
  if (themeOpen.value) {
    if (e.key === 'Escape') closeTheme();
    return;
  }
  if (menuOpen.value) {
    if (e.key === 'Escape') closeMenu();
    return;
  }
  if (
    dlg.value?.open ||
    /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)
  )
    return;
  if (
    e.code === 'Space' &&
    (e.target as HTMLElement).matches('button:focus-visible')
  )
    return;
  if (e.code === 'Space') {
    e.preventDefault();
    toggle();
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    seek(time.value + (e.key === 'ArrowLeft' ? -5 : 5));
});
</script>
<template>
  <div class="app" :class="theme">
    <header>
      <div class="brand">
        <HeartPulse :size="34" stroke-width="2.4" />
        <div>
          <small>YOASOBI</small>
          <strong>HEART BEAT</strong>
          <span class="brand-purpose">應援練習</span>
        </div>
      </div>
      <span class="fan-badge"
        >非官方 <span>/</span> <span lang="ja">非公式</span></span
      >
      <div class="title">
        Taipei Dome Cheer Practice <small>2027.01.09 — 01.10</small>
      </div>
      <div class="grow"></div>
      <div ref="tools" class="header-tools" @focusout="onToolsBlur">
        <button
          v-if="compactHeader"
          ref="menuButton"
          class="menu-toggle"
          aria-controls="header-actions"
          :aria-expanded="menuOpen"
          :aria-label="menuOpen ? '關閉選單' : '開啟選單'"
          @click="menuOpen = !menuOpen"
        >
          <X v-if="menuOpen" /><Menu v-else />
        </button>
        <div
          id="header-actions"
          :inert="compactHeader && !menuOpen"
          class="header-actions"
          @click="closeMenu"
        >
          <button
            class="help-trigger"
            :class="{ expanded: showHelpLabel }"
            aria-label="練習時遇到問題嗎？"
            aria-haspopup="dialog"
            @click="show('回報問題')"
          >
            <span>練習時遇到問題嗎</span>
            <CircleQuestionMark aria-hidden="true" />
          </button>
          <button aria-label="練習設定" @click="show('設定')">
            <SlidersHorizontal /><span v-if="compactHeader">練習設定</span>
          </button>
          <div
            ref="themePicker"
            class="theme-picker"
            @focusout="onThemeBlur"
            @click.stop
          >
            <button
              ref="themeButton"
              aria-label="切換主題"
              aria-controls="theme-options"
              :aria-expanded="themeOpen"
              @click="themeOpen = !themeOpen"
            >
              <Palette aria-hidden="true" />
              <template v-if="compactHeader">
                切換主題<ChevronDown class="theme-arrow" aria-hidden="true" />
              </template>
            </button>
            <div id="theme-options" :inert="!themeOpen" role="group" aria-label="佈景主題">
              <div class="theme-clip">
                <div class="theme-list">
                  <button
                    v-for="(name, k) in themes"
                    :key="k"
                    :aria-pressed="theme === k"
                    @click="theme = k"
                  >
                    <i :class="k" />{{ name }}
                  </button>
                </div>
              </div>
            </div>
          </div>
          <button
            class="partners-trigger"
            aria-label="其他應援伙伴"
            aria-haspopup="dialog"
            @click="show('伙伴')"
          >
            <HandHeart aria-hidden="true" />
            <span v-if="compactHeader">其他應援伙伴</span>
          </button>
          <button
            aria-label="著作權聲明 / 著作権について"
            aria-haspopup="dialog"
            @click="show('聲明')"
          >
            <Copyright aria-hidden="true" />
            <span v-if="compactHeader">著作權聲明 / <span lang="ja">著作権について</span></span>
          </button>
          <a
            class="github-link"
            :href="repository"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="在 GitHub 查看專案（另開分頁）"
          >
            <Github aria-hidden="true" /><template v-if="compactHeader"
              >GitHub 專案<ExternalLink class="external" aria-hidden="true"
            /></template>
          </a>
        </div>
      </div>
    </header>
    <main :class="{ editing: editing !== null }">
      <section class="scene">
        <div class="sources">
          <button
            v-for="(m, i) in modes.slice(0, 3)"
            :key="m"
            :aria-pressed="mode === i"
            @click="change(i)"
          >
            <component :is="[MicVocal, Users, Music2][i]" />{{ m }}
          </button>
          <button
            title="音源與無聲預演"
            @click="show('音源')"
            :aria-pressed="mode === 3"
          >
            <FolderOpen />
          </button>
        </div>
        <div class="show" :class="{ embedded: youtube && screen }">
          <div class="screen">
            <div v-show="youtube && screen" class="movie">
              <div id="yt"></div>
            </div>
            <button
              v-if="youtube && !screen"
              class="poster"
              @click="toggle"
              title="播放官方 MV"
            >
              <img
                alt=""
                src="https://i.ytimg.com/vi/ZSr3P-Rn6x0/hqdefault.jpg"
                @error="($event.target as HTMLElement).hidden = true"
              /><span><Play fill="white" /></span>
            </button>
            <button v-else-if="!youtube" class="fallback" @click="toggle">
              <Activity :class="{ beat: playing }" /><strong>{{
                modes[mode]
              }}</strong
              ><small>{{
                mode === 3
                  ? '僅播放燈光與歌詞'
                  : files[mode] || 'YOASOBI  ·  Piapro'
              }}</small>
            </button>
          </div>
          <div class="stage" :class="{ bright: part === 'all' }">
            <Arena :theme="theme" :part="part" :ready="preparing?.part || ''" />
          </div>
        </div>
        <div class="legend">
          <button
            class="girl"
            :class="{ lit: ['girl', 'all', 'hum'].includes(part) }"
            @click="side = side === 'girl' ? 'all' : 'girl'"
          >
            <i />左區 · 女聲
          </button>
          <div class="status" :class="preparing?.part || part">
            <template v-if="preparing"
              >{{ roles[preparing.part] }}準備 ·
              {{ Math.ceil(preparing.enter - now) }}</template
            >
            <template v-else-if="part">{{ roles[part] }} 進唱</template>
            <template v-else>{{
              current.part === 'music' ? current.jp : 'ikura'
            }}</template>
          </div>
          <button
            class="boy"
            :class="{ lit: ['boy', 'all', 'hum'].includes(part) }"
            @click="side = side === 'boy' ? 'all' : 'boy'"
          >
            <i />右區 · 男聲
          </button>
        </div>
      </section>
      <Editor
        v-if="editingEnabled && Editor && editing !== null"
        :key="editorKey"
        :initial="editing"
        :sheet="rows"
        :source="data"
        :base="base"
        @saved="base = $event"
        :loop="loop"
        :offset="offset()"
        :current="current.id"
        :now="now"
        @close="closeEditor"
        @listen="listen"
        @update="updateLanes"
      />
      <section v-else class="lyrics" :class="{ browsing }">
        <div class="top">
          <AudioLines />分唱歌詞
          <div class="grow" />
          <button class="roma" :aria-pressed="browsing" @click="toggleLyrics()">
            {{ browsing ? '回到分部' : '全詞' }}
          </button>
          <button
            class="lyric-aid"
            :class="{ enabled: aid !== '無輔助' }"
            :title="'切換至' + nextAid"
            :aria-label="aid + '，切換至' + nextAid"
            @click="aid = nextAid"
          >
            <span aria-hidden="true">Aa</span>{{ aid }}
          </button>
          <button
            v-if="editingEnabled"
            title="歌詞校正"
            @click="edit(current)"
          >
            <SquarePen />
          </button>
        </div>
        <div class="tabs">
          <button
            v-for="(name, k) in { all: '全部聲部', girl: '女聲', boy: '男聲' }"
            :key="k"
            :class="k"
            :aria-pressed="side === k"
            @click="side = k"
          >
            {{ name }}
          </button>
        </div>
        <div v-show="!browsing" class="spotlights" aria-label="分部進唱提示">
          <div class="vocal-grid">
            <div
              v-for="spot in spots"
              :key="spot.voice"
              class="spot"
              :class="[
                spot.voice,
                {
                  on: spot.live,
                  muted: side !== 'all' && side !== spot.voice,
                  soon: !spot.live && spot.countdown > 0 && spot.countdown <= 3,
                },
              ]"
            >
              <div class="voice">
                <b>{{ spot.voice === 'lead' ? '主唱' : roles[spot.voice] }}</b>
                <span v-if="spot.live"><AudioLines />進唱</span>
                <span v-else-if="spot.countdown > 0 && spot.countdown <= 3"
                  >{{ spot.countdown }} 秒</span
                >
                <span v-else>{{
                  spot.lines.length ? clock(spot.lines[0].start) : '結束'
                }}</span>
              </div>
              <div class="phrases">
                <button
                  v-for="phrase in spot.lines"
                  :key="phrase.row.id + '/' + phrase.index"
                  @click="goToPhrase(phrase.start)"
                  :aria-label="roles[spot.voice] + ' 定位 ' + phrase.text"
                  :title="'定位 ' + phrase.text"
                >
                  <strong lang="ja">{{ phrase.text }}</strong>
                  <small v-if="hint(phrase)">{{ hint(phrase) }}</small>
                </button>
                <span v-if="!spot.lines.length">—</span>
              </div>
            </div>
          </div>
          <ClapCue :time="now" />
        </div>
        <div ref="list" class="lines" @wheel="scroll" @touchmove="scroll">
          <div
            v-for="(r, i) in rows"
            :key="r.id"
            class="line"
            :aria-current="i === idx ? 'true' : undefined"
            :class="[
              r.part,
              {
                current: i === idx,
                dim: !matches(r),
                sing: browsing && active.some((p) => p.row.id === r.id),
              },
            ]"
          >
            <button class="text" @click="jump(r, 2)">
              <template v-if="r.lanes && r.part !== 'music'">
                <small>{{ clock(r.start) }}</small>
                <template v-for="v in voices" :key="v">
                  <template v-for="(line, n) in linesOf(r.lanes[v])" :key="n">
                    <em :class="v"
                      >{{ roles[v] }} · {{ clock(line.start) }}　{{
                        line.text
                      }}</em
                    >
                    <span v-if="hint(line)">{{ hint(line) }}</span>
                  </template>
                </template>
              </template>
              <template v-else>
                <small
                  ><b
                    >{{ r.cue && r.cue !== r.jp ? 'ikura ＋ ' : ''
                    }}{{ roles[r.part] }}</b
                  >
                  {{ clock(r.start) }}</small
                >
                <strong lang="ja">{{ r.jp }}</strong>
                <span v-if="aid === '羅馬拼音' && r.jp !== r.rom">{{ r.rom }}</span>
                <em v-if="r.cue && r.jp !== r.cue"
                  >{{ r.enter > r.start ? '接尾' : roles[r.part] }} ·
                  {{ r.cue }}</em
                ></template
              ></button
            ><button
              v-if="editingEnabled"
              class="pencil"
              :title="'校正 ' + r.jp"
              @click="edit(r)"
            >
              <SquarePen />
            </button>
          </div>
        </div>
        <button v-if="free && !browsing" class="follow" @click="follow">
          <LocateFixed />回到目前歌詞
        </button>
      </section>
    </main>
    <footer>
      <div v-if="available && !dismissed" class="update-notice">
        <span role="status">{{ updateStatus }}</span>
        <button :disabled="applying" @click="dismissed = true">稍後再說</button>
        <button class="primary" :disabled="applying" @click="apply">
          立即更新
        </button>
      </div>
      <div v-else-if="error" class="notice">
        <button @click="show('音源')">{{ error }}</button><button
          title="關閉訊息"
          @click="error = ''"
        >
          <X />
        </button>
      </div>
      <div class="progress">
        <time>{{ clock(time) }}</time>
        <div class="track">
          <input
            type="range"
            aria-label="播放時間"
            min="0"
            :max="duration"
            step=".01"
            :value="time"
            @input="seek(+($event.target as HTMLInputElement).value)"
            :style="{ '--value': (time / duration) * 100 + '%' }"
          />
          <i
            v-for="s in sections.slice(1)"
            :key="s[0]"
            :style="{ left: (s[0] / duration) * 100 + '%' }"
          />
          <b
            v-for="(t, i) in loop"
            :key="i"
            :style="{ left: (t / duration) * 100 + '%' }"
            >{{ i ? 'B' : 'A' }}</b
          >
        </div>
        <time>05:37</time>
      </div>
      <div class="controls">
        <div class="left">
          <label class="chapter"
            ><Music2 /><select
              :value="section[0]"
              aria-label="跳至段落"
              @change="
                seek(+($event.target as HTMLSelectElement).value);
                follow();
              "
            >
              <option v-for="s in sections" :key="s[0]" :value="s[0]">
                {{ s[1] }}
              </option></select
            ><ChevronDown
          /></label>
          <button
            title="單句循環"
            :aria-pressed="
              loop.length === 2 && loop[0] === current.start - offset()
            "
            @click="single"
          >
            <Repeat1 />
          </button>
          <button
            class="ab"
            title="設定 A 點、B 點或取消循環"
            :aria-pressed="!!loop.length"
            @click="ab"
          >
            <Repeat />{{ loop.length === 1 ? 'A…' : 'A–B' }}
          </button>
        </div>
        <div class="transport">
          <button
            class="restart"
            title="從頭播放"
            aria-label="從頭播放"
            @click="
              restart();
              follow();
            "
          >
            <RotateCcw /><Play fill="currentColor" />
          </button>
          <button title="上一句" @click="jump(rows[Math.max(0, idx - 1)])">
            <SkipBack fill="currentColor" />
          </button>
          <button
            aria-label="倒退五秒"
            title="倒退五秒"
            class="five"
            @click="seek(time - 5)"
          >
            <RotateCcw />5
          </button>
          <button
            class="play"
            :title="playing || pending ? '暫停' : '播放'"
            @click="toggle"
          >
            <LoaderCircle v-if="pending" class="spin" /><Pause
              v-else-if="playing"
              fill="currentColor"
            /><Play v-else fill="currentColor" />
          </button>
          <button
            aria-label="前進五秒"
            title="前進五秒"
            class="five"
            @click="seek(time + 5)"
          >
            <RotateCw />5
          </button>
          <button
            title="下一句"
            @click="jump(rows[Math.min(rows.length - 1, idx + 1)])"
          >
            <SkipForward fill="currentColor" />
          </button>
          <button
            title="單曲循環"
            aria-label="單曲循環"
            :aria-pressed="repeatSong"
            @click="toggleRepeatSong"
          >
            <Repeat2 />
          </button>
        </div>
        <div class="right">
          <select v-model.number="speed" aria-label="播放速度">
            <option
              v-for="n in youtube ? [0.75, 1, 1.25] : [0.75, 0.9, 1, 1.25]"
              :key="n"
              :value="n"
            >
              {{ n }}×
            </option>
          </select>
          <template v-if="mode !== 3">
            <button
              :title="muted ? '解除靜音' : '靜音'"
              :aria-label="muted ? '解除靜音' : '靜音'"
              @click="muted = !muted"
            >
              <VolumeX v-if="muted" /><Volume2 v-else />
            </button>
            <input
              v-if="canAdjust"
              type="range"
              v-model.number="volume"
              min="0"
              max="100"
              aria-label="音量"
            />
            <small v-else class="device-volume">請用裝置<br />音量鍵</small>
          </template>
        </div>
      </div>
    </footer>
    <dialog
      ref="dlg"
      :class="{ 'rights-dialog': panel === '聲明', closing }"
      @pointerdown.capture="startedOnBackdrop = onBackdrop($event)"
      @pointercancel="startedOnBackdrop = false"
      @click="handleDialogClick"
      @cancel.prevent="closeDialog"
      aria-labelledby="heading"
      :aria-describedby="panel === '回報問題' ? 'issue-note' : undefined"
    >
      <div class="top">
        <HandHeart v-if="panel === '伙伴'" aria-hidden="true" />
        <MessageCircle v-if="panel === '回報問題'" aria-hidden="true" />
        <strong id="heading">{{ headings[panel] }}</strong>
        <div class="grow" />
        <button title="關閉" @click="closeDialog()"><X /></button>
      </div>
      <div class="body">
        <template v-if="panel === '伙伴'">
          <a
            v-for="site in partners"
            :key="site.url"
            class="partner-site"
            :href="site.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            <strong>{{ site.name }} <ExternalLink aria-label="另開分頁" /></strong>
            <span>{{ site.description }}</span>
          </a>
        </template>
        <CopyrightNotice v-if="panel === '聲明'" />
        <template v-if="panel === '回報問題'">
          <p id="issue-note">
            如果有任何問題，歡迎到 GitHub Issues
            回報。若發現歌詞或拍手時間不準，請附上音源版本和歌曲時間，方便我們核對。
          </p>
          <div class="issue-actions">
            <a :href="issuesUrl" target="_blank" rel="noopener noreferrer">
              <Github aria-hidden="true" />前往 GitHub Issues<ExternalLink
                aria-hidden="true"
              />
            </a>
            <button class="primary" autofocus @click="closeDialog()">
              開始練習
            </button>
          </div>
        </template>
        <template v-if="panel === '音源'">
          <div class="tabs">
            <button
              v-for="(m, i) in modes"
              :key="m"
              :aria-pressed="mode === i"
              @click="change(i)"
            >
              {{ m }}
            </button>
          </div>
          <template v-if="mode !== 3">
            <a :href="links[mode]" target="_blank" rel="noopener"
              >開啟官方 {{ mode ? 'Piapro 音源' : 'YouTube MV' }} <ExternalLink
            /></a>
            <p>
              {{
                mode
                  ? '預設串流播放 YOASOBI 在 Piapro 的公開試聽版。合唱版保留 ikura 和聲。可選用本機檔案取代串流。'
                  : '預設播放 YouTube。也可以指定自己的原唱音檔。'
              }}
              本機檔案僅存於這台裝置的瀏覽器。
            </p>
            <label
              >選擇音檔<input type="file" accept="audio/*" @change="inputFile"
            /></label>
            <button v-if="files[mode]" @click="attach()">
              移除 {{ files[mode] }}
            </button>
          </template>
          <p v-else>不播放音訊，只練習歌詞和燈光。</p>
          <button class="primary" @click="closeDialog()">完成</button>
        </template>
        <template v-if="panel === '設定'">
          <label v-if="editingEnabled"
            >{{ modes[mode] }} · 歌詞提前秒數（負數為延後）<input
              type="number"
              min="-30"
              max="30"
              step=".05"
              :value="offset()"
              @change="
                offsets[mode] = Math.max(
                  -30,
                  Math.min(30, +($event.target as HTMLInputElement).value),
                )
              "
          /></label>
          <button class="choice" @click="show('音源')">
            <FolderOpen />切換或管理音源
          </button>
          <template v-if="editingEnabled"
            ><button class="choice" @click="edit(current)">
              <SquarePen />全曲歌詞校正
            </button>
            <button class="choice" @click="download">
              <Download />匯出時間軸 JSON
            </button>
            <label
              ><Upload /> 匯入並取代時間軸<input
                type="file"
                accept=".json"
                @change="restore" /></label
          ></template>
          <p>
            播放鍵組最左側可從頭播放，最右側可切換單曲循環。點歌詞從前兩秒開始練習，按
            A–B 依序標記起點、終點及取消。空白鍵播放，方向鍵快轉或倒退五秒。
          </p>
          <button class="choice" @click="show('聲明')">
            <Info />著作權聲明 / 著作権について
          </button>
        </template>
        <a
          v-if="panel === '設定'"
          :href="issuesUrl"
          target="_blank"
          rel="noopener noreferrer"
          >到 GitHub Issues 回報問題 <ExternalLink aria-hidden="true"
        /></a>
        <div v-if="panel === '設定'" class="version-info">
          <div>
            <span
              >{{ production ? '版本' : '開發版' }}
              <code>{{ version }}</code></span
            >
            <button
              v-if="supported"
              class="primary"
              :disabled="applying || busy"
              @click="available ? apply() : check(true)"
            >
              <RefreshCw :class="{ spin: busy || applying }" />{{
                available ? '立即更新' : '檢查更新'
              }}
            </button>
          </div>
          <p v-if="production" role="status">
            {{ supported ? updateStatus : '此瀏覽器不支援自動檢查更新' }}
          </p>
        </div>
        <p v-if="message" role="status">{{ message }}</p>
      </div>
    </dialog>
  </div>
</template>
