#!/usr/bin/env bash
# Commit del bot de producción : solo las rutas que se le pasan, mensaje fijo, rebase y push.
#   .github/scripts/commit-bot.sh "bot: producción 2026-11-07" contenido/backlog salida/bandeja ...
# El push se hace con GITHUB_TOKEN: no dispara otros workflows (no hay bucle con producir.yml).
# Si el `git pull --rebase` choca (CONFLICTO, p. ej. en salida/bandeja porque una sesión local
# commiteó el mismo guion), el job FALLA explícitamente: nunca se fuerza ni se pisa el estado ajeno.
# Si solo fue una carrera de push (sin conflicto), reintenta hasta 3 veces.
set -euo pipefail
mensaje="$1"; shift
# Rama destino: master por defecto; RAMA=<rama> cuando el workflow corre desde otra rama (pruebas con --ref).
rama="${RAMA:-master}"

git config user.name "bolita-bot"
git config user.email "bolita-bot@users.noreply.github.com"

rutas=()
for r in "$@"; do
  # Solo rutas que existen o que git ya conoce (las borradas del backlog también cuentan).
  if [ -e "$r" ] || git ls-files --error-unmatch "$r" >/dev/null 2>&1; then rutas+=("$r"); fi
done
if [ ${#rutas[@]} -eq 0 ]; then echo "Nada que commitear (ninguna ruta existe)."; exit 0; fi

# Hojas de contacto e imágenes: se commitean CHICAS (< 500 KB) para revisarlas en GitHub sin bajar el mp4.
achicar() {
  local f="$1" t="$1.tmp.jpg" ancho
  for ancho in 1600 1200 900 700; do
    [ "$(stat -c %s "$f")" -le 500000 ] && return 0
    if command -v convert >/dev/null; then convert "$f" -resize "${ancho}x>" -strip -quality 72 "$t"
    elif command -v ffmpeg >/dev/null; then ffmpeg -loglevel error -y -i "$f" -vf "scale='min($ancho,iw)':-2" -q:v 6 "$t"
    else npx --no-install remotion ffmpeg -loglevel error -y -i "$f" -vf "scale='min($ancho,iw)':-2" -q:v 6 "$t" || return 0
    fi
    [ -s "$t" ] && mv "$t" "$f"
  done
  echo "hoja $f: $(stat -c %s "$f") bytes"
}
for r in "${rutas[@]}"; do
  if [ -f "$r" ]; then case "$r" in *.jpg|*.jpeg) achicar "$r" ;; esac
  elif [ -d "$r" ]; then while IFS= read -r -d '' f; do achicar "$f"; done < <(find "$r" -name '*.jpg' -size +500k -print0); fi
done

# -A respeta .gitignore: los mp4/wav/logs de salida/ nunca entran.
git add -A -- "${rutas[@]}"
if git diff --cached --quiet; then echo "Nada que commitear."; exit 0; fi
git diff --cached --stat
git commit -q -m "$mensaje"

for intento in 1 2 3; do
  if ! git pull --rebase origin "$rama"; then
    conflictos=$(git diff --name-only --diff-filter=U || true)
    git rebase --abort 2>/dev/null || true
    if [ -n "$conflictos" ]; then
      echo "::error::Conflicto al rebasar el estado del bot sobre $rama (¿la sesión local o el cron tomaron el mismo guion?). No se fuerza nada. Archivos: $(echo $conflictos)"
      exit 1
    fi
    echo "⚠ pull falló sin conflicto (intento $intento de 3); reintento en $((intento * 15)) s"
    sleep $((intento * 15)); continue
  fi
  if git push origin "HEAD:$rama"; then
    echo "✓ push hecho (intento $intento)"
    exit 0
  fi
  echo "⚠ push falló (intento $intento de 3); reintento en $((intento * 15)) s"
  sleep $((intento * 15))
done
echo "::error::No se pudo pushear el estado tras 3 intentos" >&2
exit 1
