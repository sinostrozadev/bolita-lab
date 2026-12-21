# Bolita Paredes — diseño del prototipo (v0.4, 20-12-2026)

Lo que pidió Santiago: volver a lo simple. Una bolita que choca contra miles de paredes, con mejoras que aparecen,
dificultades y la duda de si llega o no. Sin personajes, sin historia, sin países y sin texto narrativo.

## Una simulación, dos encuadres
El mundo es un pozo de 540 u de ancho con la gravedad hacia abajo (`core/sim.gd`). La presentación lo encuadra de dos
maneras; la simulación no sabe cuál se está dibujando.

| Encuadre | Formato | Cómo se ve | Perfil |
|---|---|---|---|
| **Túnel** | 16:9 (largo) | El avance va hacia la **derecha**, con los ejes del mundo intercambiados. Las filas de ladrillos se vuelven columnas de paredes y la gravedad se lee como una corriente que empuja a la bola hacia adelante. Franja de 58 px arriba: contadores y **mapa de avance** (tramos, muros jefe, muro final y la bola). | `tunel` (9 tramos) |
| **Pozo** | 9:16 (Short) | Caída hacia abajo con zoom ×1,4 y cámara que sigue a la bola en los dos ejes. Franja arriba (contadores, energía, mapa) y mejoras abajo. | `pozo` (6 tramos) |

**Perfiles** (`config/perfiles/*.json`, se mezclan sobre `config/balance.json`):
- `tunel`: la config base, ~980 paredes.
- `pozo`: más corto y con más gasto, ~740 paredes.
- `largo`: **10 etapas** de 4 tramos, ~4.160 paredes. Sin límite de duración impuesto (tope de seguridad de 10 h).
  Se encuadra en túnel.

## La bola es la protagonista
- **Radio:** físico de 12 (+4 por cada «más grande»); el visual es el físico + 3. En el Short mide ~11 % del ancho de la
  pantalla y en el túnel ~6 % del alto.
