// Hearth long-run performance check (Phase 4).
//
//   node tests/perf/run-perf.mjs [--minutes 5] [--scenes fireplace,rain,ocean] [--headless]
//
// Needs a production build served at http://localhost:4173/ (npm run build && npm run preview).
// For each scene it runs the app for N minutes in a real (headed, GPU) Chrome/Edge window and
// samples every 10 s:
//   * main-thread busy time  (CDP Performance.getMetrics → TaskDuration)       → main-thread CPU %
//   * CPU time of every browser process (CDP SystemInfo.getProcessInfo)        → total CPU %
//   * JS heap used                                                            → leak check
//   * decoded / dropped video frames (HTMLVideoElement.getVideoPlaybackQuality)
//   * the video decoder chosen (CDP Media domain: kVideoDecoderName, kIsPlatformVideoDecoder)
// Writes docs/perf/perf-<scene>.json and prints a summary table.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const MINUTES = Number(opt('minutes', '5'));
const SCENES = opt('scenes', 'fireplace,rain,ocean').split(',');
const HEADLESS = args.includes('--headless');
const URL = opt('url', 'http://localhost:4173/');
const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
const SAMPLE_MS = 10_000;

mkdirSync('docs/perf', { recursive: true });
const summary = [];

for (const scene of SCENES) {
  const browser = await chromium.launch({
    channel,
    headless: HEADLESS,
    args: ['--autoplay-policy=no-user-gesture-required', '--window-size=1440,960'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript((id) => {
    localStorage.setItem(
      'hearth:v1',
      JSON.stringify({ visited: true, scene: id, sound: true, volume: 0.5 }),
    );
  }, scene);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const browserCdp = await browser.newBrowserCDPSession();
  await cdp.send('Performance.enable', { timeDomain: 'timeTicks' });
  const decoders = new Map();
  await cdp.send('Media.enable');
  cdp.on('Media.playerPropertiesChanged', ({ playerId, properties }) => {
    const d = decoders.get(playerId) ?? {};
    for (const p of properties) {
      if (['kVideoDecoderName', 'kIsPlatformVideoDecoder', 'kAudioDecoderName'].includes(p.name)) {
        d[p.name] = p.value;
      }
    }
    decoders.set(playerId, d);
  });

  await page.goto(URL);
  await page.mouse.click(720, 300); // the "first tap": sound on, wake lock
  await page.waitForFunction(() => {
    const v = document.querySelector('video.is-active');
    return v && !v.paused && v.currentTime > 0.5;
  });
  await page.mouse.move(10, 10);

  const metrics = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    const { processInfo } = await browserCdp.send('SystemInfo.getProcessInfo');
    const cpuTotal = processInfo.reduce((s, p) => s + p.cpuTime, 0);
    const gpu = processInfo.filter((p) => p.type === 'GPU').reduce((s, p) => s + p.cpuTime, 0);
    const video = await page.evaluate(() =>
      [...document.querySelectorAll('video')].reduce(
        (acc, v) => {
          const q = v.getVideoPlaybackQuality?.();
          if (q) {
            acc.total += q.totalVideoFrames;
            acc.dropped += q.droppedVideoFrames;
          }
          return acc;
        },
        { total: 0, dropped: 0, audio: '' },
      ),
    );
    const audioState = await page.evaluate(() => {
      const el = document.getElementById('btn-sound');
      return el?.getAttribute('aria-pressed');
    });
    return {
      t: Date.now(),
      task: m.TaskDuration,
      script: m.ScriptDuration,
      layout: m.LayoutDuration,
      recalc: m.RecalcStyleDuration,
      heap: m.JSHeapUsedSize,
      nodes: m.Nodes,
      listeners: m.JSEventListeners,
      cpuTotal,
      gpu,
      frames: video.total,
      dropped: video.dropped,
      sound: audioState,
    };
  };

  const samples = [await metrics()];
  const end = Date.now() + MINUTES * 60_000;
  while (Date.now() < end) {
    await page.waitForTimeout(SAMPLE_MS);
    samples.push(await metrics());
    const a = samples[samples.length - 2];
    const b = samples[samples.length - 1];
    const dt = (b.t - a.t) / 1000;
    process.stdout.write(
      `\r${scene}: ${Math.round((end - Date.now()) / 1000)}s left · main ${(((b.task - a.task) / dt) * 100).toFixed(1)}% · heap ${(b.heap / 1e6).toFixed(1)} MB   `,
    );
  }
  process.stdout.write('\n');

  const first = samples[0];
  const last = samples[samples.length - 1];
  const wall = (last.t - first.t) / 1000;
  // Skip the first minute for the heap trend (startup allocations), then fit a line.
  const steady = samples.filter((s) => s.t - first.t >= 60_000);
  const xs = steady.map((s) => (s.t - first.t) / 60_000);
  const ys = steady.map((s) => s.heap / 1e6);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const slope =
    xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) /
    Math.max(
      1e-9,
      xs.reduce((s, x) => s + (x - mx) ** 2, 0),
    );
  const result = {
    scene,
    minutes: +(wall / 60).toFixed(2),
    browser: `${channel} ${browser.version()}`,
    headless: HEADLESS,
    logicalCpus: cpus().length,
    mainThreadCpuPct: +(((last.task - first.task) / wall) * 100).toFixed(2),
    scriptCpuPct: +(((last.script - first.script) / wall) * 100).toFixed(3),
    allProcessesCpuPctOfOneCore: +(((last.cpuTotal - first.cpuTotal) / wall) * 100).toFixed(1),
    gpuProcessCpuPctOfOneCore: +(((last.gpu - first.gpu) / wall) * 100).toFixed(1),
    framesDecoded: last.frames - first.frames,
    framesDropped: last.dropped - first.dropped,
    droppedPct: +(
      ((last.dropped - first.dropped) / Math.max(1, last.frames - first.frames)) *
      100
    ).toFixed(3),
    heapStartMB: +(first.heap / 1e6).toFixed(2),
    heapEndMB: +(last.heap / 1e6).toFixed(2),
    heapSlopeMBPerMin: +slope.toFixed(3),
    domNodesStartEnd: [first.nodes, last.nodes],
    listenersStartEnd: [first.listeners, last.listeners],
    decoders: [...decoders.values()],
    samples,
  };
  writeFileSync(`docs/perf/perf-${scene}.json`, JSON.stringify(result, null, 2));
  summary.push(result);
  await browser.close();
}

console.table(
  summary.map((r) => ({
    scene: r.scene,
    min: r.minutes,
    'main CPU %': r.mainThreadCpuPct,
    'all procs % (1 core)': r.allProcessesCpuPctOfOneCore,
    'GPU proc %': r.gpuProcessCpuPctOfOneCore,
    'dropped %': r.droppedPct,
    'heap MB start→end': `${r.heapStartMB}→${r.heapEndMB}`,
    'heap MB/min': r.heapSlopeMBPerMin,
    decoder: r.decoders
      .map((d) => `${d.kVideoDecoderName ?? '?'}${d.kIsPlatformVideoDecoder ? ' (HW)' : ''}`)
      .filter((x, i, a) => a.indexOf(x) === i)
      .join(', '),
  })),
);
