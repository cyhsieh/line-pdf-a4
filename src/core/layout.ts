export const MM_TO_PT = 72 / 25.4;

export function mm2pt(mm: number): number {
  return mm * MM_TO_PT;
}

export function pyRound(x: number): number {
  // Python round(): round half to even.
  const f = Math.floor(x);
  const d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

export interface LayoutOptions {
  cols: number;
  overlap: number;
  ratio: number;
  marginX: number;
  marginTop: number;
  marginBottom: number;
  gap: number;
  labelH: number;
  pageW: number;
  pageH: number;
}

export const DEFAULT_OPTIONS: LayoutOptions = {
  cols: 2,
  overlap: 120,
  ratio: 2.6,
  marginX: 9,
  marginTop: 11,
  marginBottom: 13,
  gap: 5,
  labelH: 4.2,
  pageW: 210,
  pageH: 297,
};

export interface Metrics {
  colW: number;
  maxImgH: number;
  ratio: number;
  bodyH: number;
  win: number;
}

export function computeMetrics(width: number, opts: LayoutOptions = DEFAULT_OPTIONS): Metrics {
  const colW = (opts.pageW - 2 * opts.marginX - (opts.cols - 1) * opts.gap) / opts.cols;
  const maxImgH = opts.pageH - opts.marginTop - opts.marginBottom - opts.labelH;
  const ratio = Math.min(opts.ratio, (maxImgH / colW) * 0.97);
  const bodyH = Math.max(400, pyRound(width * ratio));
  const win = Math.max(120, Math.trunc(width * 0.2));
  return { colW, maxImgH, ratio, bodyH, win };
}

export type Run = [start: number, end: number];
export type Span = [y0: number, y1: number];

export function findRunsFromBlank(blank: Uint8Array, minLen = 4): Run[] {
  const runs: Run[] = [];
  let start = -1;
  for (let i = 0; i < blank.length; i++) {
    if (blank[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      if (i - start >= minLen) runs.push([start, i]);
      start = -1;
    }
  }
  if (start >= 0 && blank.length - start >= minLen) runs.push([start, blank.length]);
  return runs;
}

export function snapCut(runs: Run[], target: number, win: number, lo: number, hi: number): number {
  let best: number | null = null;
  let bestDist: number | null = null;
  const a = Math.max(lo, target - win);
  const b = Math.min(hi, target + win);
  for (const [s, e] of runs) {
    const mid = Math.floor((s + e) / 2);
    if (mid >= a && mid <= b) {
      const d = Math.abs(mid - target);
      if (bestDist === null || d < bestDist) {
        best = mid;
        bestDist = d;
      }
    }
  }
  return best ?? target;
}

export function computeSpans(
  height: number,
  metrics: Metrics,
  runs: Run[],
  opts: LayoutOptions = DEFAULT_OPTIONS,
): { spans: Span[]; snapped: number; cuts: number } {
  const spans: Span[] = [];
  let start = 0;
  let snapped = 0;
  let cuts = 0;
  const { bodyH, win } = metrics;
  const overlap = opts.overlap;

  for (;;) {
    const target = start + bodyH;
    if (target >= height) {
      spans.push([start, height]);
      break;
    }
    const lo = start + overlap + 200;
    let cut = snapCut(runs, target, win, lo, height - 1);
    cuts++;
    if (cut !== target) snapped++;
    cut = Math.trunc(Math.max(lo, Math.min(cut, height - 1)));
    spans.push([start, cut]);
    let next = cut - overlap;
    if (next <= start) next = start + 1;
    start = next;
  }
  return { spans, snapped, cuts };
}

export function assertCoverage(spans: Span[], height: number, overlap: number): void {
  if (spans.length === 0) throw new Error('沒有產生任何切片');
  if (spans[0][0] !== 0 || spans[spans.length - 1][1] !== height) {
    throw new Error('切片未完整覆蓋原圖');
  }
  for (let i = 1; i < spans.length; i++) {
    if (spans[i][0] !== spans[i - 1][1] - overlap) {
      throw new Error(`切片重疊不等於 ${overlap}px`);
    }
  }
}
