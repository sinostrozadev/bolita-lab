#!/usr/bin/env bash
# Verifica el sonido de un clip sin oírlo: espectrograma + forma de onda (PNG), silencios, picos/saturación
# y, si existe salida/demo/sonido-<nombre>.csv (registro del sintetizador), notas fuera de la pentatónica y densidad de golpes.
# Uso: production/analizar_sonido.sh salida/demo/<nombre>.mp4
set -u
cd "$(dirname "$0")/.."
FFMPEG="${FFMPEG:-/home/santiago/projects/yt_gpt/cepillo-activo/.tools/ffmpeg-7.0.2-amd64-static/ffmpeg}"
V="$1"; D="$(dirname "$V")"; N="$(basename "$V" .mp4)"; R="$D/sonido-$N.txt"
"$FFMPEG" -hide_banner -loglevel error -y -i "$V" -lavfi "showspectrumpic=s=1280x512:legend=1:scale=log:stop=8000" "$D/espectro-$N.png"
"$FFMPEG" -hide_banner -loglevel error -y -i "$V" -lavfi "showwavespic=s=1280x240:split_channels=0:colors=0x4fc3f7" "$D/onda-$N.png"
{
  echo "== $N"
  "$FFMPEG" -hide_banner -nostats -i "$V" -af "silencedetect=n=-45dB:d=0.7" -f null - 2>&1 | grep -oE "silence_(start|end): [0-9.]+( \| silence_duration: [0-9.]+)?" | head -20 | sed 's/^/silencio: /'
  "$FFMPEG" -hide_banner -nostats -i "$V" -af "astats=measure_perchannel=none" -f null - 2>&1 \
    | grep -E "Overall|Peak level dB|RMS level dB|Flat factor|Peak count" | sed 's/^\[.*\] //'
  "$FFMPEG" -hide_banner -nostats -i "$V" -af "ebur128=peak=true" -f null - 2>&1 | grep -A12 "Summary" | grep -E "I:|LRA:|Peak:|True peak" | sed 's/^ */ebur128 /'
  [ -f "$D/sonido-$N.csv" ] && python3 production/notas_sonido.py "$D/sonido-$N.csv"
} > "$R" 2>&1
cat "$R"
