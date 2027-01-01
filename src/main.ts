import './style.css';
import { processImages } from './core/image';
import { buildPdf, loadFontBytes } from './core/pdf';

interface Item {
  id: number;
  file: File;
  url: string;
  width: number | null;
  height: number | null;
}

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
};

const fileInput = $<HTMLInputElement>('fileInput');
const drop = $<HTMLDivElement>('drop');
const listArea = $<HTMLDivElement>('listArea');
const fileList = $<HTMLOListElement>('fileList');
const countBadge = $<HTMLSpanElement>('countBadge');
const clearBtn = $<HTMLButtonElement>('clearBtn');
const addMoreBtn = $<HTMLButtonElement>('addMoreBtn');
const pasteBtn = $<HTMLButtonElement>('pasteBtn');
const pasteBtn2 = $<HTMLButtonElement>('pasteBtn2');
const goBtn = $<HTMLButtonElement>('goBtn');
const progress = $<HTMLDivElement>('progress');
const progressText = $<HTMLSpanElement>('progressText');
const progressPct = $<HTMLSpanElement>('progressPct');
const progressBar = $<HTMLDivElement>('progressBar');
const errorBox = $<HTMLDivElement>('error');
const pasteFallback = $<HTMLDivElement>('pasteFallback');
const pasteZone = $<HTMLDivElement>('pasteZone');
const result = $<HTMLElement>('result');
const resultMeta = $<HTMLParagraphElement>('resultMeta');
const downloadLink = $<HTMLAnchorElement>('downloadLink');
const againBtn = $<HTMLButtonElement>('againBtn');

let items: Item[] = [];
let nextId = 1;
let busy = false;
let resultUrl: string | null = null;
let lastDownloadName = 'LINE對話_A4好讀版.pdf';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function showError(msg: string | null): void {
  if (!msg) {
    errorBox.hidden = true;
    errorBox.textContent = '';
    return;
  }
  errorBox.hidden = false;
  errorBox.textContent = msg;
}

function setProgress(show: boolean, text = '', fraction = 0): void {
  progress.hidden = !show;
  if (!show) return;
  const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  progressText.textContent = text;
  progressPct.textContent = `${pct}%`;
  progressBar.style.width = `${pct}%`;
}

function setBusy(b: boolean): void {
  busy = b;
  goBtn.disabled = b;
  clearBtn.disabled = b;
  fileInput.disabled = b;
  drop.style.pointerEvents = b ? 'none' : '';
}

function clearResult(): void {
  result.hidden = true;
  if (resultUrl) {
    URL.revokeObjectURL(resultUrl);
    resultUrl = null;
  }
  downloadLink.removeAttribute('href');
}

function renderList(): void {
  const has = items.length > 0;
  listArea.hidden = !has;
  drop.hidden = has;
  countBadge.textContent = String(items.length);
  fileList.innerHTML = '';
  items.forEach((it, idx) => {
    const li = document.createElement('li');
    li.className = 'file-item';
    const dim = it.width && it.height ? `${it.width} × ${it.height} px` : '讀取尺寸中…';
    li.innerHTML = `
      <img class="thumb" alt="" loading="lazy" />
      <div class="file-info">
        <p class="file-name"></p>
        <p class="file-dim">${escapeHtml(dim)}</p>
      </div>
      <div class="list-order">
        <button type="button" data-act="up" aria-label="上移" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" data-act="down" aria-label="下移" ${idx === items.length - 1 ? 'disabled' : ''}>↓</button>
      </div>
      <button type="button" class="remove" data-act="remove" aria-label="移除">✕</button>
    `;
    const img = li.querySelector('img')!;
    img.src = it.url;
    img.alt = it.file.name || `截圖 ${idx + 1}`;
    li.querySelector('.file-name')!.textContent = it.file.name || `截圖 ${idx + 1}`;
    li.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('button');
      if (!btn || busy) return;
      const act = btn.dataset.act;
      if (act === 'remove') removeItem(idx);
      else if (act === 'up' && idx > 0) moveItem(idx, idx - 1);
      else if (act === 'down' && idx < items.length - 1) moveItem(idx, idx + 1);
    });
    fileList.appendChild(li);
  });
}

