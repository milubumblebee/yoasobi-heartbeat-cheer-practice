export const duration = 337;
export type Line = { text: string; rom: string; start: number; end: number };
export type Lanes = Record<Voice, Line | Line[] | null>;
export type Row = {
  id: number;
  start: number;
  end: number;
  enter: number;
  jp: string;
  rom: string;
  cue: string;
  part: string;
  lanes?: Lanes;
};
export const voices = ['lead', 'girl', 'boy'] as const;
export type Voice = (typeof voices)[number];
export type Phrase = {
  row: Row;
  index: number;
  start: number;
  end: number;
  text: string;
  rom: string;
};
const response: Record<string, string> = {
  うるさくて: 'Urusakute',
  'ah-ah-ah → 触れて': 'Ah-ah-ah → furete',
  ままで: 'Mama de',
  いく: 'Iku',
  だったっけー: 'Datta kke',
  本当に: 'Hontou ni',
  誰も: 'Dare mo',
  誰もー: 'Dare mo',
  ほど: 'Hodo',
  胸の奥が: 'Mune no oku ga',
  '愛するべきものに ＋ Ah': 'Aisuru beki mono ni + Ah',
  'ばかりだー ＋ Ah': 'Bakari da + Ah',
  鳴らした音は: 'Narashita oto wa',
  'までも → 響け僕のハートビート': 'Made mo → hibike boku no haato biito',
  せー: 'Se',
  始まりの合図だ: 'Hajimari no aizu da',
};
// A response is a separate vocal interval. Never copy the full lead lyric into a tail cue.
export function lanesFor(row: Row): Lanes {
  if (row.lanes) return row.lanes;
  const { part, id, start, end, enter, jp, cue, rom } = row;
  const lead =
    part !== 'music' &&
    (part === 'lead' || (id >= 0 && ![34, 120, 320, 690].includes(id)));
  const text = cue || jp;
  const backing = {
    text,
    start: enter,
    end,
    rom: text === jp ? rom : response[text] || '',
  };
  const both = part === 'all' || part === 'hum';
  return {
    lead: lead ? { text: jp, start, end, rom } : null,
    girl: both || part === 'girl' ? { ...backing } : null,
    boy: both || part === 'boy' ? { ...backing } : null,
  };
}
export function validLine(l: Line, limit: number) {
  return (
    !!l &&
    typeof l.text === 'string' &&
    !!l.text.trim() &&
    l.text.length < 500 &&
    typeof l.rom === 'string' &&
    l.rom.length < 500 &&
    Number.isFinite(l.start) &&
    Number.isFinite(l.end) &&
    l.start >= 0 &&
    l.start < l.end &&
    l.end <= limit
  );
}
// Read older single-line saves without rewriting unedited parts.
export function linesOf(value: Lanes[Voice]): Line[] {
  return value === null ? [] : Array.isArray(value) ? value : [value];
}
export function splitLine(
  line: Line,
  at: number,
  cut: number,
  romCut?: number,
): [Line, Line] {
  if (!Number.isFinite(at) || at <= line.start || at >= line.end)
    throw new RangeError('拆分時間必須介於開始與結束之間');
  const left = line.text.slice(0, cut).trimEnd(),
    right = line.text.slice(cut).trimStart();
  if (
    !left ||
    !right ||
    !Number.isInteger(cut) ||
    cut < 1 ||
    /[\uD800-\uDBFF]$/.test(left)
  )
    throw new RangeError('請將游標放在兩段歌詞之間');
  const ratio = cut / line.text.length;
  const spaces = Array.from(line.rom.matchAll(/\s+/g), (m) => m.index!);
  const guess = ratio * line.rom.length;
  const boundary =
    romCut ??
    spaces.sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))[0] ??
    Math.round(guess);
  return [
    {
      text: left,
      rom: line.rom.slice(0, boundary).trimEnd(),
      start: line.start,
      end: at,
    },
    {
      text: right,
      rom: line.rom.slice(boundary).trimStart(),
      start: at,
      end: line.end,
    },
  ];
}
export function validLanes(lanes: Lanes, limit: number) {
  return (
    !!lanes &&
    voices.every((v) =>
      linesOf(lanes[v]).every((line) => validLine(line, limit)),
    )
  );
}
export function summary(row: Row): Row {
  if (!row.lanes) return row;
  const [lead, girls, boys] = voices.map((v) => linesOf(row.lanes![v]));
  const girl = girls.length > 0,
    boy = boys.length > 0;
  const lines = [...lead, ...girls, ...boys];
  const main = lines[0];
  if (!main)
    return {
      ...row,
      part: 'music',
      jp: row.part === 'music' ? row.jp : '休息',
      rom: '',
      cue: '',
    };

  const start = Math.min(...lines.map((l) => l.start)),
    end = Math.max(...lines.map((l) => l.end));
  const part =
    girl && boy
      ? row.part === 'hum'
        ? 'hum'
        : 'all'
      : girl
        ? 'girl'
        : boy
          ? 'boy'
          : 'lead';
  return {
    ...row,
    start,
    end,
    enter: Math.min(
      ...girls.map((l) => l.start),
      ...boys.map((l) => l.start),
      part === 'lead' ? start : end,
    ),
    part,
    jp: main.text,
    rom: main.rom,
    cue: '',
  };
}
export function phrases(rows: Row[], voice: Voice) {
  const result: Phrase[] = [];
  for (const row of rows) {
    const lane = lanesFor(row)[voice];
    linesOf(lane).forEach((line, index) =>
      result.push({ ...line, row, index }),
    );
  }
  return result.sort((a, b) => a.start - b.start);
}
export function backingAt(
  tracks: { voice: Voice; items: Phrase[] }[],
  now: number,
) {
  return tracks.flatMap(({ voice, items }) =>
    voice === 'lead'
      ? []
      : items
          .filter((p) => p.start <= now && now < p.end)
          .map((p) => ({ ...p, voice })),
  );
}
export function spotlight(track: Phrase[], now: number) {
  const live = track.filter((p) => p.start <= now && now < p.end);
  const next = track.find((p) => p.start > now);
  return {
    live: live.length > 0,
    lines: live.length ? live : next ? [next] : [],
    countdown: next ? Math.ceil(next.start - now) : 0,
  };
}

// Migrate existing local edits and imported v1 sheets without resetting other lines.
export function migrate(sheet: Row[]) {
  const cleaned = sheet.filter((r) => r.id !== -1);
  const intro = cleaned.find((r) => r.id === 0);
  if (intro?.end === 6.72) intro.end = 14.73;
  return cleaned;
}

export function validSheet(rows: Row[], base: Row[]) {
  const parts = ['lead', 'girl', 'boy', 'all', 'hum', 'music'];
  return (
    Array.isArray(rows) &&
    rows.length === base.length &&
    rows.every(
      (r) =>
        r &&
        Number.isInteger(r.id) &&
        parts.includes(r.part) &&
        [r.jp, r.rom, r.cue].every(
          (x) => typeof x === 'string' && x.length < 500,
        ) &&
        [r.start, r.enter, r.end].every(Number.isFinite) &&
        r.start >= 0 &&
        r.start <= r.enter &&
        r.enter < r.end &&
        r.end <= duration &&
        (r.lanes === undefined || validLanes(r.lanes, duration)),
    ) &&
    base.every((r) => rows.some((t) => t.id === r.id))
  );
}
