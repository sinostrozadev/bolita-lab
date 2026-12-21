#!/usr/bin/env bash
# Render de prueba de una semilla con Movie Maker, en tramos (cada .avi intermedio < 50 MB y se borra al convertir).
# Uso: production/render.sh <semilla> [h|v] [nombre] ; variables: DESDE_S, HASTA_S, SPEED (1), FPS (30), HOLD_S (4), LUFS (-15)
# h = 960x540 túnel (perfil tunel), v = 540x960 pozo (perfil pozo). PERFIL=… para otro perfil. Para vertical se escribe un override.cfg temporal (no correr dos a la vez).
set -eu
cd "$(dirname "$0")/.."
GODOT="${GODOT:-/home/santiago/projects/yt/lab/godot-batalla/bin/Godot_v4.8-stable_linux.x86_64}"
FFMPEG="${FFMPEG:-/home/santiago/projects/yt_gpt/cepillo-activo/.tools/ffmpeg-7.0.2-amd64-static/ffmpeg}"
FFPROBE="$(dirname "$FFMPEG")/ffprobe"
export MESA_D3D12_DEFAULT_ADAPTER_NAME="${MESA_D3D12_DEFAULT_ADAPTER_NAME:-NVIDIA}"
nframes() { "$FFPROBE" -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "$1"; }
SEED="$1"; ORI="${2:-h}"; NOMBRE="${3:-bolita-paredes-seed$SEED-$ORI}"
SPEED="${SPEED:-1}"; FPS="${FPS:-30}"; HOLD_S="${HOLD_S:-4}"; LUFS="${LUFS:--15}"; OUT="${OUT:-salida/demo}"
if [ "$ORI" = v ]; then PERFIL="${PERFIL:-pozo}"; else PERFIL="${PERFIL:-tunel}"; fi
EXTRA="--perfil=$PERFIL"
# RES=1080x1920 (o 1920x1080): el diseño sigue en 540×960 / 960×540 y Godot lo escala (stretch canvas_items: texto nítido).
if [ "$ORI" = v ] || [ -n "${RES:-}" ]; then
  [ -e override.cfg ] && { echo "ya existe override.cfg"; exit 1; }
  if [ "$ORI" = v ]; then VWD=540; VHD=960; else VWD=960; VHD=540; fi
  { printf '[display]\n\nwindow/size/viewport_width=%s\nwindow/size/viewport_height=%s\n' $VWD $VHD
    [ -n "${RES:-}" ] && printf 'window/size/window_width_override=%s\nwindow/size/window_height_override=%s\n' "${RES%x*}" "${RES#*x}"; } > override.cfg
  trap 'rm -f override.cfg' EXIT
  [ "$ORI" = v ] && EXTRA="$EXTRA --modo=pozo"
fi
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"; TMP="$OUT/tmp-$NOMBRE"; mkdir -p "$TMP"
TPF=$(( SPEED * 60 / FPS ))
[ -n "${OV:-}" ] && EXTRA="$EXTRA --ov=$OV"
TOTAL=$("$GODOT" --headless --path . -s production/sim_cli.gd -- --seed="$SEED" --perfil=$PERFIL ${OV:+--ov=$OV} 2>&1 | grep '^RESULT' | sed 's/.*"ticks":\([0-9]*\).*/\1/')
S0=$(( ${DESDE_S:-0} * 60 ))
END=$TOTAL; [ -n "${HASTA_S:-}" ] && [ $(( HASTA_S * 60 )) -lt "$TOTAL" ] && END=$(( HASTA_S * 60 ))
CHUNK_FRAMES=$(( ${CHUNK_S:-15} * FPS )); CHUNK_TICKS=$(( CHUNK_FRAMES * TPF ))
WARM_TICKS=120; WARM_FRAMES=$(( WARM_TICKS / TPF ))
echo "semilla=$SEED ticks=$TOTAL desde=$S0 hasta=$END ori=$ORI"
export SFX_LOG="$OUT/sonido-$NOMBRE.csv"; rm -f "$SFX_LOG"
export VIEW_LOG="$OUT/numeros-$NOMBRE.csv"; rm -f "$VIEW_LOG"
[ -n "${NUMEROS:-}" ] && EXTRA="$EXTRA --numeros=$NUMEROS"
# cuadros totales (con la pantalla final si el tramo llega al final) repartidos en tramos IGUALES de ≤ 15 s:
# así el último tramo siempre empieza antes del final de la partida y la pantalla final no se recorta.
FTOT=$(( (END - S0) / TPF )); [ "$END" -eq "$TOTAL" ] && FTOT=$(( FTOT + HOLD_S * FPS + FPS / 2 ))
NCH=$(( (FTOT + CHUNK_FRAMES - 1) / CHUNK_FRAMES )); LENF=$(( (FTOT + NCH - 1) / NCH ))
k=0; S=$S0; : > "$TMP/lista.txt"; T0=$(date +%s)
while :; do
  AVI="$TMP/t$k.avi"; MP4="$TMP/t$k.mp4"
  S=$(( S0 + k * LENF * TPF ))
  LEFT=$(( FTOT - k * LENF ))
  [ $LENF -gt $LEFT ] && CF=$LEFT || CF=$LENF
  if [ $S -eq 0 ]; then
    "$GODOT" --path . --write-movie "$AVI" --fixed-fps "$FPS" --quit-after $CF -- --seed="$SEED" --speed="$SPEED" --hold=$HOLD_S --quit-on-end $EXTRA > "$TMP/t$k.log" 2>&1
    VF="null"; AF="anull"
  else
    "$GODOT" --path . --write-movie "$AVI" --fixed-fps "$FPS" --quit-after $(( WARM_FRAMES + CF )) -- --seed="$SEED" --speed="$SPEED" --start-tick=$S --warm-ticks=$WARM_TICKS --intro=$([ $k -eq 0 ] && echo ${INTRO:-0} || echo 0) --hold=$HOLD_S --quit-on-end $EXTRA > "$TMP/t$k.log" 2>&1
    VF="trim=start_frame=$WARM_FRAMES,setpts=PTS-STARTPTS"; AF="atrim=start=$(( WARM_FRAMES / FPS )),asetpts=PTS-STARTPTS"
  fi
  [ -s "$AVI" ] || { echo "falló el tramo $k (ver $TMP/t$k.log)"; exit 1; }
  "$FFMPEG" -hide_banner -loglevel error -y -i "$AVI" -vf "$VF" -af "$AF" -r "$FPS" -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -c:a aac -b:a 160k "$MP4"
  echo "tramo $k: avi $(du -m "$AVI" | cut -f1) MB -> $(nframes "$MP4") cuadros"
  rm -f "$AVI"; echo "file '$MP4'" >> "$TMP/lista.txt"
  k=$(( k + 1 ))
  [ $k -lt $NCH ] || break
