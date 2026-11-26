# Plantilla `rompe` (composición `Rompe`)

Una bola encerrada en el centro de 3–7 capas concéntricas de ladrillos tiene que romperlas para salir. Cada ladrillo
muestra su VIDA como número; cada golpe le resta el DAÑO actual de la bola; a 0 estalla en fragmentos y deja un hueco.
Cuando la bola toca la capa siguiente a través del hueco, la capa atravesada se desmorona entera, la bola sube de nivel
(más rápida, más grande, otro color, más daño) y el interior se tiñe del color de la capa rota. Al romper la última
capa sale disparada de la pantalla con un estallido; el video corta al estado inicial (bucle).

Referentes (60 días, nov. 2026): Tranquil Tech "Will the ball break through the wood?" (`thIBtgK6zZQ`, 11,6 M) y
ChaosLab "Will It Break? Glass Tiles 1 to 2048" (`kfAIEKdovYM`, 3,2 M: capas con vidas que se duplican y daño que crece).

## Archivos
- `guion.ts`: zod del guion (`GuionRompe`) y forma del sim (`SimRompe`, eventos `EV`).
- `Rompe.tsx`: dibujo SIN ESTADO en un solo `<canvas>` (todo se deriva de los eventos hasta el cuadro pedido).
- `src/entradas/rompe.tsx`: entrada propia de Remotion (solo esta composición).
- `scripts/simular-rompe.mts`: física + audio + `--buscar`. `scripts/preparar-rompe.mts`: sim + wav + props.

## Props (variación entre videos)
`texto` (≤ 6 palabras, inglés), `forma` (`ladrillos` | `anillos` | `espiral`), `paleta` (`arcoiris`, `neon`, `fuego`,
`hielo`), `capas` (3–7), `vidas[]`, `danos[]`, `ladrillos[]`, `velocidades[]` (px/s por capa), `giro` (rad/s, sentidos
alternos), `semilla`. Cambiando forma + paleta + número de capas + vidas + semilla, dos videos no se parecen.

## Física
Sin gravedad, paso 1/1200 s. Rebote elástico contra la pared EN MOVIMIENTO (se refleja la velocidad relativa al
anillo que gira y luego se fija la rapidez del nivel). Colisión bola–sector de corona por punto más cercano. Nada
guionado: qué ladrillo cae, cuándo la bola encuentra el hueco y cuánto tarda en salir salen de la semilla.

## Criterio de DRAMA de `--buscar N` (menor puntaje = mejor)
- primer ladrillo roto antes de 0,9 s (cambio de estado visible en el primer segundo);
- duración total 18–24 s (ideal 21);
- ningún tramo > 1,5 s sin golpe;
- "casi": en la última capa algún ladrillo queda a UN golpe (vida ≤ daño) o con hueco abierto ≥ 1 s antes de que la
  bola salga (ideal 1,5–4,5 s);
- ritmo creciente: golpes/s del último tercio > del primero (se premia la diferencia);
- ninguna capa tarda > 4,5 s.

## Uso
```
npx tsx scripts/simular-rompe.mts <guion.json> --buscar 600     # elegir semilla y anotarla en el guion
npx tsx scripts/preparar-rompe.mts <guion.json>
flock -w 7200 /tmp/bolita-render.lock npx remotion render src/entradas/rompe.tsx Rompe <mp4> \
  --props=salida/trabajo/<id>.props.json --codec=h264 --crf=18 --concurrency=1 --x264-preset=veryfast --timeout=180000
```
Ojo: `--scale=0.33` falla (alto 633,6 no entero); usar `--scale=0.5` o `0.25` para pruebas.

## Audio
Pentatónica menor de La: cada golpe es una nota que sube 2 grados por capa y un grado más a medida que el ladrillo
pierde vida; rotura = acorde de campanas + cristal sintetizado (tinks agudos + crujido); capa atravesada = crujidos en
ola + golpe grave + acorde; pulso grave que se acelera por nivel; riser (sierra + aire) en la última capa; remate con
caída grave, ruido y acorde agudo. Masterizado a RMS −16 dB, techo −1 dB.
