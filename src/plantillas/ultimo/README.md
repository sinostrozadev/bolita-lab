# Plantilla `ultimo` — LAST ONE STANDING (largo 16:9)

Formato copiado de lo que junta horas en canales chicos (AlgoRaces "50 Countries Tournament", 1,47 M vistas):
N bolitas-bandera **apiladas arriba en el cuadro 0**, una sola pregunta grande ("WHICH COUNTRY SURVIVES?", 3 s),
la compuerta se abre a los 2 s, todas bajan por una pista de obstáculos y **la ÚLTIMA en cruzar la meta queda
eliminada** → cartel a pantalla completa 2,27 s "50. BELGIUM" con la bandera grande. Siguiente etapa con una menos
(pista y paleta nuevas), hasta el duelo final ("FINAL DUEL") y el cartel "1. <PAÍS> · WINNER". HUD mínimo en inglés:
"50 LEFT" arriba a la izquierda, "STAGE 1" arriba a la derecha. Sin voz, sin logo, sin marca de agua.

## Archivos
- `guion.ts` — contrato (zod) y tipos del sim.
- `Ultimo.tsx` — composición `Ultimo` (1920 × 1080, 30 fps) y `MiniaturaUltimo` (still del pelotón apilado, sin texto).
- `index.tsx` — `registrar()`; entrada propia `src/entradas/ultimo.tsx` (no está en `src/Root.tsx`).
- `scripts/simular-ultimo.mts` — física + audio; `scripts/preparar-ultimo.mts` — sim + wav + props;
  `scripts/render-ultimo.mts` — render por tramos (copia de `render-largo.mts` con esta entrada).
- Guion de prueba: `contenido/prototipos/viral-2026-11-26/2026-11-26-ultimo-50-countries.json`.

## Física (determinista, 600 Hz)
Mundo de 1920 px de ancho (la cámara no escala, solo baja siguiendo al pelotón y, a medida que cruzan, a las 3
últimas). Pista por procedimiento con la semilla de la etapa, encadenando secciones distintas: `zigzag` (rampas
alternadas), `bumpers` (triángulos rebotadores), `molinos` (cruces que giran), `embudo` (boca descentrada + divisor),
`clavijas` (plinko) y `aspa` (barra larga giratoria con rampas que llevan a ella). 8 paletas.
Radio 44 px con ≥ 24 bolitas → 66 px con 2. Duración objetivo de la etapa 29 s (50) → 11 s (2): si el sim se aleja
se agregan/quitan secciones (máx. 8 intentos). **Agitador**: una bolita que no cruzó y casi no se movió en 2 s recibe
un empujón con el azar de la semilla (evita atascos eternos; no elige a nadie). El ganador sale de la física.

## Drama (`--buscar N`)
Puntaje = promedio por etapa de `1 / (1 + d / 2r)` (d = distancia de la eliminada a la meta cuando cruza la penúltima;
foto finish → 1) + 0,5 si la final se decide por < 1 diámetro − 0,5 por minuto fuera de 18–24 min − 0,05 por etapa
atascada (decisión > 2 × objetivo).

```
npx tsx scripts/simular-ultimo.mts <guion> --buscar 6 --desde 1     # ranking de semillas (sin audio)
npx tsx scripts/preparar-ultimo.mts <guion> [--semilla N]           # sim + wav + salida/trabajo/<id>.props.json
```

## Sonido (desde los eventos del sim)
Cama propia 112 bpm (bombo sintético, caja y hat de ruido, bajo triangular La–Do–Sol–Mi) solo durante las carreras,
con hats dobles en los últimos 4 s antes de decidirse; clics pluck afinados en La menor pentatónica (cada país su nota)
en choques, ≥ 28 ms entre clics; "ding" agudo al cruzar la meta (≥ 60 ms); whoosh al abrir la compuerta; gong grave
(campana 55 Hz + caída) + acorde La menor de piano en cada eliminación; arpegio mayor + campana para el campeón.
Master liviano (RMS −16 dB y saturación tanh con techo −1,2 dBFS; el `masterizar` compartido no cabe en RAM con 22 min).

## Render
```
flock -w 7200 /tmp/bolita-render.lock npx remotion render src/entradas/ultimo.tsx Ultimo <mp4> \
  --props=salida/trabajo/<id>.props.json --codec=h264 --crf=18 --concurrency=1 --x264-preset=veryfast --timeout=180000 --frames=0-2699
npx tsx scripts/render-ultimo.mts Ultimo salida/trabajo/<id>.props.json salida/pruebas/viral/<id>.mp4 --tramo 4500 --crf 20
flock -w 7200 /tmp/bolita-render.lock npx remotion still src/entradas/ultimo.tsx MiniaturaUltimo <png> --props=salida/trabajo/<id>.props.json
```
