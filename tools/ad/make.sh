#!/usr/bin/env bash
# Makes the Maison Hardman advert (tools/ad/ad.mp4, 1920x1080, about 90 s) from the real configurator.
# Needs: npm run build first, Playwright's Chromium, ffmpeg, Python 3 with numpy + scipy. Takes about 8 minutes:
# the page runs 5x slower while it is filmed (K), so the film is smooth; the music is synthesised (music.py).
set -euo pipefail
cd "$(dirname "$0")"
(cd ../.. && npx vite preview --port 4173 --strictPort > /dev/null 2>&1 &) ; sleep 4
K=${K:-5} node ad.cjs http://localhost:4173/
python3 -I build.py
python3 -I music.py "$(cat dur.txt)" music.wav
ffmpeg -v error -y -f concat -safe 0 -i list.txt -i music.wav -vf "fps=30,format=yuv420p" \
  -c:v libx264 -preset slow -crf 18 -c:a aac -b:a 192k -shortest -movflags +faststart ad.mp4
echo "tools/ad/ad.mp4"
