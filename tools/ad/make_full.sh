#!/usr/bin/env bash
# Makes the long Maison Hardman film (tools/ad/ad_full.mp4, 1920x1080, about 4 minutes): every step of the configurator
# (cloth, jacket, buttons, vents, shirt & tie, trousers, waistcoat, models, the garment, size, review, a phone), driven
# live by full.cjs, captions in the site's own type. Needs: npm run build first, Playwright's Chromium, ffmpeg,
# Python 3 with numpy + scipy, and a connection for the site's Google Fonts. Takes about 30 minutes (K=5).
set -euo pipefail
cd "$(dirname "$0")"
(cd ../.. && npx vite preview --port 4173 --strictPort > /dev/null 2>&1 &) ; sleep 4
K=${K:-5} node full.cjs http://localhost:4173/
python3 -I build.py
python3 -I music.py "$(cat dur.txt)" music.wav
ffmpeg -v error -y -f concat -safe 0 -i list.txt -i music.wav -vf "fps=30,format=yuv420p" \
  -c:v libx264 -preset slow -crf 20 -c:a aac -b:a 192k -shortest -movflags +faststart ad_full.mp4
echo "tools/ad/ad_full.mp4"