- **Color reservado:** núcleo blanco con halo y borde **cian (#00E5FF)**. Ningún ladrillo ni orbe usa ese color.
- **Halo doble y estela de 14 puntos,** que pasa a 22 con «más rápida».
- **Las mejoras se ven en la bola:**
  - una **púa blanca por cada +daño**: aparecen al tomarlas y desaparecen si una trampa las roba;
  - un **anillo dorado** con ×2;
  - un anillo naranja con explosiva;
  - una punta con perfora;
  - el campo del imán.
- **El daño va pegado a la bola,** en una placa con borde cian que «salta» al cambiar. También sale en el contador de arriba.

## Menos números
- El color del ladrillo indica su vida inicial (bandas de amarillo a índigo) y las grietas, el daño recibido.
- El número solo aparece en los ladrillos que requieren ≥ 3 golpes, en los blindados y en los de ≥ 2 golpes cerca de la
  bola.
- El daño al muro final o a un jefe se acumula en **un solo rótulo**, puesto delante del muro y al lado contrario de la
  bola, sin amontonarse.
- **Un solo rótulo grande a la vez, con cola** (v0.3):
  - mejoras, pérdidas, capas, etapas, recargas y avisos esperan su turno arriba al centro;
  - cada uno dura 1,25 s, o 0,8 s si hay cola;
  - la cola guarda hasta 3 y descarta primero lo menos importante;
  - el aviso de «TRAMO n» se omite si hay otra cosa esperando.

## Física (determinista)
- Tick de 60 Hz. Gravedad de 3.600 u/s². Rebote con impulso fijo de 600 u/s y desvío de ±0,08 rad (RNG «juego»).
- **Salida mínima por la normal (55 % de la velocidad):** se agregó en la v0.2 porque la bola podía «rodar» pegada al
  muro final y golpearlo 40 veces por segundo, lo que inflaba el daño.
- Colisión círculo contra rectángulo en subpasos de ≤ 5 px.
- Los móviles y los que regeneran se actualizan solo cerca de la bola (±1.500 u). Es determinista igual: la posición de
  los móviles depende solo del tick.
- **Índices ordenados por y (v0.3):** filas móviles, ladrillos que regeneran, orbes del nivel y zonas de lodo. Con
  búsqueda binaria, cada paso toca solo lo cercano.
  - Antes, con 28.000 paredes, iba a 3,7× tiempo real; ahora va a 84–93×.
  - Los hashes de `tunel` y `pozo` no cambiaron con la optimización (240/240 idénticos).

## Progreso y mejoras (~8–10 por partida, espaciadas)
- **Daño = (1 + nivel) × (1 + 0,35 por cada +daño) × 2 con ×2.** El nivel sube cada 10, 13, 16… paredes rotas.
- **Orbes:** uno cada 5–8 filas en un hueco (en el pozo, cada 3–5). Ya no se reparten por celda.
- **Tipos:**
  - +daño (púa);
  - ×2 (anillo);
  - más grande;
  - más rápida;
  - multibola 8 s;
  - perfora 6 s;
  - explosiva 8 s;
  - imán 10 s;
  - energía.
- **Pérdida:** las trampas roban la mejora permanente más reciente, salvo ×2. Se ve: «PIERDE MÁS GRANDE» y la púa se va.

## Dificultad y tensión
- **Tipos de pared** por tramo: blindada (50 % del daño), bomba, móvil, trampa, regenera, lodo.
- **Muro jefe** cada 3 tramos (2 por partida en el túnel, 1 en el pozo):
  - pared de lado a lado con 40 × la vida de la fila;
  - mientras se pelea, la energía baja;
  - al caer da **+60 de energía** y suelta una mejora que va sola hacia la bola.
  - Resultado: una curva en **dientes de sierra**. La tensión sube dentro de cada bloque de tramos, toca fondo en el
    jefe y se alivia al romperlo.
- **Energía:**
  - parte en 80;
  - gasta 3/s + 0,25/s por tramo (en el pozo, 3,4/s);
  - recupera +0,3 por pared y +22 por orbe;
  - en 0, pierde.
- **Muro por capas (v0.3: final y muros de etapa).** En la v0.2 era un rectángulo quieto que se comía la mitad del clip.
  Ahora:
  - **5 losas** de lado a lado, de 40 u cada una;
  - cada losa cuenta como pared rota, así que el contador sigue moviéndose;
  - al caer una losa, el frente avanza y la cámara lo sigue;
  - **contraataque:** al caer una losa, el muro escupe 3–5 **escombros** (3 × la vida de la fila) por encima de la losa
    siguiente, en celdas donde no está la bola;
  - **empuje:** la bola rebota en el muro con ×1,8 de impulso, unas 160 u de recorrido en vez de saltitos de 50, y choca
    con los escombros;
  - **núcleo:** la última losa es de acero, guarda el 20 % de la vida total y recibe la mitad del daño. Ahí se producen
    las derrotas ajustadas;
  - cada 25 % se agrieta y suelta una energía que busca la bola;
  - **la pelea es corta e intensa:** al llegar recarga +30 y gasta 9/s (11/s en el pozo);
  - **v0.4 — el muro aprieta:** el gasto sube con cada segundo de pelea (`energia.gasto_muro_rampa`: +2/s² en el pozo,
    +0,5/s² en el largo). Acota las peleas largas sin volver al muro quieto.
  - **v0.4 — pozo:** núcleo chico y duro (15 % de la vida, recibe 45 % del daño) y muro final de 62 × la fila. La pelea
    se decide en el núcleo: 30 % de las derrotas quedan con el muro bajo 15 %.
  - Los muros no reciben explosiones: se derriban a golpes.

## Largo por etapas (perfil `largo`, v0.4)
- **10 etapas de 4 tramos.** Cada etapa tiene:
  - un **tema**: ARRANQUE, BLINDAJE, TRAMPAS, LODO, MÓVILES, REGENERAN, BOMBAS, BLINDAJE Y TRAMPAS, TODO SE MUEVE,
    TODO JUNTO (suavizado en la v0.4);
  - un muro jefe a la mitad;
  - **su propio muro por capas** al final, con núcleo del 35 % (en el final, 20 %).
- **Recompensa al derribar el muro de una etapa:** energía llena y una mejora que busca la bola.
- **v0.4 — la vida se calibra contra el daño ESPERADO** (`ladrillos.vida_por_dano`):
  - tabla fila → daño mediano de la bola al entrar a cada tramo, medida en 40 partidas sin gasto de energía
    (`summary().dano_tramo`); se interpola;
  - vida de una pared común = daño esperado × golpes, con golpes de **2,3 al entrar a la etapa a 0,7 al salir**;
  - medido en el lote (`summary().golpes_cuartil`): mediana de golpes por pared común **3 → 2 → 2 → 1** por cuartil de
    etapa (medias 2,8 · 2,3 · 1,9 · 1,5). Cada etapa empieza dura y termina en vuelo;
  - muros y jefes usan el daño esperado sin la curva de golpes: muro de etapa 8,5 × (1 + 0,04 · etapa), muro final
    16 ×, jefe 30 ×.
- **Gasto de energía con curva:** 1,05/s + 0,06/s por etapa ya derribada, y el muro que aprieta (+0,5/s²) al pelear
  un muro; recarga +45 al llegar a cada muro.
- **Lote de 60 semillas (v0.4):**
  - 42 % de victorias; 9,0 min de mediana (p10 3,5, p90 13,2);
  - derrotas por etapa: E1 3 · E2 4 · E3 3 · E4 5 · E5 3 · E6 6 · E7 1 · E8 5 · E9 1 · E10 4 (ninguna etapa > 17 %);
  - 22 de 35 derrotas ocurren peleando el muro de su etapa y 13 de 35 (37 %) con ese muro bajo 15 %.

## Sonido
- **Golpes:** marimba sintetizada en la pentatónica de Do; cada golpe sube un grado.
- **Muros (final, etapa y jefe):** registro grave que sube de tono a medida que se agrietan.
- **Eventos:** arpegios para mejora, jefe roto y recarga; golpe sordo para trampa y última capa.
- Todo se genera en código. El render normaliza a −15 LUFS.
- **v0.4 — verificado sin oír** (`production/analizar_sonido.sh`, lo llama `render.sh`):
  - espectrograma y forma de onda en `salida/demo/espectro-*.png` y `onda-*.png`; silencios, picos y sonoridad en
    `salida/demo/sonido-*.txt`;
  - el sintetizador deja un registro (`SFX_LOG`, `salida/demo/sonido-*.csv`: tiempo, sonido, frecuencia, dB, voces) y
    `production/notas_sonido.py` comprueba cada frecuencia contra la tabla pentatónica;
  - se encontraron y corrigieron **3 sonidos fuera de la escala**: la trampa y el núcleo bajaban la nota con
    `pitch_scale` 0,94 y 0,9 (−1,1 y −1,8 semitonos) y la explosión tenía un parcial ×1,33 (Fa). Ahora: 0 fuera;
  - **tope de 10 voces simultáneas:** con 10 sonando, los golpes comunes se omiten; muro, trampa, explosión, nivel,
    grieta y núcleo siempre entran. En el Short se omiten ~55 de ~510 golpes; picos de 15–23 sonidos/s.
  - Las campanas tienen parciales inarmónicos a propósito (×2,76 y ×5,4: timbre de campana, no nota).

## Variantes de formato
| Variante | Uso | Estado |
|---|---|---|
| Túnel horizontal | **largo** (perfil `tunel` corto o `largo` por etapas) | Construida (v0.2); etapas en la v0.3 |
| Pozo vertical | **Short** | Construida |
| Espiral / anillos | pieza especial | No construida |
