import { computeMetrics, computeSpans, findRunsFromBlank, assertCoverage } from './layout';
import { DEFAULT_OPTIONS, type Metrics, type Run, type Span } from './layout';

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

export async function decodeImageFile(file: File | Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
      } as ImageBitmapOptions);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // fall through to <img> fallback
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) throw new Error('無法讀取圖片尺寸');
    return {
      source: img,
      width,
      height,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas === 'function' && 'convertToBlob' in OffscreenCanvas.prototype) {
    return new OffscreenCanvas(width, height);
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function get2d(canvas: AnyCanvas): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) throw new Error('瀏覽器不支援 Canvas 2D');
  return ctx;
}

const BAND_H = 2048;
const EDGE_PX = 60;
const BG_THRESHOLD = 22.0;

/**
 * Port of Python find_bg_runs(): detect horizontal rows that look like
 * uniform LINE wallpaper/background, processing the image in bands to
 * avoid allocating a giant tall canvas (important on iOS Safari).
 */
export async function detectBlankRuns(
  img: DecodedImage,
  onBand?: (done: number, total: number) => void,
): Promise<Run[]> {
  const W = img.width;
  const H = img.height;
  const blank = new Uint8Array(H);
  const edgeCount = Math.min(EDGE_PX, W);
  const nEdge = edgeCount * 2; // np.concatenate([arr[:, :60], arr[:, -60:]])
  const bandH = Math.min(BAND_H, H);
  const canvas = makeCanvas(W, bandH);
  const ctx = get2d(canvas);
  const histR = new Int32Array(256);
  const histG = new Int32Array(256);
  const histB = new Int32Array(256);
  const half = Math.floor(nEdge / 2);
  const even = nEdge % 2 === 0;

  const medianFromHist = (hist: Int32Array): { lo: number; hi: number } => {
    let acc = 0;
    let lo = 0;
    let hi = 0;
    let foundLo = false;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (!foundLo && acc > half - 1) {
        lo = v;
        foundLo = true;
      }
      if (acc > half) {
        hi = v;
        break;
      }
    }
    return { lo, hi };
  };

  let y0 = 0;
  while (y0 < H) {
    const h = Math.min(bandH, H - y0);
    if (canvas.height !== h) canvas.height = h;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, h);
    ctx.drawImage(img.source, 0, y0, W, h, 0, 0, W, h);
    const data = ctx.getImageData(0, 0, W, h).data;

    for (let row = 0; row < h; row++) {
      histR.fill(0);
      histG.fill(0);
      histB.fill(0);
      const rowBase = row * W * 4;
      for (let k = 0; k < edgeCount; k++) {
        const iL = rowBase + k * 4;
        histR[data[iL]]++;
        histG[data[iL + 1]]++;
        histB[data[iL + 2]]++;
        const iR = rowBase + (W - edgeCount + k) * 4;
        histR[data[iR]]++;
        histG[data[iR + 1]]++;
        histB[data[iR + 2]]++;
      }
      const mr = medianFromHist(histR);
      const mg = medianFromHist(histG);
      const mb = medianFromHist(histB);
      const medR = even ? (mr.lo + mr.hi) / 2 : mr.lo;
      const medG = even ? (mg.lo + mg.hi) / 2 : mg.lo;
      const medB = even ? (mb.lo + mb.hi) / 2 : mb.lo;

      let sum = 0;
      for (let x = 0; x < W; x++) {
        const i = rowBase + x * 4;
        sum += Math.abs(data[i] - medR) + Math.abs(data[i + 1] - medG) + Math.abs(data[i + 2] - medB);
      }
      if (sum / W < BG_THRESHOLD) blank[y0 + row] = 1;
    }

    onBand?.(Math.min(y0 + h, H), H);
    y0 += h;
    // Yield so the progress bar can repaint between bands.
    await new Promise((r) => setTimeout(r, 0));
  }

  canvas.width = 0;
  canvas.height = 0;
  return findRunsFromBlank(blank, 4);
}