function addFiles(list: FileList | File[]): void {
  const incoming = Array.from(list).filter(
    (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(f.name),
  );
  if (incoming.length === 0) {
    showError('沒有可用的圖片檔，請選擇 PNG 或 JPG 截圖。');
    return;
  }
  showError(null);
  clearResult();
  if (items.length + incoming.length > 30) {
    showError('一次最多 30 張截圖，請分批處理。');
    return;
  }
  for (const file of incoming) {
    const it: Item = { id: nextId++, file, url: URL.createObjectURL(file), width: null, height: null };
    items.push(it);
    const probe = new Image();
    probe.onload = () => {
      it.width = probe.naturalWidth;
      it.height = probe.naturalHeight;
      if (!busy) renderList();
    };
    probe.src = it.url;
  }
  renderList();
}

function removeItem(idx: number): void {
  const [it] = items.splice(idx, 1);
  if (it) URL.revokeObjectURL(it.url);
  if (items.length === 0) clearResult();
  renderList();
}

function moveItem(from: number, to: number): void {
  if (to < 0 || to >= items.length) return;
  const [it] = items.splice(from, 1);
  items.splice(to, 0, it);
  clearResult();
  renderList();
}

function clearAll(): void {
  if (busy) return;
  for (const it of items) URL.revokeObjectURL(it.url);
  items = [];
  fileInput.value = '';
  showError(null);
  clearResult();
  setProgress(false);
  renderList();
}

function makePastedFile(blob: Blob, index: number, fallbackType = 'image/png'): File {
  const rawType = (blob.type || fallbackType).split(';')[0].trim().toLowerCase();
  const mime = rawType.startsWith('image/') ? rawType : fallbackType;
  const ext = (mime.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '') || 'png';
  const name = index <= 1 ? `貼上的截圖.${ext}` : `貼上的截圖-${index}.${ext}`;
  return new File([blob], name, { type: mime });
}

function filesFromClipboardData(dt: DataTransfer | null): File[] {
  const out: File[] = [];
  if (!dt) return out;
  // Safari exposes pasted images via clipboardData.items (sometimes files is empty).
  if (dt.items) {
    for (const item of Array.from(dt.items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) out.push(makePastedFile(f, out.length + 1, item.type));
      }
    }
  }
  if (out.length === 0 && dt.files) {
    for (const f of Array.from(dt.files)) {
      if (f.type.startsWith('image/')) out.push(makePastedFile(f, out.length + 1, f.type));
    }
  }
  return out;
}

async function blobFromDataUrlOrBlobUrl(src: string): Promise<Blob | null> {
  if (!/^(data:image\/|blob:)/i.test(src)) return null;
  try {
    const res = await fetch(src);
    const blob = await res.blob();
    return blob.type.startsWith('image/') ? blob : null;
  } catch {
    return null;
  }
}

function revealPasteFallback(): void {
  pasteFallback.hidden = false;
}

function acceptPastedFiles(files: File[]): void {
  pasteZone.innerHTML = '';
  showError(null);
  pasteFallback.hidden = true;
  addFiles(files);
}

