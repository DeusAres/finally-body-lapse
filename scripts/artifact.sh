#!/bin/sh
# Copy of the app for a claude.ai artifact, in the folder given: the quick way to try a change on the phone.
# Same files, minus our CSP: claude.ai sets its own (as strict on other hosts) and ours would block the scripts it adds.
set -eu
out=${1:?folder}
cd "$(dirname "$0")/.."
mkdir -p "$out"
cp -r app.js style.css lib vendor "$out"/
grep -v 'Content-Security-Policy' index.html > "$out/index.html"
