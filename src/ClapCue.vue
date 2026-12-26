<script setup lang="ts">
import { computed } from 'vue';
import { clapTrack } from './defaults';
import { clapAt } from './claps';
import { clock } from './player';

const props = defineProps<{ time: number }>();
const cue = computed(() => clapAt(props.time, clapTrack.value));
const label = computed(() => {
  const c = cue.value;
  if (!c) return '已結束';
  if (c.countdown > 3) return '下一段 ' + clock(c.start);
  if (c.countdown) return '準備 ' + c.countdown + ' 秒';
  if (c.hit) return '拍手！';
  return c.last ? '收拍' : c.label;
});
</script>

<template>
  <div
    class="clap"
    :class="{ ready: cue && cue.countdown <= 3, hit: cue?.hit }"
  >
    <b><span aria-hidden="true">👏</span> 拍手</b>
    <div class="meter" aria-hidden="true">
      <div :style="{ transform: 'scaleX(' + (cue?.progress ?? 0) + ')' }"></div>
    </div>
    <strong>{{ label }}</strong>
  </div>
</template>

<style scoped>
.clap {
  display: flex;
  align-items: center;
  gap: 14px;
  color: var(--sub);
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--field);
  padding: 0 14px;
  height: 44px;
  flex-shrink: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.ready {
  color: var(--mint);
  background: color-mix(in srgb, var(--mint) 9%, transparent);
  border-color: color-mix(in srgb, var(--mint) 45%, transparent);
}
.hit {
  background: color-mix(in srgb, var(--mint) 24%, transparent);
  border-color: var(--mint);
}
.hit strong {
  font-size: 17px;
}
strong {
  width: 92px;
  text-align: right;
  font-size: 13px;
}
.meter {
  flex: 1;
  height: 5px;
  border-radius: 4px;
  background: var(--line);
  overflow: hidden;
}
.meter div {
  height: 100%;
  background: var(--mint);
  transform-origin: left;
}
@media (max-width: 1000px), (max-height: 760px) {
  .clap {
    height: 34px;
    padding: 0 9px;
    gap: 8px;
    font-size: 13px;
  }
}
</style>
