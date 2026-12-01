#!/usr/bin/env bash
# Temporary, for finding the sound bug after dictation on the iPad: older versions of the app,
# each at /exam-reader/test-N/, next to the regular app (which is not changed).
# Each one is built from its own commit, without a service worker, with a small yellow label.
set -euo pipefail
OUT="$(cd "$1" && pwd)"
TESTS=(
  "e797111|1: התחלה – קול מובנה בלבד, בלי סרטון שמירת מסך"
  "60bd946|2: לפני Azure – קול מובנה, עם סרטון שמירת מסך"
  "64fba40|3: אחרי Azure – קבצי קול שמורים"
  "28b6785|4: סוף אוקטובר – הקלטות מוגנות, מסך פתיחה"
  "249b098|5: 30.11 לפני תיקוני השמע – עצירה/המשך, 5 מהירויות"
  "507f6dc|6: הגרסה הנוכחית (לבדיקת השוואה)"
)
n=0
for t in "${TESTS[@]}"; do
  n=$((n + 1))
  sha="${t%%|*}"
  label="${t#*|}"
  dir="$(mktemp -d)"
  echo "::group::test-$n ($sha)"
  git worktree add --detach "$dir" "$sha"
  (
    cd "$dir"
    npm ci --no-audit --no-fund --loglevel=error
    npx vite build --base="/exam-reader/test-$n/" --outDir "$OUT/test-$n" --emptyOutDir --logLevel warn
  )
  # No service worker: the test must not install itself or touch the regular app.
  rm -f "$OUT/test-$n/sw.js" "$OUT/test-$n/registerSW.js" "$OUT/test-$n/sw-guard.js" "$OUT/test-$n/version.json" "$OUT/test-$n"/workbox-*.js
  sed -i 's#<script id="vite-plugin-pwa:register-sw"[^>]*></script>##' "$OUT/test-$n/index.html"
  sed -i "s#</body>#<div style=\"position:fixed;left:0;bottom:0;z-index:99999;background:\#ffd23f;color:\#000;font:13px sans-serif;padding:2px 8px;pointer-events:none\">test-$n · $sha · $label</div></body>#" "$OUT/test-$n/index.html"
  git worktree remove --force "$dir"
  echo "::endgroup::"
done
