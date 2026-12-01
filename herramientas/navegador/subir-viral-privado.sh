#!/usr/bin/env bash
# Sube PRIVADO SIN FECHA un prototipo viral por Studio (piloto 8777 bajo lock) y lo saca de la bandeja al terminar,
# para que el diario de producción nunca lo vea. Idempotente: si ya hay salida/pruebas/viral/<id>.subida.json no hace nada.
#   [GUIONES=contenido/prototipos/<carpeta>] herramientas/navegador/subir-viral-privado.sh <id> <mp4> "<título corto sin hashtags>"
set -u
cd "$(dirname "$0")/../.."
ID="$1"; MP4="$2"; TIT="$3"; V=salida/pruebas/viral; B=salida/bandeja
[ -f "$V/$ID.subida.json" ] && { echo "ya subido: $(cat "$V/$ID.subida.json" | head -c 300)"; exit 0; }
[ -f "$MP4" ] || { echo "falta $MP4"; exit 1; }
cp "$MP4" "$B/$ID.mp4"
python3 - "$ID" "$TIT" "${GUIONES:-contenido/prototipos/viral-2026-11-26}" <<'P'
import json,sys
i,t,d=sys.argv[1],sys.argv[2],sys.argv[3]
g=json.load(open(f'{d}/{i}.json'))
json.dump({'id':i,'plantilla':g['plantilla'],'titulo':t,'descripcion':g['descripcion'],'hashtags':g['hashtags'],'duracionSeg':20,'estado':'listo','tipo':'short'},open(f'salida/bandeja/{i}.json','w'),ensure_ascii=False,indent=1)
P
NR_CANAL_ID=UCi1_1_ItZCLY4axLshZcuZQ NR_VISIBILIDAD=privado flock -w 2400 /tmp/piloto.lock node herramientas/navegador/subir-studio-privado.mjs "$ID" - -
COD=$?
mv "$B/$ID.json" "$V/$ID.subida.json" 2>/dev/null; rm -f "$B/$ID.mp4"
[ $COD -ne 0 ] && mv "$V/$ID.subida.json" "$V/$ID.subida-FALLO.json" 2>/dev/null
echo "codigo $COD $(date +%H:%M:%S)"; exit $COD