export interface SliceInfo {
  imgIdx: number;
  imgTotal: number;
  chunkIdx: number;
  chunkTotal: number;
  w: number;
  h: number;
  y0: number;
  y1: number;
  png: Uint8Array;
}

export async function sliceToPng(img: DecodedImage, y0: number, y1: number): Promise<Uint8Array> {
  const W = img.width;
  const h = y1 - y0;
  const canvas = makeCanvas(W, h);
  const ctx = get2d(canvas);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, h);
  ctx.drawImage(img.source, 0, y0, W, h, 0, 0, W, h);

  let blob: Blob;
  if ('convertToBlob' in canvas) {
    blob = await canvas.convertToBlob({ type: 'image/png' });
  } else {
    blob = await new Promise<Blob>((resolve, reject) => {
      (canvas as HTMLCanvasElement).toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG 編碼失敗'))),
        'image/png',
      );
    });
  }
  canvas.width = 0;
  canvas.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
}

export interface ProcessedImage {
  width: number;
  height: number;
  spans: Span[];
  snapped: number;
  cuts: number;
  metrics: Metrics;
}

export interface ProcessOptions {
  overlap?: number;
  onProgress?: (message: string, fraction: number) => void;
}

export async function processImages(
  files: File[],
  opts: ProcessOptions = {},
): Promise<{ slices: SliceInfo[]; stats: ProcessedImage[]; pages: number }> {
  const layout = { ...DEFAULT_OPTIONS, overlap: opts.overlap ?? DEFAULT_OPTIONS.overlap };
  const slices: SliceInfo[] = [];
  const stats: ProcessedImage[] = [];
  const totalFiles = files.length;
  const onProgress = opts.onProgress ?? (() => {});
  let completedUnits = 0;
  const totalUnits = totalFiles * 2; // rough progress units: detect + slice phase per image

  for (let idx = 0; idx < totalFiles; idx++) {
    const file = files[idx];
    onProgress(`讀取圖片 ${idx + 1}/${totalFiles}…`, completedUnits / totalUnits);
    let img: DecodedImage;
    try {
      img = await decodeImageFile(file);
    } catch {
      throw new Error(`無法讀取「${file.name || `第 ${idx + 1} 張`}」，請確認是圖片檔（PNG／JPG）。`);
    }
    try {
      const metrics = computeMetrics(img.width, layout);
      const runs = await detectBlankRuns(img, (done, total) => {
        onProgress(
          `分析圖片 ${idx + 1}/${totalFiles}（${Math.round((done / total) * 100)}%）…`,
          (completedUnits + (done / total) * 0.6) / totalUnits,
        );
      });
      if (runs.length === 0) {
        onProgress(`分析圖片 ${idx + 1}/${totalFiles}…`, (completedUnits + 0.6) / totalUnits);
      }
      const { spans, snapped, cuts } = computeSpans(img.height, metrics, runs, layout);
      assertCoverage(spans, img.height, layout.overlap);
      completedUnits += 0.6;

      for (let ci = 0; ci < spans.length; ci++) {
        const [y0, y1] = spans[ci];
        onProgress(
          `產生切片：圖 ${idx + 1}/${totalFiles} · ${ci + 1}/${spans.length}`,
          (completedUnits + ((ci + 1) / spans.length) * 1.4) / totalUnits,
        );
        const png = await sliceToPng(img, y0, y1);
        slices.push({
          imgIdx: idx + 1,
          imgTotal: totalFiles,
          chunkIdx: ci + 1,
          chunkTotal: spans.length,
          w: img.width,
          h: y1 - y0,
          y0,
          y1,
          png,
        });
      }
      completedUnits += 1.4;
      stats.push({ width: img.width, height: img.height, spans, snapped, cuts, metrics });
    } finally {
      img.close();
    }
  }
  const pages = Math.ceil(slices.length / layout.cols);
  return { slices, stats, pages };
}
