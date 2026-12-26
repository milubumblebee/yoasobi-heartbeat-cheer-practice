<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { Play, LocateFixed, Undo2, Timer, Repeat1 } from 'lucide-vue-next';
import { clock, duration } from './player';
import {
  voices,
  lanesFor,
  validLine,
  type Row,
  type Voice,
  type Line,
  type Lanes,
} from './voices';
import song from './song.json';
const props = defineProps<{
  sheet: Row[];
  initial: number;
  current: number;
  now: number;
  loop: number[];
  offset: number;
}>();
const emit = defineEmits<{
  update: [id: number, lanes: Lanes];
  listen: [start: number, end?: number];
  close: [];
}>();
const names = { lead: '主唱', girl: '女聲', boy: '男聲' };
const bounds = ['start', 'end'] as const;
const editor = ref<HTMLElement>();
const focused = ref(props.initial);
const following = ref(false);
const rawTime = computed(() => Math.round(props.now * 100) / 100);
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
// The draft order stays fixed while timestamps change. Only valid lanes reach the player.
function make(r: Row) {
  const lanes = clone(lanesFor(r));
  return {
    id: r.id,
    original: r.jp,
    start: r.start,
    end: r.end,
    lanes,
    previous: clone(lanes),
    saved: clone(lanes),
  };
}
const blocks = ref(props.sheet.map(make));
type Block = ReturnType<typeof make>;
const invalid = computed(() =>
  blocks.value.filter((b) =>
    voices.some((v) => b.lanes[v] && !validLine(b.lanes[v]!, duration)),
  ),
);
function persist(b: Block, v: Voice) {
  const l = b.lanes[v];
  if (l && !validLine(l, duration)) return;
  b.saved[v] = clone(l);
  emit('update', b.id, clone(b.saved));
}
function toggle(b: Block, v: Voice) {
  const line = b.lanes[v];
  if (line) {
    b.previous[v] = line;
    b.lanes[v] = null;
  } else
    b.lanes[v] = b.previous[v] || {
      text: '',
      rom: '',
      start: b.start,
      end: b.end,
    };
  persist(b, v);
}
function reset(b: Block, v: Voice) {
  const source = song.find((r) => r.id === b.id)!;
  b.lanes[v] = clone(lanesFor(source)[v]);
  persist(b, v);
}
function stamp(b: Block, v: Voice, key: 'start' | 'end') {
  b.lanes[v]![key] = rawTime.value;
  persist(b, v);
}
function go(id: number) {
  focused.value = id;
  const area = editor.value;
  const target = area?.querySelector<HTMLElement>('[data-line="' + id + '"]');
  if (area && target) area.scrollTop = target.offsetTop;
}
function locate() {
  following.value = !following.value;
  go(props.current);
}
function close() {
  if (invalid.value.length) {
    go(invalid.value[0].id);
    return;
  }
  emit('close');
}
function title(b: Block) {
  return (
    b.lanes.lead?.text || b.lanes.girl?.text || b.lanes.boy?.text || b.original
  );
}
function looping(line: Line) {
  return (
    props.loop.length === 2 &&
    props.loop[0] === Math.max(0, line.start - props.offset) &&
    props.loop[1] === Math.min(duration, line.end - props.offset)
  );
}
function first(b: Block) {
  const starts = voices.flatMap((v) => (b.saved[v] ? [b.saved[v]!.start] : []));
  return starts.length ? Math.min(...starts) : b.start;
}
function live(line: Line | null) {
  return line && line.start <= props.now && props.now < line.end;
}
onMounted(() => nextTick(() => go(props.initial)));
watch(
  () => props.current,
  (id) => {
    if (following.value) go(id);
  },
);
</script>
<template>
  <section class="editor lyrics">
    <div class="edit-title">
      <strong>全曲校正</strong><span>{{ rawTime.toFixed(2) }} 秒</span>
      <div class="grow" />
      <button v-if="invalid.length" class="warning" @click="go(invalid[0].id)">
        {{ invalid.length }} 句待修正
      </button>
      <small v-else>自動儲存</small>
      <button @click="close" class="done">完成</button>
    </div>
    <div class="edit-nav">
      <select
        aria-label="跳到歌詞"
        :value="focused"
        @change="
          following = false;
          go(+($event.target as HTMLSelectElement).value);
        "
      >
        <option v-for="(b, i) in blocks" :key="b.id" :value="b.id">
          {{ i + 1 }} · {{ clock(first(b)) }}　{{ title(b) }}
        </option>
      </select>
      <button :aria-pressed="following" @click="locate">
        <LocateFixed />{{ following ? '跟隨中' : '跟隨播放' }}
      </button>
    </div>
    <div
      class="book"
      ref="editor"
      @wheel="following = false"
      @touchmove="following = false"
    >
      <article
        v-for="(b, i) in blocks"
        :key="b.id"
        :data-line="b.id"
        :class="{ here: current === b.id }"
        @focusin="
          focused = b.id;
          following = false;
        "
      >
        <div class="heading">
          <b>{{ String(i + 1).padStart(2, '0') }}</b
          ><span>{{ title(b) }}</span
          ><button @click="emit('listen', first(b))"><Play />重聽</button>
        </div>
        <div
          v-for="v in voices"
          :key="v"
          class="lane"
          role="group"
          :aria-label="i + 1 + ' · ' + names[v]"
          :class="[v, { live: live(b.lanes[v]) }]"
        >
          <div class="lane-head">
            <button
              class="switch"
              :aria-pressed="!!b.lanes[v]"
              @click="toggle(b, v)"
            >
              {{ names[v] }} · {{ b.lanes[v] ? '演唱' : '休息' }}
            </button>
            <template v-if="b.lanes[v]">
              <button
                :disabled="!validLine(b.lanes[v], duration)"
                @click="emit('listen', b.lanes[v].start)"
              >
                <Play />試聽
              </button>
              <button
                :disabled="!validLine(b.lanes[v], duration)"
                :aria-pressed="looping(b.lanes[v])"
                @click="emit('listen', b.lanes[v].start, b.lanes[v].end)"
              >
                <Repeat1 />循環
              </button>
            </template>
            <button title="還原此聲部的預設值" @click="reset(b, v)">
              <Undo2 />還原
            </button>
          </div>
          <template v-if="b.lanes[v]">
            <div class="edit-grid">
              <div v-for="field in ['text', 'rom'] as const" :key="field">
                <label :for="i + v + field">{{
                  field === 'text' ? '歌詞' : '羅馬拼音'
                }}</label>
                <input
                  :id="i + v + field"
                  v-model="b.lanes[v][field]"
                  maxlength="499"
                  @input="!($event as InputEvent).isComposing && persist(b, v)"
                />
              </div>
              <div v-for="key in bounds" :key="key">
                <label :for="i + v + key"
                  >{{ key === 'start' ? '開始' : '結束' }}（秒）</label
                >
                <div class="number">
                  <input
                    :id="i + v + key"
                    type="number"
                    min="0"
                    :max="duration"
                    step=".01"
                    v-model.number="b.lanes[v][key]"
                    @input="persist(b, v)"
                  />
                  <button
                    :title="
                      '用目前時間設定' +
                      names[v] +
                      (key === 'start' ? '開始' : '結束')
                    "
                    @click="stamp(b, v, key)"
                  >
                    <Timer />
                  </button>
                </div>
              </div>
            </div>
            <small class="warning" v-if="!validLine(b.lanes[v], duration)"
              >尚未保存。請填入歌詞，開始須早於結束，範圍為 0 至 337 秒。</small
            >
          </template>
        </div>
      </article>
    </div>
  </section>
