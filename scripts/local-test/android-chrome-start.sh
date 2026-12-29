#!/bin/sh
# Starts the device probe in the emulator's real Chrome, getting past Chrome's first-run screen. Used by real-devices.yml.
# usage: android-chrome-start.sh <result-json> <screenshot.png>
OUT="$1"; SHOT="$2"; RUNNER_TEMP="${RUNNER_TEMP:-/tmp}"
node scripts/local-test/device-probe.js serve 8899 "$OUT" &
sleep 2
adb reverse tcp:8899 tcp:8899 || true  # so the page is http://localhost = a secure context (camera and crypto need one)
adb shell pm grant com.android.chrome android.permission.CAMERA || true
adb shell pm grant com.android.chrome android.permission.RECORD_AUDIO || true
# skip first-run where this build honours it
adb shell "echo '_ --disable-fre --no-first-run --no-default-browser-check --use-fake-ui-for-media-stream' > /data/local/tmp/chrome-command-line" || true
adb shell am set-debug-app --persistent com.android.chrome || true
adb shell am force-stop com.android.chrome
adb shell "am start -a android.intent.action.VIEW -d http://localhost:8899/probe com.android.chrome"
# fallback: tap "Use without an account" / "No thanks" if a first-run screen is still showing
for i in 1 2 3 4 5 6; do
  sleep 5
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml "$RUNNER_TEMP/ui.xml" >/dev/null 2>&1
  for label in "Use without an account" "No thanks" "Got it" "Accept &amp; continue" "Accept and continue" "Next" "No, thanks" "Allow"; do
    B=$(grep -o "text=\"$label\"[^>]*bounds=\"\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]\"" "$RUNNER_TEMP/ui.xml" | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]*' | tr '\n' ' ')
    if [ -n "$B" ]; then set -- $B; X=$((($1+$3)/2)); Y=$((($2+$4)/2)); echo "tapping '$label' at $X,$Y"; adb shell input tap $X $Y; sleep 2; TAPPED=1; fi
  done
  if [ -n "$TAPPED" ]; then # first-run screen cleared: Chrome forgot the page, open it again
    adb shell "am start -a android.intent.action.VIEW -d http://localhost:8899/probe com.android.chrome"; TAPPED=""; sleep 3
  fi
  [ -f "$OUT" ] && break
done
for i in $(seq 1 40); do [ -f "$OUT" ] && break; sleep 5; done
adb exec-out screencap -p > "$SHOT" || true
cat "$OUT" 2>/dev/null || echo "no report"
