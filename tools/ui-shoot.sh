#!/bin/sh
# usage: tools/ui-shoot.sh <round-prefix> [screens...]  (dev server on :5107)
P=$1; shift
for s in "$@"; do node tools/shoot.mjs "http://localhost:5107/gallery/ui.html?s=$s&z=2" captures/ui/${P}_$s.full.png 1200 1300 800 2>&1 | grep -v "^$" | head -3
convert captures/ui/${P}_$s.full.png -crop 1280x720+8+58 +repage captures/ui/${P}_$s.png && rm captures/ui/${P}_$s.full.png; done
