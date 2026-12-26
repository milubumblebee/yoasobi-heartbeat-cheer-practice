<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useEventListener } from '@vueuse/core';
import { Timer, Trash2, Play } from 'lucide-vue-next';
import { clock, duration } from './player';
import { clapDraft, clapBase, clapDefaults } from './defaults';
import { points, sheetError, type Sheet, type Section } from './claps';
import ClapCue from './ClapCue.vue';

const props = defineProps<{
  now: number;
  loop: number[];
  offset: number;
  visible: boolean;
}>();
const emit = defineEmits<{
  listen: [start: number, end?: number];
  busy: [value: boolean];
}>();
const clone = (s: Sheet): Sheet => JSON.parse(JSON.stringify(s));
const draft = ref(clone(clapDraft.value));
const sections = computed(() => draft.value.sections);
const index = ref(
  Math.max(
    0,
    sections.value.findIndex((s) => s.end > props.now),
  ),
);
const current = computed(() => sections.value[index.value]);
const error = computed(() => sheetError(draft.value, duration));
const beats = computed(
  () =>
    current.value?.beats ??
    (current.value && !error.value ? points(current.value) : []),
);
const canListen = computed(
  () =>
    current.value &&
    Number.isFinite(current.value.start) &&
    Number.isFinite(current.value.end) &&
    current.value.start >= 0 &&
    current.value.end <= duration &&
    current.value.start < current.value.end,
);
function mayClose() {
  return (
    !error.value ||
    window.confirm(
      '拍手資料尚有錯誤，關閉會捨棄最後一次有效草稿之後的變更。仍要關閉？',
    )
  );
}
defineExpose({ mayClose });
const message = ref('');
const saving = ref(false);
const recording = ref(false);
const round = (n: number) => Number(n.toFixed(4));
const timestamp = computed(() => round(props.now));
const looping = computed(
  () =>
    current.value &&
    props.loop.length === 2 &&
    props.loop[0] === Math.max(0, current.value.start - props.offset) &&
    props.loop[1] === Math.min(duration, current.value.end - props.offset),
);
watch(
  draft,
  () => {
    message.value = '';
    if (!error.value) clapDraft.value = clone(draft.value);
  },
  { deep: true },
);
watch(
  [index, () => props.visible, () => current.value?.beats !== undefined],
  () => (recording.value = false),
);
watch(
  () => props.now,
  (t, prev) => {
    if (
      recording.value &&
      current.value &&
      t >= current.value.end &&
      prev < current.value.end
    )
      recording.value = false;
  },
);
function add() {
  const start = timestamp.value;
  const i = sections.value.findIndex((s) => s.start > start);
  const end = Math.min(start + 10, i < 0 ? duration : sections.value[i].start);
  if (
    start < 0 ||
    start >= end ||
    sections.value.some((s) => s.start <= start && start < s.end)
  ) {
    message.value = '請先將播放軸移到尚未設定拍手的空白區間';
    return;
  }
  sections.value.splice(i < 0 ? sections.value.length : i, 0, {
    start,
    end,
    bpm: 97,
    interval: 2,
  });
  index.value = i < 0 ? sections.value.length - 1 : i;
  recording.value = false;
}
function remove() {
  if (!confirm('刪除目前整段拍手？')) return;
  recording.value = false;
  sections.value.splice(index.value, 1);
  index.value = Math.max(0, index.value - 1);
}
function shift(delta: number) {
  const s = current.value;
  const move = (n: number) => Number((n + delta).toFixed(8));
  const changed: Section = { ...s, start: move(s.start), end: move(s.end) };
  if (s.beats) changed.beats = s.beats.map((t) => round(t + delta));
  const next = clone(draft.value);
  next.sections[index.value] = changed;
  const reason = sheetError(next, duration);
  if (reason) {
    message.value = reason;
    return;
  }
  sections.value[index.value] = changed;
}
function regular() {
  if (
    current.value.beats &&
    confirm('切回規律模式會以 BPM 重新產生本段拍點，確定取代自訂拍點？')
  )
    delete current.value.beats;
}
function tap() {
  const s = current.value,
    t = timestamp.value;
  if (!s?.beats || saving.value || !canListen.value) return;
  if (t < round(s.start) || t >= s.end) {
    message.value = '請在目前段落內記拍';
    return;
  }
  if (s.beats.includes(t)) {
    message.value = '此時間已有拍點';
    return;
  }
  if (s.beats.some((x) => !Number.isFinite(x))) {
    message.value = '請先修正空白拍點';
    return;
  }
  s.beats.push(t);
  s.beats.sort((a, b) => a - b);
}
useEventListener(
  window,
  'keydown',
  (e: KeyboardEvent) => {
    if (
      !props.visible ||
      !recording.value ||
      document.querySelector('dialog[open]')
    )
      return;
    if (e.code === 'Escape') {
      recording.value = false;
      return;
    }
    if (
      e.code !== 'Space' ||
      (e.target as HTMLElement).matches(
        'input:not([type=range]),select,textarea',
      )
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) tap();
  },
  { capture: true },
);
function clearPoints() {
  if (current.value.beats && confirm('清空本段拍點以重新錄製？'))
    current.value.beats = [];
}
function reset() {
  if (!confirm('還原全部拍手段落至專案預設？')) return;
  recording.value = false;
  draft.value = clone(clapDefaults.value);
  clapBase.value = clapDefaults.value;
  index.value = 0;
}
async function save() {
  if (
    error.value ||
    saving.value ||
    !confirm('將所有拍手段落寫入 src/claps.json，取代專案預設拍手資料？')
  )
    return;
  recording.value = false;
  saving.value = true;
  emit('busy', true);
  const rows = clone(draft.value);
  message.value = '儲存中…';
  try {
    const response = await fetch('/__cheer/claps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Cheer-Editor': '1' },
      body: JSON.stringify({ base: clapBase.value, rows }),
    });
    if (!response.headers.get('content-type')?.startsWith('text/plain'))
      throw Error();
    message.value = await response.text();
    if (response.ok) clapBase.value = clapDefaults.value = rows;
  } catch {
    message.value = '儲存失敗，請確認本機開發伺服器連線';
  } finally {
    saving.value = false;
    emit('busy', false);
  }
}
</script>