</template>
<style scoped>
.editor {
  --tone: var(--ink);
  font-size: 13px;
}
.edit-title,
.edit-nav,
.heading,
.lane-head,
.number {
  display: flex;
  align-items: center;
  gap: 8px;
}
.edit-title {
  padding: 12px 14px 4px;
}
.edit-title strong {
  font-size: 17px;
}
.edit-title span,
.heading b {
  font-variant-numeric: tabular-nums;
  color: var(--accent);
}
.edit-title small,
label {
  color: var(--sub);
}
.done {
  background: var(--wash);
  color: var(--accent);
}
.edit-nav {
  padding: 6px 14px 12px;
  border-bottom: 1px solid var(--line);
}
.edit-nav select {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  border: 1px solid var(--line);
  min-height: 34px;
}
.book {
  position: relative;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  padding: 0 12px 45vh;
}
article {
  padding: 6px 0 12px;
  border-bottom: 1px solid var(--line);
}
.heading {
  font-size: 14px;
  padding: 4px;
}
.heading span {
  flex: 1;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.here .heading {
  color: var(--accent);
}
.lane {
  border: 1px solid var(--line);
  border-radius: 12px;
  margin: 5px 0;
  padding: 5px 9px;
  background: var(--field);
}
.live {
  border-color: var(--tone);
  background: color-mix(in srgb, var(--tone) 8%, transparent);
}
.lane-head {
  gap: 3px;
}
.switch {
  margin-right: auto;
  color: var(--tone);
}
.switch[aria-pressed='true'] {
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 12%, transparent);
}
button {
  font-size: 12px;
  padding: 0 7px;
  gap: 3px;
  min-height: 30px;
}
button:disabled {
  opacity: 0.4;
}
svg.lucide {
  width: 15px;
  height: 15px;
}
.edit-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 9px;
  margin: 5px 0;
}
label {
  display: block;
  font-size: 12px;
}
input {
  width: 100%;
  border: 1px solid var(--line);
  background: var(--bar);
  border-radius: 6px;
  padding: 5px 7px;
  font-size: 14px;
}
.number {
  gap: 2px;
}
.number button {
  color: var(--accent);
  background: var(--wash);
  min-width: 33px;
}
.warning {
  color: var(--pink);
}
@media (max-width: 600px) {
  .book {
    padding-inline: 6px;
  }
  .lane {
    padding: 4px;
  }
  .lane-head button {
    padding: 0 4px;
  }
  .edit-title,
  .edit-nav {
    padding: 4px 7px;
  }
  .edit-title strong {
    font-size: 14px;
  }
  .edit-grid {
    gap: 3px 6px;
  }
  input {
    font-size: 16px;
  }
}
</style>
