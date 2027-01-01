import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { DEFAULT_OPTIONS, mm2pt } from './layout';
import type { SliceInfo } from './image';

export async function loadFontBytes(): Promise<Uint8Array> {
  const res = await fetch('fonts/NotoSansTC-subset.ttf');
  if (!res.ok) throw new Error('無法載入標籤字型');
  return new Uint8Array(await res.arrayBuffer());
}

export async function buildPdf(
  slices: SliceInfo[],
  fontBytes: Uint8Array,
  title: string,
): Promise<{ bytes: Uint8Array; pages: number }> {
  const opts = DEFAULT_OPTIONS;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const noto = await doc.embedFont(fontBytes, { subset: true });
  const helv = await doc.embedFont(StandardFonts.Helvetica);

  const pageW = mm2pt(opts.pageW);
  const pageH = mm2pt(opts.pageH);
  const colW = (opts.pageW - 2 * opts.marginX - (opts.cols - 1) * opts.gap) / opts.cols;
  const maxImgH = opts.pageH - opts.marginTop - opts.marginBottom - opts.labelH;
  const perPage = opts.cols;
  const pages = Math.ceil(slices.length / perPage);

  for (let pi = 0; pi < pages; pi++) {
    const pageSlices = slices.slice(pi * perPage, pi * perPage + perPage);
    const page = doc.addPage([pageW, pageH]);

    for (let ci = 0; ci < pageSlices.length; ci++) {
      const sl = pageSlices[ci];
      const xMm = opts.marginX + ci * (colW + opts.gap);
      const labelTopMm = opts.marginTop;
      const baselineFromTopPt = mm2pt(labelTopMm + 2.9);
      const baselineY = pageH - baselineFromTopPt;
      const tx = mm2pt(xMm);

      const label = `P${pi + 1}-${ci + 1}`;
      const sub = `  圖${sl.imgIdx} ${sl.chunkIdx}/${sl.chunkTotal}`;
      page.drawText(label, {
        x: tx,
        y: baselineY,
        size: 6.8,
        font: noto,
        color: rgb(0.12, 0.36, 0.6),
      });
      page.drawText(sub, {
        x: tx + 22,
        y: baselineY,
        size: 6.2,
        font: noto,
        color: rgb(0.45, 0.49, 0.54),
      });

      let imgHMm = (colW * sl.h) / sl.w;
      let imgWMm: number;
      let xUse = xMm;
      if (imgHMm > maxImgH) {
        imgHMm = maxImgH;
        imgWMm = (imgHMm * sl.w) / sl.h;
        xUse = xMm + (colW - imgWMm) / 2;
      } else {
        imgWMm = colW;
      }

      const rectX = mm2pt(xUse);
      const rectTopMm = labelTopMm + opts.labelH;
      const rectW = mm2pt(imgWMm);
      const rectH = mm2pt(imgHMm);
      const rectY = pageH - mm2pt(rectTopMm + imgHMm);

      const pngImage = await doc.embedPng(sl.png);
      page.drawImage(pngImage, { x: rectX, y: rectY, width: rectW, height: rectH });
      page.drawRectangle({
        x: rectX,
        y: rectY,
        width: rectW,
        height: rectH,
        borderColor: rgb(0.82, 0.85, 0.88),
        borderWidth: 0.4,
      });
    }

    const foot = `${pi + 1} / ${pages}`;
    const footSize = 7.5;
    const footW = helv.widthOfTextAtSize(foot, footSize);
    page.drawText(foot, {
      x: pageW / 2 - footW / 2,
      y: mm2pt(6.5),
      size: footSize,
      font: helv,
      color: rgb(0.55, 0.58, 0.62),
    });

    const hint = '閱讀順序：由左至右，再翻下一頁';
    const hintSize = 6.5;
    const hintW = hint.length * hintSize;
    page.drawText(hint, {
      x: pageW / 2 - hintW / 2,
      y: mm2pt(3.2),
      size: hintSize,
      font: noto,
      color: rgb(0.62, 0.65, 0.69),
    });
  }

  doc.setTitle(title);
  doc.setCreator('line-pdf-a4');
  doc.setProducer('pdf-lib');
  doc.setSubject('LINE 長截圖 A4 雙欄圖片版');

  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, pages };
}
