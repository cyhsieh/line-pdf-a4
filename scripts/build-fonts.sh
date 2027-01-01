#!/usr/bin/env bash
# Rebuild the tiny font subsets used by the app.
# Usage: bash scripts/build-fonts.sh <NotoSansTC-w400.ttf> <NotoSansTC-w500.ttf>
set -euo pipefail
W400="${1:-}"
W500="${2:-}"
if [[ -z "$W400" || -z "$W500" ]]; then
  echo "usage: $0 <NotoSansTC-w400.ttf> <NotoSansTC-w500.ttf>" >&2
  exit 1
fi
cd "$(dirname "$0")/.."

# 1) PDF labels: only fixed glyphs used by P#-#, 圖#, #/#, and the reading hint.
python3 -m fontTools.subset "$W500" \
  --text="P0123456789- 圖/閱讀順序：由左至右，再翻下一頁" \
  --output-file=public/fonts/NotoSansTC-subset.ttf \
  --layout-features='*' --no-hinting

# 2) UI text: all characters used in index.html and src/**.ts (+ basic ASCII).
python3 - <<'PY'
from pathlib import Path
chars = set()
for p in [Path('index.html'), *Path('src').rglob('*.ts')]:
    chars.update(p.read_text())
chars.update('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz .,:;!?()[]{}<>+-=/%#&@*"' + '，。：；！？、（）「」『』…—→↑↓✕＋')
text = ''.join(sorted(c for c in chars if c.isprintable() and c not in '\n\r\t'))
Path('src/assets/NotoSansTC-ui-chars.txt').write_text(text)
PY
python3 -m fontTools.subset "$W400" \
  --text-file=src/assets/NotoSansTC-ui-chars.txt \
  --output-file=src/assets/NotoSansTC-ui.ttf \
  --layout-features='*' --no-hinting
rm -f src/assets/NotoSansTC-ui-chars.txt
echo "fonts rebuilt."
