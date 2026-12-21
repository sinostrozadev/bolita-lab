#!/usr/bin/env bash
# Lote headless en paralelo + resumen/ranking.
# Uso: production/run_batch.sh [n=100] [desde=1] [procesos=8] [salida=salida/lote-<fecha>]
set -u
cd "$(dirname "$0")/.."
GODOT="${GODOT:-/home/santiago/projects/yt/lab/godot-batalla/bin/Godot_v4.8-stable_linux.x86_64}"
N="${1:-100}"; FROM="${2:-1}"; P="${3:-8}"; OUT="${4:-$PWD/salida/lote-$(date +%Y%m%d-%H%M)}"
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"
per=$(( (N + P - 1) / P )); start=$(date +%s); pids=()
for ((k=0; k<P; k++)); do
  a=$(( FROM + k * per )); cnt=$per
  [ $(( a + cnt )) -gt $(( FROM + N )) ] && cnt=$(( FROM + N - a ))
  [ $cnt -le 0 ] && continue
  "$GODOT" --headless --path . -s production/batch_runner.gd -- --from=$a --n=$cnt --out="$OUT/parte-$k.jsonl" ${OV:+"--ov=$OV"} ${PERFIL:+"--perfil=$PERFIL"} > "$OUT/parte-$k.log" 2>&1 &
  pids+=($!)
done
for p in "${pids[@]}"; do wait "$p"; done
cat "$OUT"/parte-*.jsonl > "$OUT/resultados.jsonl"; rm -f "$OUT"/parte-*.jsonl "$OUT"/parte-*.log
echo "LOTE n=$N procesos=$P pared=$(( $(date +%s) - start ))s salida=$OUT"
python3 production/resumen_lote.py "$OUT/resultados.jsonl" | tee "$OUT/resumen.txt"
