<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import {
  Play,
  LocateFixed,
  Undo2,
  Timer,
  Repeat1,
  Plus,
  Scissors,
  Trash2,
} from 'lucide-vue-next';
import { clock, duration } from './player';
import {
  voices,
  lanesFor,
  linesOf,
  splitLine,
  validLine,
  type Row,
  type Voice,
  type Line,
  type Lanes,
} from './voices';
import ClapEditor from './ClapEditor.vue';
const clapTab = ref(false);
const clapBusy = ref(false);
const clapEditor = ref<InstanceType<typeof ClapEditor>>();
import { defaults } from './defaults';
const props = defineProps<{
  sheet: Row[];
  source: Row[];
  base: Row[];
  initial: number;
  current: number;
  now: number;
  loop: number[];
  offset: number;
}>();
const emit = defineEmits<{
  saved: [rows: Row[]];
  update: [id: number, lanes: Lanes];
  listen: [start: number, end?: number];
  close: [];
}>();
const saving = ref(false);
const result = ref('');
const failed = ref(false);
watch(
  () => props.source,
  () => {
    result.value = '';
  },
  { deep: true },
);
async function saveProject() {
  if (saving.value || invalid.value.length || split.value) return;
  if (
    !window.confirm(
      '將三個聲部的歌詞、拼音、空耳與時間寫入 src/song.json？這會取代專案預設歌詞，不包含個人播放設定。',
    )
  )
    return;
  const snapshot = clone(props.source);
  saving.value = true;
  failed.value = false;
  result.value = '儲存中…';
  try {
    const response = await fetch('/__cheer/lyrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Cheer-Editor': '1' },
      body: JSON.stringify({ base: props.base, rows: snapshot }),
    });
    const msg = await response.text();
    if (
      !response.ok ||
      !response.headers.get('content-type')?.startsWith('text/plain')
    ) {
      failed.value = true;
      result.value = response.headers
        .get('content-type')
        ?.startsWith('text/plain')
        ? msg
        : '請確認本機開發伺服器正在執行';
      return;
    }
    defaults.value = snapshot;
    emit('saved', snapshot);
    result.value = msg;
  } catch {
    failed.value = true;
    result.value = '儲存失敗，請確認本機開發伺服器連線';
  } finally {
    saving.value = false;
  }
}
const names = { lead: '主唱', girl: '女聲', boy: '男聲' };
const lyricFields = { text: '歌詞', rom: '羅馬拼音', soramimi: '中文空耳' };
const bounds = ['start', 'end'] as const;
const editor = ref<HTMLElement>();
const focused = ref(props.initial);
const following = ref(false);
const rawTime = computed(() => Math.round(props.now * 100) / 100);
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
// The draft order stays fixed while timestamps change. Only valid lanes reach the player.
let serial = 0;
function item(line: Line, saved: Line | null = line) {
  const draft: Line = { ...line, soramimi: line.soramimi ?? '' };
  return { uid: ++serial, line: draft, saved: clone(saved) };
}
type Item = ReturnType<typeof item>;
function make(r: Row) {
  const lanes = lanesFor(r);
  function lane(v: Voice) {
    return {
      items: linesOf(lanes[v]).map((l) => item(l)),
      previous: [] as Item[],
      history: [] as Item[][],
    };
  }
  return {
    id: r.id,
    original: r.jp,
    start: r.start,
    end: r.end,
    lanes: { lead: lane('lead'), girl: lane('girl'), boy: lane('boy') },
  };
}
const blocks = ref(props.sheet.map(make));
type Block = ReturnType<typeof make>;
type Lane = Block['lanes'][Voice];
const invalid = computed(() =>
  blocks.value.filter((b) =>
    voices.some((v) =>
      b.lanes[v].items.some((it) => !validLine(it.line, duration)),
    ),
  ),
);
function saved(lane: Lane) {
  return lane.items.flatMap((it) => (it.saved ? [clone(it.saved)] : []));
}
function publish(b: Block) {
  const l = b.lanes;
  emit('update', b.id, {
    lead: saved(l.lead),
    girl: saved(l.girl),
    boy: saved(l.boy),
  });
}
function persist(b: Block, it: Item) {
  if (!validLine(it.line, duration)) return;
  it.saved = clone(it.line);
  publish(b);
}
const split = ref<{
  uid: number;
  cut: number;
  at: number;
  romCut?: number;
  soramimiCut?: number;
}>();
function checkpoint(l: Lane) {
  split.value = undefined;
  l.history.push(clone(l.items));
  if (l.history.length > 30) l.history.shift();
}
function undo(b: Block, v: Voice) {
  const l = b.lanes[v];
  split.value = undefined;
  const before = l.history.pop();
  if (before) {
    // Preserve later edits to lines unaffected by the structural change.
    const current = new Map(l.items.map((it) => [it.uid, it]));
    l.items = before.map((it) => current.get(it.uid) ?? it);
    publish(b);
  }
}
function focusLine(uid: number) {
  nextTick(() => document.getElementById('text' + uid)?.focus());
}
function add(b: Block, v: Voice) {
  const l = b.lanes[v];
  checkpoint(l);
  const last = l.items.at(-1)?.line;
  let start = last && validLine(last, duration) ? last.end : b.start;
  if (start >= duration) start = Math.max(0, duration - 1);
  const next = item(
    {
      text: '',
      rom: '',
      start,
      end:
        start < b.end
          ? b.end
          : Math.min(duration, Math.round((start + 1) * 100) / 100),
    },
    null,
  );
  l.items.push(next);
  focusLine(next.uid);
}
function toggle(b: Block, v: Voice) {
  const l = b.lanes[v];
  if (!l.items.length && !l.previous.length) return add(b, v);
  checkpoint(l);
  if (l.items.length) {
    l.previous = l.items;
    l.items = [];
  } else {
    l.items = l.previous;
    l.previous = [];
  }
  publish(b);
}
function remove(b: Block, v: Voice, n: number) {
  const lane = b.lanes[v];
  checkpoint(lane);
  lane.items.splice(n, 1);
  publish(b);
}
function reset(b: Block, v: Voice) {
  const lane = b.lanes[v];
  checkpoint(lane);
  lane.items = linesOf(
    lanesFor(defaults.value.find((r) => r.id === b.id)!)[v],
  ).map((l) => item(l));
  lane.previous = [];
  publish(b);
}
function stamp(b: Block, it: Item, key: 'start' | 'end') {
  it.line[key] = rawTime.value;
  persist(b, it);
}
function beginSplit(it: Item) {
  const line = it.line;
  const caret = (id: string) =>
    (document.getElementById(id + it.uid) as HTMLInputElement)
      ?.selectionStart ?? 0;
  const c = caret('text'),
    r = caret('rom'),
    h = caret('soramimi');
  const mid = Math.round((line.start + line.end) * 50) / 100;
  const at =
    rawTime.value > line.start && rawTime.value < line.end
      ? rawTime.value
      : mid;
  const chars = Array.from(line.text);
  split.value = {
    uid: it.uid,
    at,
    cut:
      c > 0 && c < line.text.length
        ? c
        : chars.slice(0, Math.ceil(chars.length / 2)).join('').length,
    soramimiCut: h > 0 && h < (line.soramimi?.length ?? 0) ? h : undefined,
    romCut: r > 0 && r < line.rom.length ? r : undefined,
  };
}
function preview(it: Item) {
  const s = split.value;
  if (!s || s.uid !== it.uid || !validLine(it.line, duration)) return;
  try {
    return splitLine(it.line, s.at, s.cut, s.romCut, s.soramimiCut);
  } catch {
    return;
  }
}
function confirmSplit(b: Block, v: Voice, n: number) {
  const lane = b.lanes[v];
  const pieces = preview(lane.items[n]);
  if (!pieces) return;
  checkpoint(lane);
  const [left, right] = pieces.map((p) => item(p));
  lane.items.splice(n, 1, left, right);
  publish(b);
  focusLine(right.uid);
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
    clapTab.value = false;
    nextTick(() => go(invalid.value[0].id));
    return;
  }
  if (clapEditor.value?.mayClose() === false) {
    clapTab.value = true;
    return;
  }
  emit('close');
}
function title(b: Block) {
  for (const v of voices) {
    const first = b.lanes[v].items[0];
    if (first?.line.text) return first.line.text;
  }
  return defaults.value.find((r) => r.id === b.id)?.part === 'music'
    ? b.original
    : '休息';
}
function looping(line: Line) {
  return (
    props.loop.length === 2 &&
    props.loop[0] === Math.max(0, line.start - props.offset) &&
    props.loop[1] === Math.min(duration, line.end - props.offset)
  );
}
function first(b: Block) {
  const starts = voices.flatMap((v) =>
    b.lanes[v].items.flatMap((it) => (it.saved ? [it.saved.start] : [])),
  );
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
      <button
        :disabled="clapBusy"
        :aria-pressed="!clapTab"
        @click="clapTab = false"
      >
        歌詞校正
      </button>
      <button
        :disabled="saving"
        :aria-pressed="clapTab"
        @click="clapTab = true"
      >
        拍手校正</button
      ><span>{{ rawTime.toFixed(2) }} 秒</span>
      <div class="grow" />
      <button
        v-if="invalid.length && !clapTab"
        class="warning"
        @click="go(invalid[0].id)"
      >
        {{ invalid.length }} 句待修正
      </button>
      <small v-else-if="!clapTab">草稿自動儲存</small>
      <button :disabled="saving || clapBusy" @click="close" class="done">
        完成
      </button>
    </div>
    <ClapEditor
      ref="clapEditor"
      v-show="clapTab"
      :visible="clapTab"
      :now="now"
      :loop="loop"
      :offset="offset"
      @busy="clapBusy = $event"
      @listen="(start, end) => emit('listen', start, end)"
    />
    <div v-show="!clapTab" class="project-save">
      <button
        class="done"
        :disabled="saving || !!invalid.length || !!split"
        @click="saveProject"
      >
        儲存為專案預設歌詞
      </button>
      <small role="status" :class="{ warning: failed }">{{
        invalid.length
          ? '請先修正無效行'
          : split
            ? '請先確認或取消拆分'
            : result || '寫入 src/song.json'
      }}</small>
    </div>
    <div v-show="!clapTab" class="edit-nav">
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
      v-show="!clapTab"
      :inert="saving"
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
          <b>{{ String(i + 1).padStart(2, '0') }}</b><span>{{ title(b) }}</span
          ><button @click="emit('listen', first(b))"><Play />重聽</button>
        </div>
        <div
          v-for="v in voices"
          :key="v"
          class="lane"
          role="group"
          :aria-label="i + 1 + ' · ' + names[v]"
          :class="v"
        >
          <div class="lane-head">
            <button
              class="switch"
              :aria-pressed="!!b.lanes[v].items.length"
              @click="toggle(b, v)"
            >
              {{ names[v] }} ·
              {{
                b.lanes[v].items.length
                  ? b.lanes[v].items.length + ' 行'
                  : '休息'
              }}
            </button>
            <button @click="add(b, v)"><Plus />新增</button>
            <button
              :disabled="!b.lanes[v].history.length"
              title="復原上一個行數變更"
              @click="undo(b, v)"
            >
              <Undo2 />復原
            </button>
            <button title="還原此聲部的預設值" @click="reset(b, v)">
              還原
            </button>
          </div>
          <div
            v-for="(it, n) in b.lanes[v].items"
            :key="it.uid"
            class="entry"
            role="group"
            :aria-label="names[v] + '第' + (n + 1) + '行'"
            :class="{ live: live(it.line) }"
          >
            <div class="actions">
              <b>{{ n + 1 }}</b>
              <button
                :disabled="!validLine(it.line, duration)"
                @click="emit('listen', it.line.start)"
              >
                <Play />試聽
              </button>
              <button
                :disabled="!validLine(it.line, duration)"
                :aria-pressed="looping(it.line)"
                @click="emit('listen', it.line.start, it.line.end)"
              >
                <Repeat1 />循環
              </button>
              <button
                :disabled="
                  !validLine(it.line, duration) ||
                  Array.from(it.line.text.trim()).length < 2
                "
                title="在歌詞游標處拆分"
                @click="beginSplit(it)"
              >
                <Scissors />拆分
              </button>
              <button class="remove" @click="remove(b, v, n)">
                <Trash2 />刪除
              </button>
            </div>
            <div class="edit-grid">
              <div
                v-for="(label, field) in lyricFields"
                :key="field"
                class="lyric-field"
              >
                <label :for="field + it.uid">{{ label }}</label>
                <input
                  :id="field + it.uid"
                  v-model="it.line[field]"
                  maxlength="499"
                  @input="!($event as InputEvent).isComposing && persist(b, it)"
                />
              </div>
              <div v-for="key in bounds" :key="key">
                <label :for="key + it.uid"
                  >{{ key === 'start' ? '開始' : '結束' }}（秒）</label
                >
                <div class="number">
                  <input
                    :id="key + it.uid"
                    type="number"
                    min="0"
                    :max="duration"
                    step=".01"
                    v-model.number="it.line[key]"
                    @input="persist(b, it)"
                  />
                  <button
                    :title="
                      '用目前時間設定' +
                      names[v] +
                      (key === 'start' ? '開始' : '結束')
                    "
                    @click="stamp(b, it, key)"
                  >
                    <Timer />
                  </button>
                </div>
              </div>
            </div>
            <small class="warning" v-if="!validLine(it.line, duration)"
              >此行未保存。請填入歌詞，開始須早於結束，範圍為 0 至 337
              秒。</small
            >
            <div class="split" v-if="split?.uid === it.uid">
              <label :for="'cut' + it.uid">拆分位置 · 拖曳調整歌詞分界</label>
              <input
                :id="'cut' + it.uid"
                type="range"
                min="1"
                :max="it.line.text.length - 1"
                v-model.number="split.cut"
                @input="split.romCut = split.soramimiCut = undefined"
              />
              <div class="preview" v-if="preview(it)">
                <div v-for="(piece, j) in preview(it)" :key="j">
                  {{ piece.text }}<small>{{ piece.rom }}</small>
                  <small>{{ piece.soramimi }}</small>
                </div>
              </div>
              <small class="warning" v-else
                >請選擇兩段文字之間的位置，並將時間設在這行的起訖範圍內。</small
              >
              <label :for="'at' + it.uid">拆分時間（秒）</label>
              <div class="number">
                <input
                  type="number"
                  step=".01"
                  :id="'at' + it.uid"
                  v-model.number="split.at"
                />
                <button title="使用目前時間" @click="split.at = rawTime">
                  <Timer />
                </button>
                <button @click="split = undefined">取消</button>
                <button :disabled="!preview(it)" @click="confirmSplit(b, v, n)">
                  確認拆分
                </button>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>
<style scoped>
.project-save {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 3px 14px;
  flex-shrink: 0;
  color: var(--sub);
}
.project-save button {
  border: 1px solid var(--line);
}
@media (max-width: 600px) {
  .project-save {
    padding-inline: 7px;
  }
  .edit-title small {
    font-size: 10px;
  }
}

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
.edit-title {
  flex-wrap: wrap;
  gap: 4px;
}
.edit-title button {
  padding: 4px 7px;
  font-size: 13px;
  min-height: 32px;
}
@media (max-width: 1000px) {
  .edit-title small {
    display: none;
  }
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
  padding: 0 12px;
  min-height: 0;
  flex: 1;
}
.book::after {
  content: '';
  display: block;
  height: 45vh;
}
.edit-title,
.edit-nav {
  flex-shrink: 0;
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
.lyric-field {
  grid-column: 1 / -1;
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

.entry {
  border-top: 1px solid var(--line);
  margin-top: 5px;
  padding: 4px 6px;
  border-radius: 7px;
}
.actions {
  display: flex;
  align-items: center;
  gap: 2px;
}
.actions b {
  font-size: 12px;
  margin-right: auto;
  color: var(--tone);
  font-variant-numeric: tabular-nums;
}
.remove:hover {
  color: var(--pink);
}
.split {
  background: var(--field);
  border: 1px solid var(--line);
  padding: 9px;
  border-radius: 10px;
}
.preview {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin: 6px 0;
  overflow-wrap: anywhere;
  color: var(--tone);
}
.preview small {
  display: block;
  color: var(--sub);
}
.split input[type='range'] {
  padding: 0;
}
@media (max-width: 600px) {
  .actions button {
    padding: 0 4px;
  }
  .entry {
    padding-inline: 1px;
  }
  .split {
    padding: 5px;
  }
}
</style>
