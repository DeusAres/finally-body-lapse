#!/bin/sh
# Copy of the app for a claude.ai artifact, in the folder given: a way to try a change on the phone before it is online.
# Same files, minus what belongs to a site of its own: our CSP (claude.ai sets its own, as strict on other hosts, and ours would
# block the scripts it adds), the manifest and the offline copy.
set -eu
out=${1:?folder}
cd "$(dirname "$0")/.."
mkdir -p "$out"
cp -r app.js style.css lib vendor icons "$out"/
grep -v -e 'Content-Security-Policy' -e 'rel="manifest"' index.html > "$out/index.html"
