declare global {
  interface Window {
    onYouTubeIframeAPIReady: () => void;
  }
}
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import { useStorage } from '@vueuse/core';
import { get, set, del } from 'idb-keyval';
import { duration } from './voices';
export { duration };
import { canEdit } from './defaults';
export const modes = ['原唱 MV', '合唱練習', '純伴奏', '無聲預演'];
export const links = [
  'https://www.youtube.com/watch?v=ZSr3P-Rn6x0',
  'https://piapro.jp/t/JLzO',
  'https://piapro.jp/t/2Wm9',
];
// Public audition streams from the two yoasobi_staff work pages. No copies bundled.
const streams: Record<number, string> = {
  1: 'https://cdn.piapro.jp/mp3_a/69/69vbl9v34kbnivpb_20231227191619_audition.mp3',
  2: 'https://cdn.piapro.jp/mp3_a/hx/hxso7vhciw4uzf04_20231227191513_audition.mp3',
};
export const clock = (n: number) =>
  [Math.floor(n / 60), Math.floor(n % 60)]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
export function player() {
  const time = ref(useStorage('hb-position', 0).value),
    mode = useStorage('hb-source', 0),
    level = useStorage('hb-volume', 75),
    muted = useStorage('hb-muted', false),
    speed = useStorage('hb-speed', 1);
  const offsets = canEdit
    ? useStorage('hb-offsets', [0, 0, 0, 0])
    : ref([0, 0, 0, 0]);
  const playing = ref(false),
    error = ref(''),
    pending = ref(false),
    files = ref<Record<number, string>>({}),
    screen = ref(false);
  const bound = computed(() => mode.value !== 0 || !!files.value[0]);
  const youtube = computed(() => mode.value === 0 && !bound.value);
  const audio = new Audio();
  // Older versions stored zero as the mute state.
  if (level.value === 0) {
    muted.value = true;
    level.value = 75;
  }
  const volume = computed({
    get: () => (muted.value ? 0 : level.value),
    set: (value: number) => {
      if (value > 0) level.value = value;
      muted.value = value === 0;
    },
  });
  // Probe before attaching a source. Some browsers silently ignore writes.
  let writable = false;
  try {
    audio.volume = 0.5;
    writable = audio.volume === 0.5;
  } catch {
    /* Device controls media volume. */
  }
  const ytVolume = ref(true);
  const canAdjust = computed(
    () => writable && (!youtube.value || ytVolume.value),
  );
  let verifyVolume = 0;
  let yt: YT.Player | undefined,
    ready = false,
    requested = false,
    timer = 0,
    raf = 0,
    last = 0,
    hold = 0,
    prev = -1;
  const loop = ref<number[]>([]);
  const repeatSong = useStorage('hb-repeat-song', false);
  // Segment loops can also be started from either calibration panel.
  watch(
    () => loop.value.length,
    (length) => {
      if (length) repeatSong.value = false;
    },
    { flush: 'sync' },
  );
  function toggleRepeatSong() {
    loop.value = [];
    repeatSong.value = !repeatSong.value;
  }
  function restart() {
    loop.value = [];
    time.value = 0;
    remember();
    play();
  }
  const urls: Record<number, string> = {};
  const offset = () => offsets.value[mode.value] || 0;
  function remember() {
    try {
      localStorage.setItem('hb-position', String(time.value));
    } catch {}
  }
  function pause() {
    clearTimeout(timer);
    requested = false;
    pending.value = false;
    playing.value = false;
    audio.pause();
    if (ready) yt?.pauseVideo();
    remember();
  }
  function seek(n: number, keep = false) {
    if (!Number.isFinite(n)) return;
    time.value = Math.max(0, Math.min(duration, n));
    last = performance.now();
    if (
      !keep &&
      loop.value.length === 2 &&
      (n < loop.value[0] || n >= loop.value[1])
    )
      loop.value = [];
    if (youtube.value && ready) {
      yt?.seekTo(time.value, true);
      hold = performance.now() + 350;
      if (!playing.value && !pending.value) yt?.pauseVideo();
    } else if (mode.value !== 3 && bound.value) audio.currentTime = time.value;
    remember();
  }
  function applySound() {
    clearTimeout(verifyVolume);
    if (mode.value === 3) return;
    if (!youtube.value) {
      if (writable) audio.volume = level.value / 100;
      audio.muted = muted.value;
      return;
    }
    if (!ready || !yt) return;
    if (muted.value) {
      yt.mute();
      return;
    }
    if (canAdjust.value) {
      const target = level.value;
      yt.setVolume(target);
      // The iframe responds asynchronously. Only check the latest request.
      verifyVolume = window.setTimeout(() => {
        if (!yt || !youtube.value || muted.value || target !== level.value)
          return;
        const actual = yt.getVolume();
        if (Number.isFinite(actual) && Math.abs(actual - target) > 1)
          ytVolume.value = false;
      }, 900);
    }
    yt.unMute();
  }
  function settings() {
    applySound();
    audio.playbackRate = speed.value;
    if (ready) yt?.setPlaybackRate(speed.value === 0.9 ? 1 : speed.value);
  }
  function fail(message: string) {
    pause();
    error.value = message;
  }
  function boot() {
    if (yt || !window.YT?.Player) return;
    yt = new YT.Player('yt', {
      videoId: 'ZSr3P-Rn6x0',
      width: '100%',
      height: '100%',
      playerVars: { playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: () => {
          ready = true;
          settings();
          if (youtube.value && requested) {
            yt?.seekTo(time.value, true);
            yt?.playVideo();
          }
        },
        onStateChange: (e) => {
          if (!youtube.value) {
            if (e.data === 1) yt?.pauseVideo();
            return;
          }
          if (e.data === 1) {
            settings();
            pending.value = false;
            error.value = '';
            playing.value = true;
            requested = false;
          }
          if (e.data === 2 || e.data === 0) {
            playing.value = false;
            pending.value = false;
            remember();
          }
          if (e.data === 0) finish();
        },
        onError: () => {
          if (youtube.value)
            fail('YouTube 無法嵌入這支 MV。請開啟官方頁面，或選擇本機音檔。');
        },
      },
    });
  }
  function finish() {
    if (loop.value.length === 2) {
      seek(loop.value[0]);
      play();
    } else if (repeatSong.value) {
      restart();
    } else {
      pause();
      time.value = 0;
      remember();
    }
  }
  function play() {
    error.value = '';
    if (time.value >= duration - 0.05) seek(0);
    if (youtube.value) {
      screen.value = true;
      pending.value = true;
      requested = true;
      if (ready) {
        hold = performance.now() + 300;
        yt?.seekTo(time.value, true);
        yt?.playVideo();
      } else if (window.YT?.Player) boot();
      else if (!document.querySelector('#ytapi')) {
        window.onYouTubeIframeAPIReady = boot;
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.id = 'ytapi';
        script.onerror = () => {
          script.remove();
          if (youtube.value)
            fail('無法連線 YouTube，請確認網路或改用本機音檔。');
        };
        document.head.append(script);
      }
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (pending.value) {
          pending.value = false;
          requested = false;
          error.value = '請點影片內的播放鍵，或改用本機音檔。';
        }
      }, 8500);
    } else if (mode.value === 3) {
      last = performance.now();
      playing.value = true;
    } else {
      pending.value = true;
      if (!audio.hasAttribute('src')) assign();
      audio.currentTime = time.value;
      settings();
      audio.play().catch((e) => {
        if (e.name !== 'AbortError' && pending.value && !youtube.value)
          fail(
            files.value[mode.value]
              ? '無法播放，請確認音檔格式。'
              : '無法播放 Piapro 串流，請重試或使用本機音檔。',
          );
      });
    }
  }
  function toggle() {
    if (playing.value || pending.value) pause();
    else play();
  }
  audio.onplaying = () => {
    if (audio.paused || youtube.value || mode.value === 3) return;
    playing.value = true;
    pending.value = false;
  };
  audio.onerror = () => {
    if (
      !youtube.value &&
      mode.value !== 3 &&
      audio.hasAttribute('src') &&
      (pending.value || playing.value)
    )
      fail('音源播放中斷，請重試或選擇本機檔案。');
  };
  audio.onended = finish;
  function tick(now: number) {
    if (playing.value) {
      if (mode.value === 3) time.value += ((now - last) * speed.value) / 1000;
      else if (youtube.value) {
        if (ready && now > hold)
          time.value = yt?.getCurrentTime() ?? time.value;
      } else time.value = audio.currentTime;
      if (loop.value.length === 2 && time.value >= loop.value[1])
        seek(loop.value[0], true);
      else if (time.value >= duration) finish();
      if (Math.floor(time.value) !== prev) {
        remember();
        prev = Math.floor(time.value);
      }
    }
    last = now;
    raf = requestAnimationFrame(tick);
  }
  function assign() {
    audio.removeAttribute('src');
    const source = urls[mode.value] || streams[mode.value];
    if (source) audio.src = source;
    audio.load();
    settings();
  }
  function change(i: number) {
    if (mode.value === i) return;
    const resume = playing.value || pending.value;
    pause();
    error.value = '';
    mode.value = i;
    if (youtube.value && speed.value === 0.9) speed.value = 1;
    assign();
    if (!resume && youtube.value && ready) seek(time.value);
    else if (resume) play();
  }
  function put(i: number, file: File) {
    if (urls[i]) URL.revokeObjectURL(urls[i]);
    urls[i] = URL.createObjectURL(file);
    files.value[i] = file.name;
  }
  async function attach(file?: File) {
    const i = mode.value;
    pause();
    error.value = '';
    if (file) put(i, file);
    else {
      URL.revokeObjectURL(urls[i]);
      delete urls[i];
      delete files.value[i];
    }
    assign();
    try {
      if (file) await set('hb-track' + i, file);
      else await del('hb-track' + i);
    } catch {
      error.value = '無法保存音檔，下次需重新選擇。';
    }
  }
  watch([level, muted], applySound);
  watch(speed, settings);
  onMounted(async () => {
    assign();
    raf = requestAnimationFrame(tick);
    window.addEventListener('pagehide', remember);
    for (const i of [0, 1, 2]) {
      const f = await get<File>('hb-track' + i).catch(() => null);
      if (f && !files.value[i]) {
        put(i, f);
        if (i === mode.value) {
          const resume = playing.value || pending.value;
          pause();
          assign();
          if (resume) play();
        }
      }
    }
  });
  onUnmounted(() => {
    pause();
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    clearTimeout(verifyVolume);
    yt?.destroy();
    Object.values(urls).forEach((v) => URL.revokeObjectURL(v));
    window.removeEventListener('pagehide', remember);
  });
  return {
    playing,
    pending,
    screen,
    mode,
    speed,
    volume,
    muted,
    canAdjust,
    time,
    offset,
    offsets,
    files,
    error,
    youtube,
    loop,
    repeatSong,
    toggleRepeatSong,
    restart,
    seek,
    play,
    toggle,
    pause,
    change,
    attach,
  };
}