<template>
  <div class="clap-editor">
    <div class="bar">
      <button class="primary" :disabled="saving || !!error" @click="save">
        儲存為專案預設拍手
      </button>
      <button :disabled="saving" @click="reset">還原預設</button>
    </div>
    <p role="status" :class="{ warning: error }">
      {{ error || message || '有效修改自動存為草稿 · 寫入 src/claps.json' }}
    </p>
    <ClapCue v-if="!error" :time="now" />
    <div class="clap-body" :inert="saving">
      <div class="bar">
        <select aria-label="拍手段落" v-model="index" v-if="sections.length">
          <option v-for="(s, i) in sections" :key="i" :value="i">
            第 {{ i + 1 }} 段 · {{ clock(s.start) }} – {{ clock(s.end) }} ·
            {{ s.beats ? '自訂' : '規律' }}
          </option>
        </select>
        <button @click="add" :disabled="!!error">＋ 於此新增段落</button>
      </div>
      <template v-if="current">
        <div class="bar">
          <button :aria-pressed="!current.beats" @click="regular">
            A 規律拍手
          </button>
          <button
            :aria-pressed="!!current.beats"
            :disabled="!current.beats && !!error"
            @click="current.beats ??= points(current)"
          >
            B 自訂拍手
          </button>
          <b>{{ beats.length }} 次</b>
          <button title="刪除段落" @click="remove"><Trash2 /></button>
        </div>
        <div class="clap-fields">
          <label v-for="key in ['start', 'end'] as const" :key="key"
            >{{ key === 'start' ? '開始' : '結束' }}（秒）
            <span
              ><input
                type="number"
                step="any"
                v-model.number="current[key]"
                :aria-label="
                  key === 'start' ? '開始秒數' : '結束秒數'
                " /><button
                :title="
                  key === 'start' ? '以目前時間設為開始' : '以目前時間設為結束'
                "
                @click="current[key] = timestamp"
              >
                <Timer /></button
            ></span>
          </label>
          <template v-if="!current.beats">
            <label
              >BPM<input
                type="number"
                min="1"
                max="300"
                step="any"
                v-model.number="current.bpm"
            /></label>
            <label
              >拍手頻率<select v-model="current.interval">
                <option :value="1">每拍一次</option>
                <option :value="2">每兩拍一次</option>
                <option :value="4">每四拍一次</option>
              </select></label
            >
          </template>
        </div>
        <div class="bar">
          <button :disabled="!canListen" @click="emit('listen', current.start)">
            <Play />試聽
          </button>
          <button
            :disabled="!canListen"
            :aria-pressed="looping"
            @click="emit('listen', current.start, current.end)"
          >
            {{ looping ? '停止循環' : '循環' }}
          </button>
          <button :disabled="!!error" @click="shift(-0.1)">提前 0.1 秒</button>
          <button :disabled="!!error" @click="shift(0.1)">延後 0.1 秒</button>
        </div>
        <template v-if="current.beats">
          <div class="bar">
            <button :aria-pressed="recording" @click="recording = !recording">
              {{ recording ? '停止錄製' : '開啟錄製' }}
            </button>
            <button @click="tap">＋ 記拍 {{ timestamp.toFixed(3) }}</button>
            <button @click="clearPoints">清空拍點</button>
          </div>
          <p>
            {{
              recording
                ? '錄製中 · 空白鍵記拍，Esc 停止。'
                : '播放時開啟錄製，按空白鍵加入拍點。'
            }}
            新增拍點會依時間排序。
          </p>
          <div
            class="clap-point"
            v-for="(t, i) in current.beats"
            :key="i"
            :class="{ live: now >= t && now < t + 0.24 }"
          >
            <span>#{{ i + 1 }}</span>
            <input
              type="number"
              step="0.0001"
              :aria-label="'拍點 ' + (i + 1)"
              v-model.number="current.beats[i]"
            />
            <button :title="'試聽拍點 ' + (i + 1)" @click="emit('listen', t)">
              <Play />
            </button>
            <button
              :title="'刪除拍點 ' + (i + 1)"
              @click="current.beats.splice(i, 1)"
            >
              <Trash2 />
            </button>
          </div>
        </template>
        <div v-else class="preview">
          <button
            v-for="t in beats"
            :key="t"
            :class="{ live: now >= t && now < t + 0.24 }"
            @click="emit('listen', t)"
          >
            {{ t.toFixed(4) }}
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.clap-editor {
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 6px;
  padding: 6px 12px;
  flex: 1;
}
.clap-body {
  overflow: auto;
  min-height: 0;
  scrollbar-width: thin;
}
.bar,
.clap-point,
.clap-fields span,
.preview {
  display: flex;
  align-items: center;
  gap: 5px;
}
.bar,
.preview {
  flex-wrap: wrap;
}
.clap-body .bar {
  padding: 6px 0;
}
button {
  padding: 4px 8px;
  min-height: 32px;
  border: 1px solid var(--line);
  font-size: 12px;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.primary,
.live {
  background: var(--wash);
  color: var(--accent);
}
b {
  margin-left: auto;
  color: var(--mint);
}
input,
select {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 7px;
  background: var(--field);
  font-variant-numeric: tabular-nums;
  flex: 1;
}
option {
  background: var(--bar);
}
.clap-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 10px;
  background: var(--field);
  border-radius: 12px;
}
label {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
  min-width: 0;
}
.clap-fields span,
.clap-fields input {
  min-width: 0;
  width: 100%;
}
.clap-fields button {
  flex: none;
}
.clap-point {
  padding: 3px 5px;
  border-bottom: 1px solid var(--line);
}
.clap-point span {
  width: 35px;
}
p {
  margin: 0;
  color: var(--sub);
  font-size: 12px;
}
.warning {
  color: var(--pink);
}
svg {
  width: 15px;
  height: 15px;
}
</style>
