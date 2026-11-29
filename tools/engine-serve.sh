#!/bin/sh
# (Re)start the engine probe server (no HMR/watch) on :5101 so code edits are picked up and other agents' edits can't reload pages mid-probe.
pkill -f "vite --config tools/engine-vite.config.mjs" ; pkill -f "vite --port 5101"
cd "$(dirname "$0")/.." && (npx vite --config tools/engine-vite.config.mjs --port 5101 --strictPort > /tmp/engine-vite.log 2>&1 &)
sleep 5