done
FINAL="$OUT/$NOMBRE.mp4"
"$FFMPEG" -hide_banner -y -f concat -safe 0 -i "$TMP/lista.txt" -vn -af "loudnorm=I=$LUFS:TP=-2:LRA=11:print_format=json" -f null - 2> "$TMP/ln.txt" || true
read -r MI MTP MLRA MTH MOFF < <(python3 -c 'import json,sys; t=open(sys.argv[1]).read(); j=json.loads(t[t.rindex("{"):t.rindex("}")+1]); print(j["input_i"],j["input_tp"],j["input_lra"],j["input_thresh"],j["target_offset"])' "$TMP/ln.txt")
AFF="loudnorm=I=$LUFS:TP=-2:LRA=11:measured_I=$MI:measured_TP=$MTP:measured_LRA=$MLRA:measured_thresh=$MTH:offset=$MOFF:linear=true,aresample=48000"
"$FFMPEG" -hide_banner -loglevel error -y -f concat -safe 0 -i "$TMP/lista.txt" -r "$FPS" -c:v libx264 -preset medium -crf 21 -pix_fmt yuv420p -af "$AFF" -c:a aac -b:a 192k -movflags +faststart "$FINAL"
NF=$(nframes "$FINAL")
# comprobación de duración: el video debe tener los cuadros pedidos (incluida la pantalla final)
# (el visor sale solo al terminar la pantalla final: puede faltar el margen de medio segundo)
if [ $NF -gt $(( FTOT + 3 )) ] || [ $NF -lt $(( FTOT - FPS / 2 - 3 )) ]; then echo "DURACIÓN MAL: $NF cuadros, se esperaban $FTOT"; DUR_OK=0; else echo "DURACIÓN OK: $NF de $FTOT cuadros"; DUR_OK=1; fi
echo "VIDEO $FINAL $(du -m "$FINAL" | cut -f1) MB, $NF cuadros = $(( NF / FPS )) s · render $(( $(date +%s) - T0 )) s · sonoridad medida antes $MI LUFS"
STEP=$(( NF / 16 ))
if [ "$ORI" = v ]; then SCL="scale=270:-1"; else SCL="scale=480:-1"; fi
"$FFMPEG" -hide_banner -loglevel error -y -i "$FINAL" -vf "select='not(mod(n\,$STEP))',$SCL,tile=4x4" -frames:v 1 -update 1 -q:v 3 "$OUT/hoja-$NOMBRE.jpg"
echo "HOJA $OUT/hoja-$NOMBRE.jpg"
production/analizar_sonido.sh "$FINAL" || echo "análisis de sonido falló"
[ -s "$VIEW_LOG" ] && python3 -c '
import sys,statistics as st
v=[int(x) for l in open(sys.argv[1]) for x in l.strip().split(",") if x]
v.sort(); print(f"NUMEROS por cuadro: mediana {st.median(v):g} · p90 {v[int(0.9*len(v))]} · máx {v[-1]} ({len(v)} cuadros)")' "$VIEW_LOG"
[ "$DUR_OK" = 1 ]
rm -rf "$TMP"