async function pasteFromClipboard(): Promise<void> {
  if (busy) return;
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.read !== 'function') {
    showError('這個瀏覽器不支援「貼上截圖」，請改用「選擇截圖（可多選）」從相簿選取。');
    revealPasteFallback();
    return;
  }
  try {
    const clipboardItems = await clipboard.read();
    const files: File[] = [];
    const foundTypes: string[] = [];
    const notes: string[] = [];

    for (const item of clipboardItems) {
      foundTypes.push(...item.types);
      const imageTypes = item.types.filter((t) => t.startsWith('image/'));
      if (imageTypes.length > 0) {
        const preferred = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].find((t) =>
          imageTypes.includes(t),
        );
        const type = preferred ?? imageTypes[0];
        try {
          const blob = await item.getType(type);
          if (blob.size > 0) files.push(makePastedFile(blob, files.length + 1, type));
        } catch {
          notes.push(`${type} 讀取失敗`);
        }
      }
      if (files.length === 0 && item.types.includes('text/html')) {
        try {
          const html = await (await item.getType('text/html')).text();
          const doc = new DOMParser().parseFromString(html, 'text/html');
          for (const img of Array.from(doc.querySelectorAll('img'))) {
            const src = img.getAttribute('src') || '';
            const blob = await blobFromDataUrlOrBlobUrl(src);
            if (blob) files.push(makePastedFile(blob, files.length + 1));
            else if (src && !src.startsWith('data:')) notes.push('圖片是外部連結，無法讀取');
          }
        } catch {
          notes.push('text/html 讀取失敗');
        }
      }
      if (files.length === 0) {
        for (const t of ['text/uri-list', 'text/plain']) {
          if (!item.types.includes(t)) continue;
          try {
            const text = (await (await item.getType(t)).text()).trim();
            for (const token of text.split(/\s+/)) {
              if (/^data:image\//i.test(token)) {
                const blob = await blobFromDataUrlOrBlobUrl(token);
                if (blob) files.push(makePastedFile(blob, files.length + 1));
              }
            }
          } catch {
            /* ignore */
          }
        }
      }
    }

    if (files.length > 0) {
      acceptPastedFiles(files);
      return;
    }

    const uniqueTypes = Array.from(new Set(foundTypes));
    let detail = '';
    if (clipboardItems.length === 0) detail = '剪貼簿目前是空的';
    else if (uniqueTypes.length > 0) detail = `讀到的格式：${uniqueTypes.join('、')}`;
    if (notes.length > 0) detail += `${detail ? '；' : ''}${Array.from(new Set(notes)).join('；')}`;
    showError(
      `剪貼簿裡沒有可讀取的圖片${detail ? `（${detail}）` : ''}。請確認已從相簿長按截圖「複製」，或改用下方「長按貼上」。`,
    );
    revealPasteFallback();
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError') {
      showError('沒有取得貼上權限。請在瀏覽器跳出的提示按「允許貼上」，或改用下方「長按貼上」／「選擇截圖（可多選）」。');
    } else {
      showError('無法讀取剪貼簿，請改用下方「長按貼上」或「選擇截圖（可多選）」。');
    }
    revealPasteFallback();
  }
}

let processingPasteZone = false;

async function processPasteZoneImages(): Promise<void> {
  if (processingPasteZone) return;
  const imgs = Array.from(pasteZone.querySelectorAll('img'));
  if (imgs.length === 0) return;
  processingPasteZone = true;
  try {
    const files: File[] = [];
    for (const img of imgs) {
      const src = img.getAttribute('src') || img.src || '';
      const blob = await blobFromDataUrlOrBlobUrl(src);
      if (blob) files.push(makePastedFile(blob, files.length + 1));
    }
    pasteZone.innerHTML = '';
    if (files.length > 0) acceptPastedFiles(files);
    else showError('無法讀取長按貼上的圖片，請改用「選擇截圖（可多選）」從相簿選取。');
  } finally {
    processingPasteZone = false;
  }
}

function yyyymmdd(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120);
}

