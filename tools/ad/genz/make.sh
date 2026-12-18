#!/usr/bin/env bash
# Makes the Gen Z advert (tools/ad/genz/genz.mp4, 1080x1920 for TikTok / Reels / Shorts, about 54 s) from the real
# configurator. Needs: npm install, Playwright's Chromium, ffmpeg, Python 3 with numpy, scipy and Pillow, the Inter
# fonts (fonts-inter). Takes about 15 minutes. The beat is synthesised (music.py), cut on plan.py's grid (edit.py).
set -euo pipefail
cd "$(dirname "$0")"
(cd ../../.. && npm run build >/dev/null && (npx vite preview --port 4173 --strictPort >/dev/null 2>&1 &) && (npx vite --port 5173 --strictPort >/dev/null 2>&1 &)); sleep 6
node stills.cjs http://localhost:5173/          # suit states as cut-outs, from the app's own painter -> st/
K=${K:-4} node clips.cjs http://localhost:4173/ # the turn, the tailoring, the garment, the phone -> clips/
python3 -I music.py music.wav
python3 -I edit.py genz.mp4 music.wav           # SHEET=1 FROM=<beat> TO=<beat> for a contact sheet instead
echo "tools/ad/genz/genz.mp4"
