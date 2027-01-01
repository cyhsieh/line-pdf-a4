# LINE 長截圖 → A4 好讀版 PDF

把 LINE 對話截圖切成多片，排成 A4 雙欄的圖片版 PDF。
**純前端工具：所有處理都在瀏覽器完成，圖片不會上傳、也不會被儲存。**

- 線上使用：<https://cyhsieh.github.io/line-pdf-a4/>
- 原始碼：<https://github.com/cyhsieh/line-pdf-a4>

## 功能

- 一次可選多張截圖，可拖曳排序、上移／下移、移除。手機可到相簿長按截圖「複製」，再長按頁面上的貼上框貼上；電腦可直接按 Ctrl／⌘ + V 或拖放。
- 依原圖寬度切片（相鄰切片重疊 120px），下刀點優先落在空白背景列，避免文字被腰斬。
- 每頁 A4 左右並排 2 片，由左至右、再翻下一頁；左上標示 `P{頁}-{欄}`、`圖{序} {片}/{總片}`。
- 頁尾有頁碼與「閱讀順序：由左至右，再翻下一頁」提示。
- 無損 PNG 嵌入，文字清晰；輸出檔名為 `LINE對話_A4好讀版_YYYYMMDD-HHmmss.pdf`（含時分秒）。
- 產生後自動下載，頁面保留「下載 PDF」按鈕。

排版參數與 `line-summary-pdf` skill 的 `make_a4_image_pdf.py` 相同：

| 項目 | 值 |
|---|---|
| 紙張 | A4 210 × 297 mm |
| 欄數 | 2 欄 |
| 邊距 | 左右 9mm、上 11mm、下 13mm |
| 欄間距 | 5mm |
| 切片重疊 | 120px |
| 切片高度上限 | 寬 × 2.6（且不超過可用版面上限） |
| 標籤列高 | 4.2mm |

## 隱私與安全

- 圖片只在瀏覽器記憶體中處理，沒有後端、沒有上傳請求、沒有分析或追蹤腳本。
- 透過 CSP（`default-src 'self'`）限制只能載入本站資源；第三方腳本無法注入。
- 原始截圖不會被寫入任何儲存空間；PDF 直接以下載 Blob 產生在使用者裝置。
- 原始圖片的 EXIF／中繼資料不會被帶入輸出的 PDF。

## 開發

需求：Node.js 20 以上。

```bash
npm install
npm run dev       # 本機開發
npm run build     # 型別檢查 + 產生靜態檔到 docs/
npm run preview   # 預覽 build 結果
```

### 字型子集

專案只提交子集字型，不提交完整的 Noto Sans TC（約 7MB）。重建方式：

```bash
bash scripts/build-fonts.sh \
  /path/to/NotoSansTC-w400.ttf \
  /path/to/NotoSansTC-w500.ttf
```

- `public/fonts/NotoSansTC-subset.ttf`：PDF 標籤用（約 12KB），只含固定字元。
- `src/assets/NotoSansTC-ui.ttf`：介面文字用（約 120KB），只含畫面出現的字元。

字型授權：SIL Open Font License 1.1，見 [`public/fonts/OFL.txt`](public/fonts/OFL.txt)。

## 部署到 GitHub Pages

`docs/` 是 build 產物並提交在 repo 中；GitHub Pages 設定為：

- Source：`Deploy from a branch`
- Branch：`main`、資料夾：`/docs`

改版流程：`npm run build` → commit `docs/` → push `main`。

## 已知限制

- 圖片在瀏覽器內處理，低階手機一次處理多張超長截圖可能較慢或記憶體不足；建議分批處理。
- 依賴瀏覽器支援 `createImageBitmap`／Canvas；建議使用新版 Chrome、Safari、Edge。
- HEIC 是否能讀取取決於瀏覽器；iPhone 可先存成 PNG／JPG 或直接由相簿選取（Safari 會轉檔）。
- 純前端沒有 LINE Bot 介面、歷史紀錄或文字摘要功能。