async function generate(): Promise<void> {
  if (busy || items.length === 0) return;
  setBusy(true);
  showError(null);
  clearResult();
  setProgress(true, '準備中…', 0);

  try {
    const files = items.map((it) => it.file);
    const t0 = performance.now();
    const processed = await processImages(files, {
      onProgress: (msg, frac) => setProgress(true, msg, frac * 0.8),
    });

    setProgress(true, '排版 A4 頁面…', 0.85);
    const fontBytes = await loadFontBytes();
    setProgress(true, '產生 PDF…', 0.92);
    const baseName = `LINE對話_A4好讀版_${yyyymmdd()}`;
    const title = `${baseName}.pdf`;
    const { bytes, pages } = await buildPdf(processed.slices, fontBytes, title);
    setProgress(true, '完成', 1);

    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    resultUrl = url;
    lastDownloadName = safeFileName(title);
    downloadLink.href = url;
    downloadLink.download = lastDownloadName;
    resultMeta.textContent = `${items.length} 張圖 → ${pages} 頁 A4（${processed.slices.length} 片）· ${formatBytes(blob.size)} · ${lastDownloadName}`;
    result.hidden = false;
    setProgress(false);

    (window as unknown as Record<string, unknown>).__LINE_PDF_STATS__ = {
      images: processed.stats.map((s) => ({ w: s.width, h: s.height, spans: s.spans })),
      pages,
      slices: processed.slices.length,
      bytes: bytes.length,
      ms: Math.round(performance.now() - t0),
    };

    result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    // Try an automatic download; the visible button remains as fallback.
    try {
      downloadLink.click();
    } catch {
      /* ignore */
    }
  } catch (err) {
    console.error(err);
    const msg = err instanceof Error ? err.message : '產生 PDF 時發生錯誤';
    showError(`產生失敗：${msg}`);
    setProgress(false);
  } finally {
    setBusy(false);
  }
}

fileInput.addEventListener('change', () => {
  if (fileInput.files) addFiles(fileInput.files);
  fileInput.value = '';
});

clearBtn.addEventListener('click', clearAll);
addMoreBtn.addEventListener('click', () => {
  if (!busy) fileInput.click();
});
const supportsClipboardRead =
  typeof navigator.clipboard?.read === 'function' && typeof ClipboardItem === 'function';
for (const btn of [pasteBtn, pasteBtn2]) {
  btn.hidden = !supportsClipboardRead;
  btn.addEventListener('click', () => void pasteFromClipboard());
}
goBtn.addEventListener('click', () => void generate());
againBtn.addEventListener('click', () => {
  if (busy) return;
  clearAll();
  fileInput.click();
});

drop.addEventListener('click', (ev) => {
  if (busy) return;
  const target = ev.target as HTMLElement;
  if (target.closest('label, button, input')) return;
  fileInput.click();
});
drop.addEventListener('keydown', (ev) => {
  if ((ev.key === 'Enter' || ev.key === ' ') && !busy) {
    ev.preventDefault();
    fileInput.click();
  }
});

for (const evt of ['dragenter', 'dragover']) {
  drop.addEventListener(evt, (ev) => {
    ev.preventDefault();
    if (!busy) drop.classList.add('dragover');
  });
}
for (const evt of ['dragleave', 'drop']) {
  drop.addEventListener(evt, (ev) => {
    ev.preventDefault();
    drop.classList.remove('dragover');
  });
}

// Page-wide drag & drop so users can add more images after the drop zone collapses.
document.addEventListener('dragover', (ev) => {
  if (!busy) ev.preventDefault();
});
document.addEventListener('drop', (ev) => {
  if (busy) return;
  const files = (ev as DragEvent).dataTransfer?.files;
  if (!files || files.length === 0) return;
  ev.preventDefault();
  drop.classList.remove('dragover');
  addFiles(files);
});

document.addEventListener('paste', (ev) => {
  if (busy) return;
  const target = ev.target as HTMLElement | null;
  if (target && typeof target.closest === 'function' && target.closest('#pasteZone')) return;
  const files = filesFromClipboardData(ev.clipboardData);
  if (files.length > 0) {
    ev.preventDefault();
    acceptPastedFiles(files);
  }
});

// iOS Safari fallback: long-press in this editable box and choose the system "Paste" action.
// WebKit sometimes only exposes pasted images after insertion as <img src="data:...">.
pasteZone.addEventListener('paste', (ev) => {
  if (busy) return;
  const files = filesFromClipboardData(ev.clipboardData);
  if (files.length > 0) {
    ev.preventDefault();
    ev.stopPropagation();
    acceptPastedFiles(files);
    return;
  }
  setTimeout(() => void processPasteZoneImages(), 120);
});
pasteZone.addEventListener('input', () => {
  if (busy) return;
  setTimeout(() => void processPasteZoneImages(), 150);
});

window.addEventListener('beforeunload', () => {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
});
