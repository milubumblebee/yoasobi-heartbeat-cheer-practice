export type Section = {
  start: number;
  end: number;
  bpm: number;
  interval: number;
  beats?: number[];
};
export type Sheet = { sections: Section[] };

// The absence of beats selects regular timing. Keep full phase precision until
// each individual cue is rounded to the MV timing resolution (0.1 ms).
export function points(s: Section) {
  if (s.beats) return s.beats;
  const step = (60 * s.interval) / s.bpm;
  const beats: number[] = [];
  for (let i = 0; i < 2000; i++) {
    const t = Number((s.start + i * step).toFixed(4));
    if (!(t < s.end)) break;
    beats.push(t);
  }
  return beats;
}

export function problem(s: Section, limit: number) {
  if (
    !s ||
    !Number.isFinite(s.start) ||
    !Number.isFinite(s.end) ||
    s.start < 0 ||
    s.end > limit ||
    s.start >= s.end
  )
    return '起訖時間必須在歌曲內，結束須晚於開始';
  if (
    !Number.isFinite(s.bpm) ||
    s.bpm <= 0 ||
    s.bpm > 300 ||
    ![1, 2, 4].includes(s.interval)
  )
    return '請設定有效的 BPM（大於 0 至 300）和拍距';
  if (s.beats !== undefined && !Array.isArray(s.beats)) return '拍點格式錯誤';
  const beats = points(s);
  if (!beats.length) return '請至少保留一個拍點';
  if (
    beats.some(
      (t, i) =>
        !Number.isFinite(t) ||
        t < Number(s.start.toFixed(4)) ||
        t >= s.end ||
        (i > 0 && t <= beats[i - 1]),
    )
  )
    return '拍點須在段落內，依時間遞增且不可重複';
  return '';
}

export function sheetError(sheet: Sheet, limit: number) {
  if (!Array.isArray(sheet?.sections)) return '缺少拍手段落';
  for (const [i, s] of sheet.sections.entries()) {
    const error = problem(s, limit);
    if (error) return `第 ${i + 1} 段：${error}`;
    if (i && sheet.sections[i - 1].end > s.start)
      return `第 ${i + 1} 段與前段重疊或順序錯誤`;
  }
  return '';
}

export function timeline(sheet: Sheet) {
  return sheet.sections.map((s) => ({
    end: s.end,
    beats: points(s),
    label: s.beats
      ? '自訂節奏'
      : s.interval === 1
        ? '每拍一次'
        : s.interval === 2
          ? '每兩拍一次'
          : '每四拍一次',
  }));
}

export function clapAt(time: number, track: ReturnType<typeof timeline>) {
  const section = track.find((s) => time < s.end);
  if (!section) return null;
  const { beats, label } = section;
  const start = beats[0];
  const index = beats.findLastIndex((t) => t <= time);
  const next = beats[index + 1];
  const gap = index < 0 ? 3 : next - beats[index];
  const hold =
    index < 0 ? 0 : next === undefined ? 0.24 : Math.min(0.24, gap / 2);
  const hit = index >= 0 && time - beats[index] < hold;
  const countdown = Math.max(0, Math.ceil(start - time));
  const progress = hit
    ? 1
    : next === undefined
      ? 0
      : Math.max(0, 1 - (next - time) / (gap - hold));
  return { start, countdown, hit, progress, last: next === undefined, label };
}
