# Plantilla `fusion` (composición `Fusion`) — tipo 2048

Bolas con número dentro de un recipiente; **dos bolas del mismo número que se tocan se funden en una del doble**
(2+2→4 … 1024+1024→2048). Arriba, la escalera `2 4 8 … 2048` muestra el máximo alcanzado; la meta va dorada y vacía
hasta el final. Pregunta implícita: "¿llega a 2048?". Referentes (60 días): "Will the Ball Merge Into Final Form?"
(Music Bouncing Ball, `_c2HzfOFlf8`, 2,3 M, 59 s) y "Will It Break? Glass Tiles 1 to 2048" (ChaosLab, `kfAIEKdovYM`, 3,2 M).

## Flujo
```
npx tsx scripts/simular-fusion.mts <guion.json> --buscar 150 [--desde 1]   # ranking de semillas por drama
# poner la mejor en props.semilla del guion
npx tsx scripts/preparar-fusion.mts <guion.json>    # sim + wav + salida/trabajo/<id>.props.json
flock -w 7200 /tmp/bolita-render.lock npx remotion render src/entradas/fusion.tsx Fusion <mp4> \
  --props=salida/trabajo/<id>.props.json --codec=h264 --crf=18 --concurrency=1 --x264-preset=veryfast --timeout=180000
npx tsx scripts/hoja-viral.mts <mp4> <hoja.jpg>
```

## Variación (contra "contenido repetitivo")
`recipiente` (`circulo` | `caja`), `peldanos` (meta: 11 → 2048, 10 → 1024, 9 → 512), `base` (2: se funden dos iguales;
3: 3-9-27…, se funden **tres** iguales en contacto), `paleta` (`neon` | `fuego` | `hielo`), `semilla`, y `fisica`
(`intervalo`, `desfase`, `ayuda`, `gravedad`, `restitucion`). Al cambiar la física hay que volver a `--buscar`.

## Física (scripts/simular-fusion.mts)
- 60 fps × 20 sub-pasos (1.200 Hz), `crearAzar(semilla)`; gravedad, rebote en paredes con restitución, choques entre bolas
  por impulso (e = 0,72), arrastre leve. Radio por nivel = potencia suave de 40 px (el "2") a 0,38 × ancho de diámetro (la meta).
- Fusión: centro de masa de las madres, velocidad media (conserva el momento), crece en 0,12 s.
- Estado inicial (cuadro 0 = juego en marcha): una pareja de "2" que se acerca (1.ª fusión ≈ 0,1–0,25 s) + 14 bolas chicas
  (2…32) moviéndose rápido. Es condición inicial; todo lo demás sale de la física.
- Boca (arriba al centro): suelta una bola cada `intervalo` s. Regla del juego: con probabilidad `ayuda` suelta el número
  de un nivel que hoy está "sin pareja" (cantidad impar) y ≤ máximo − `desfase`; si no, uno chico al azar. Sin esta regla
  la masa total no alcanza para 2048 en < 30 s (hacen falta 1.024 "2").
- Fin: al nacer la meta deja de entrar nada y una onda expansiva empuja a las demás; 1,5 s después, corte al cuadro 0.
- Descarte: si el área de bolas pasa el 72 % del recipiente (atasco) o no llega a la meta en 34 s.

## Criterio de DRAMA de `--buscar` (menor = mejor)
`10·(fuera de 20–26 s) + 6·max(0, huecoMax − 2) + 3·max(0, escalónMax − 3) + 1,5·desvío de escalones
 + 10·max(0, 0,8 − casi) + 2·max(0, casi − 2,5) + min(3, casiMinGap/60) + 20·max(0, 1.ª fusión − 0,3)`
- `huecoMax`: mayor tramo sin ninguna fusión. `escalón`: tiempo entre subidas del máximo (regularidad).
- `casi`: segundos con DOS bolas del penúltimo nivel (1024) vivas a la vez antes de la fusión final; `casiMinGap`: cuánto
  se acercaron sin tocarse (px) en ese rato — premia que "se rocen".

## Dibujo (Fusion.tsx)
Un canvas, sin estado: bolas del cuadro + eventos de los últimos 40 cuadros (absorción de 6 cuadros, onda de color,
destello, "pop" de la hija, entrada con escala). "Casi": línea dorada punteada que late entre las dos 1024. Meta: dos
anillos dorados que barren la pantalla, 90 chispas, brillo dorado que llena la pantalla, sacudida de cámara.
El recipiente y el fondo toman el color del máximo actual (el progreso se ve también ahí).

## Sonido
Cada fusión: piano en la pentatónica mayor de Do, un grado por nivel (sube con el valor); desde 64 campana y desde 128
octava grave con más cola; paneo por posición x. Rebotes y choques fuertes: clic afinado muy suave. Entrada de bola:
"blip" corto. Latido grave durante el "casi"; riser de 3 s; meta: acorde de Do mayor (Do1…Do6) + campanas + golpe grave.
`masterizar` RMS −16 dB, techo −1 dB; fundido de 40 ms al final para el bucle.
