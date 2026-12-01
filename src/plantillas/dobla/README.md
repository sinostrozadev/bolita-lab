# Plantilla `dobla` — cada rebote duplica

Short 9:16 de ~20 s: una bola grande cae dentro de un recipiente; **cada vez que una bola choca con la pared se parte
en dos** (o tres) y ambas salen en abanico, una generación más chicas y de otro color. 1 → 2 → 4 → 8 → … hasta cubrir
el 72 % del área: la pared se pone roja, tiembla, se raja y **revienta**; las bolas salen despedidas por toda la pantalla
y el video corta directo al cuadro 0 (una bola): bucle limpio.

Referentes (mecánica de duplicación exponencial): SEEDPIT "Every bounce, Seed DOUBLES" (`qez3jM4aeWE`, 7 M) y
Orbitimbre "The Moon Doubled Until It Beat Infinity" (`hbpZUbNfJgY`, 4,6 M). De ambos: contador enorme protagonista,
avance en % hacia una meta, primer cambio de estado antes de 1 s.

## Archivos
- `guion.ts` — props (zod) y forma del sim. `Dobla.tsx` — dibujo sin estado (un `<canvas>`; cualquier cuadro se puede
  renderizar suelto). `index.tsx` — `registrar()`. Entrada propia: `src/entradas/dobla.tsx`.
- `scripts/simular-dobla.mts` — física (600 Hz, rejilla espacial, semilla) + audio. `scripts/preparar-dobla.mts` — sim +
  wav + `salida/trabajo/<id>.props.json`. `scripts/hoja-viral.mts` — hoja de contacto cada 0,5 s.

## Props (variación por guion)
`gancho` (≤ 6 palabras, inglés; `×2`/`×3` sale en amarillo) · `forma`: `circulo` | `hexagono` | `octogono` | `cuadrado`
(polígonos regulares con un lado abajo) · `paleta`: `arcoiris` | `fuego` | `hielo` | `neon` · `regla`: `x2` | `x3` ·
`radio` inicial y `achique` por generación · `tonica` (MIDI) · `semilla`.

## Reglas de la física
- Rebote cuenta si la velocidad normal ≥ 320 px/s y la bola no se partió hace < 0,55 s. Una bola QUIETA apoyada en la
  pared también se parte tras 0,45 s extra (si no, al formarse el montón la cosa se estanca y nunca se llena).
- Al partirse, las mitades salen a ≥ 1.400 px/s en abanico de ±20–42° desde la dirección de rebote (hacia adentro si
  venía quieta). Radio por generación: `radio · achique^g`, mínimo 15 px (v2; antes 11). Tope 2.600 bolas.
- Revienta cuando la **cobertura visual** llega a `LLENO_META` = 80 % (v2, 01-12: rejilla de 18 px sobre el recipiente; una celda cuenta si una bola la tapa; lo solapado no cuenta doble. La v1 sumaba áreas y reventaba viéndose medio vacía). 78 cuadros de estallido (empuje radial, sin pared).

## Búsqueda de semilla (`--buscar N [--desde S]`) — criterio de DRAMA
Obligatorio: primera división ≤ 0,2 s y estallido entre 15,5 y 20 s. Puntaje:
- `+3 ×` (segundos que el contador queda EXACTO en 2, 4 y 8, cada uno topado en 0,6 s): que se LEA 1 → 2 → 4 → 8;
- `+1,5` si el 4 llega antes de 1 s (si no, −4 por segundo de atraso); `+1` si el 8 llega antes de 2,2 s;
- `−4 ×` (hueco más largo entre divisiones − 0,9 s): sin tramos muertos;
- `+1` si 3 s antes del estallido el llenado está entre 55 % y 90 % de la meta (sube visible al final);
- `−0,3 ×` |estallido − 17,5 s|.

## Uso
```
npx tsx scripts/simular-dobla.mts <guion.json> --buscar 60
npx tsx scripts/preparar-dobla.mts <guion.json> --semilla 13
flock -w 7200 /tmp/bolita-render.lock npx remotion render src/entradas/dobla.tsx Dobla salida/pruebas/viral/<id>.mp4 \
  --props=salida/trabajo/<id>.props.json --codec=h264 --crf=18 --concurrency=1 --x264-preset=veryfast --timeout=180000
npx tsx scripts/hoja-viral.mts salida/pruebas/viral/<id>.mp4 salida/pruebas/viral/<id>-hoja.jpg
```

## Sonido
Cada división = nota de pentatónica mayor que sube con la generación (campana mientras hay < 16 bolas, pluck después),
paneada por la x. Capa principal ≤ 22 notas/s; el exceso pasa a un "granizo" de senos cortos (≤ 3 por cuadro) cuyo
volumen crece con el número de bolas. Bajo (tónica + quinta) con trémolo que se acelera con el llenado, riser en los
últimos 4 s y estallido: golpe grave + caída de sub + acorde mayor abierto (piano + campana). Masterizado −16 dB RMS,
techo −1 dB.
