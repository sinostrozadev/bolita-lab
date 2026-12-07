# Bolita Lab — Catálogo de formatos en prueba

> Creado **2026-11-09** por Claude a pedido de Santiago: "almacena en algún lugar todos los tipos de videos distintos que tenemos,
> para que en unas 2 o 3 semanas revisemos cuáles pegan más".
> **Revisión programada: domingo 2026-11-29** (y cierre definitivo el 2026-12-06 si falta n).
> Cada video publicado se anota en la tabla de su formato con su id. La revisión compara por formato, no por video suelto.

## Cómo se mide (igual para todos)
- **Vistas a 48 h y a 7 días** (Data API, `salida/metricas/<día>/metricas.json`).
- **"Se queda a ver"** por Short (Studio, `node herramientas/navegador/retencion-studio.mjs <ids…>`). Meta ≥ 55 %.
- **Comentarios por 1.000 vistas** (los formatos de juego viven de esto).
- **Suscriptores ganados por video** (Studio → Analytics del video).
- Regla de decisión (skill `estrategia-viva`): un formato con mediana ≥ 2× la del canal en ≥ 3 videos se duplica; con mediana < ½ en 2 tandas se mata.
- Comparar a igual hora cuando se pueda (ej. los dos estilos de `ritmo` van ambos a las 15:00).

## Formatos

| # | Formato | Plantilla / variante | Qué es | Desde | Estado |
|---|---|---|---|---|---|
| 1 | **Bola clásica (vieja)** | `bola` antes del 11-04 | bolita en anillo, gancho débil, pantalla vacía | 11-04 | referencia (base de comparación) |
| 2 | **Bola "primer segundo"** | `bola` (8cd01ec) | trazas que llenan el círculo, bola grande, cold open "así termina ↓", 2 textos fijos | 11-10 | en prueba |
| 3 | **Carrera clásica (vieja)** | `carrera` antes del 11-08 | Plinko con etiquetas chicas | 11-05 | referencia |
| 4 | **Carrera "primer segundo"** | `carrera` (8cd01ec) | banderas/iconos legibles, podio vacío desde el inicio | 11-09 | en prueba |
| 5 | **Carrera v2** | `carrera` rama `carrera-v2` | bloques con números que se rompen, tubos con vueltas, sonido nuevo, votación | 11-10 | en prueba: `Hw8RS-K-KRM` vie 11-13 07:00 (aprobado); votación rediseñándose (4 competidores, filas grandes) |
| 6 | **Dato** | `dato` | dato curioso narrado, ~35 s | 11-04 | en prueba |
| 7 | **Adivina la canción (dominio público)** | `bola` + `juego: adivina` | la bolita toca una melodía conocida, 3 pistas, "escríbela en los comentarios" | 11-10 | en prueba |
| 8 | **Adivina la canción (con derechos)** | `bola` + `juego: adivina` | igual, con un hit (notas aportadas por Santiago); Content ID probable | 11-13 | en prueba (1 video) |
| 9 | **Apuesta** | `bola` + `juego: apuesta` | "¿en qué rebote llena el círculo? comenta tu número" | 11-11 | en prueba |
| 10 | **Ritmo plano** | `ritmo` estilo `plano` (v3 en master: 0 choques, colores por rol) | 5 bolitas = 5 instrumentos; cada choque es una nota; caídas simples | 11-14 | en prueba |
| 11 | **Ritmo figuras** | `ritmo` estilo `figuras` | igual, con rieles, rizos, portales, péndulos, hélices | 11-15 | en prueba |
| 12 | **Batalla de colores** | `colores` (rama `colores`) | equipos de color: mismo color se fusiona, distinto se divide, los chicos mueren, gana el que sobrevive; votación | 11-10 | en prueba: `yV2xgpjEOpY` sáb 11-14 07:00 (aprobado); mejoras del final y votación unificada en curso |
| 13 | **Máquina de canicas musical 3D** | `maquina` | máquina tipo Wintergatan en Three.js: noria, vibráfono, bombo, platillo; la melodía la tocan las canicas (179 golpes sincronizados) | 11-10 | prototipo privado `Liq64V3Kn34` (espera veredicto); render 32 min a 60 fps |
| 15 | **Votación por acciones** | variable en `colores` y `carrera` v2 | "❤️ = ROJO · 💬 = AZUL · 🔁 = AMARILLO · 🔔 = VERDE": cada acción vota un color | en construcción | variable a medir (me gusta/comentarios/compartidos/subs por 1.000 vistas) |
| 14a | **Largo · Torneo de bolitas** (lunes 19:00) | `torneo` (16:9, física de `carrera` v2 en tablero ancho) | 16 competidores, llave (octavos 4×4, cuartos 2×4, semis y final en duelo, bronce), 10 carreras con secciones de obstáculos (bloques, bumpers, trampolines, molinos, plataformas, portales, túneles), cámara que se aleja/acerca, votación antes de las semis, campeón con podio | 11-16 | en prueba: 16 países `ifYaoZV1jlU` lun 11-16 19:00 |
| 14b | **Largo · ¿Cuántas adivinas?** (miércoles 19:00) | `quiz` (16:9, versión simple) | 10 melodías de dominio público; una bolita salta sobre un teclado y cada salto es una nota; cuenta regresiva y respuesta; "comenta tu puntaje" | 11-18 | en prueba: `HmX09axMfOc` mié 11-18 19:00 (reemplazó a `G2LqmVOscOM` el 11-17: Canon, Cisnes y Marcha turca corregidos) (v2: notas que caen estilo Synthesia, portada animada) |
| 14c | **Largo · Bolitas relajantes** (sábado 19:00) | `relajante` (16:9, 30 min, canvas) | 6 escenas de ~5 min (círculo que se llena, péndulos, 3 bolitas, espirógrafo, hexágono, gotas) con fundidos lentos y música tranquila (Satie, Pachelbel, Brahms, Greensleeves + propias) | 11-21 | **descartado 2026-11-18** (diagnóstico: el formato hace 79–3.300 vistas en ~15 canales): `tuCnd-Q2JMQ` desprogramado, queda privado |
| 14d | **Largo · Carrera de eliminación, 50 participantes** (sábado 19:00) | `eliminacion` (16:9, física de `carrera` v2, 15 carreras) | 50 países con bandera; clasificación 5×10 (7.º al repechaje) → repechaje → ronda de 32 → octavos → semis → final de 4; "QUEDAN N" fijo; repetición en cámara lenta de los cortes < 0,9 s; gancho de 5 s y arranque inmediato; ~20 min | 11-21 | en prueba: 50 países sáb 11-21 19:00 (modelo AlgoRaces 1,46 M) |
| 17 | **Carrera elige tu color con remontada (≤ 25 s)** | `carrera` con `remontada: true` | cartel "ELIGE TU COLOR ANTES DE LA LARGADA 👇" 2 s, 4 competidores de fandom LatAm, tablero de ~3,5 pantallas (ganadora a 15–20 s), el buscador de semillas exige una REMONTADA real (3.ª/4.ª a falta del 30 % pasa a la líder en el último ~25 %), aviso "¡REMONTADA! 😱" y final "¿Cuál elegiste? Comenta 👇". Criterio en `evaluarRemontada` (`scripts/simular-carrera.mts`) | 11-18 | en prueba: clubes de Chile mar 11-24 18:00, bebidas jue 11-26 18:00, países sáb 11-28 18:00 (evidencia: MarbleDecide 14 M, FernanWarriorZ 8,85 M; medir comentarios/1.000 vistas) |
| 16 | **Adivina la canción en bucle (20 s)** | `bola` + `juego: bucle` | 1 bola, ~19–20 s, cada rebote cae en el tiempo exacto de la nota (1.ª a 0,1 s), pregunta fija "¿Qué canción toca la bolita? 🎵", sin respuesta en pantalla, último fotograma = primero (bucle); modelo: bouncyball 8,46 M | 11-23 | en prueba: 5 Shorts 18:00 (lun 11-23 Elisa `xJqtrarA79w`; mié 25 Rey de la montaña; vie 27 Oda; dom 29 Marcha turca; lun 30 Nachtmusik; ids de los 4 últimos en `salida/bandeja/*bucle*.json` al terminar `salida/pruebas/bucle-pipeline.sh`) |
| 14 | ~~Compilación~~ | `compilar.mts` | largo 16:9 con Shorts | — | descartado (2026-11-12): los largos son nativos |

## Mecánicas de outliers (2026-11-26) — reglas para todo Short nuevo
Fuente: anatomía de 13 outliers (`/home/santiago/projects/yt/lab/viral-bolita-2026-11-26/ANATOMIA-OUTLIERS.md`, hojas en `hojas/`).
1. **Cambio de estado visible antes de 1 s** (un número que sube/baja, algo que se rompe o muere). Nuestros Shorts mostraban el mismo cuadro de t=0 a t=10 s.
2. **La regla se entiende sin leer** y hay **un número que cambia todo el video** (contador, vida, escalera de progreso).
3. **Pregunta de resultado** que el video responde ("Will it break out?", "How long until it explodes?"), no "comenta/vota". ≤ 12 palabras en pantalla, en inglés.
4. **Sin marca de agua ni tarjeta final; corte en bucle** al estado inicial.
5. Mecánicas con evidencia: contador exponencial hasta reventar (6,4 M · 7,0 M · 5,8 M) · romper/progreso numérico (11,6 M · 3,2 M) · pincho que mata + cementerio + escape (10,3 M) · lista de canciones que se llena con puntaje (15,1 M) · "let the marbles decide" sobre un dilema (16,7 M). El tráiler-al-largo rinde poco (×4).

| # | Formato | Plantilla | Qué es | Estado |
|---|---|---|---|---|
| 18 | **Rompe** | `rompe` (entrada propia) | bola encerrada en anillos de ladrillos con vida numerada; rompe capa a capa y escapa | v2 `DAvJRCSEkUg` sáb 05-12 12:00 (5 capas, números +30 %); v1 `ReNiHFlxUOQ` queda privada |
| 19 | **Dobla** | `dobla` (entrada propia) | cada rebote duplica; contador 1→978; el recipiente revienta | v2 `Nv4cWb0UlhI` dom 06-12 12:00 (llenado = cobertura visual, revienta lleno); v1 `5pPy1ees-Jw` queda privada |
| 20 | **Fusión 2048** | `fusion` (entrada propia) | iguales se fusionan; escalera 2…2048 arriba | `gRzaiLFkrOg` vie 04-12 12:00 (en prueba) |
| 22 | **Bucle en inglés** | `bola` + `juego: bucle` (`pregunta`/`cta` en inglés) | el mismo bucle de 20 s con "Which song is the ball playing? 🎵"; A/B de idioma intercalado (EN mié/vie/dom vs ES mar/jue/sáb, 18:00) | en prueba desde 02-12 (DECISIONES 01-12) |
| 21 | **Largo · Last One Standing** | `ultimo` (entrada propia) | 50 países en pantalla, la última de cada etapa queda eliminada con cartel; 49 etapas, 22 min, inglés | escrito y simulado; sin render |
Umbral del experimento: ≥ 3.000 vistas a 48 h o "se queda" ≥ 65 % → 3 piezas más en 7 días; si no, se archiva.

## Experimento "una canción, siete formatos" (11-16 → 11-22, 07:00)
Misma canción (transcripción de Santiago, compases 1–8 ×2, 80 bpm) en: bola adivina, bola apuesta, ritmo plano, ritmo figuras, máquina 3D, carrera v2 (cama musical) y colores (cama musical). Uno por día, siempre 07:00, del **11-11 al 11-17** (máquina el 11-15). Los 07:00 que ocupaban se movieron al 11-18/19/20/21. Se compara vistas 48 h, "se queda a ver" y comentarios: la única variable es el formato.

## Videos por formato

```json
{
  "version": 1,
  "revision": "2026-11-29",
  "videos": [
    { "formato": 1, "id": "wWkHMfYBX0g", "fecha": "2026-11-04", "nota": "bola Pachelbel crecer" },
    { "formato": 1, "id": "Z8-3_uzhpJs", "fecha": "2026-11-05", "nota": "bola escape 2" },
    { "formato": 1, "id": "Wav_W4VRJ_8", "fecha": "2026-11-07", "nota": "bola cisnes 3" },
    { "formato": 1, "id": "pZwZS5YXUP8", "fecha": "2026-11-08", "nota": "bola Para Elisa (último viejo)" },
    { "formato": 3, "id": "nJJ6-EY6jKg", "fecha": "2026-11-05", "nota": "carrera consolas" },
    { "formato": 3, "id": "XMNHIHXSLhM", "fecha": "2026-11-06", "nota": "carrera helados" },
    { "formato": 3, "id": "OzRnX27pawU", "fecha": "2026-11-08", "nota": "carrera celulares" },
    { "formato": 6, "id": "Zn66wjkNX0w", "fecha": "2026-11-04", "nota": "dato billón" },
    { "formato": 6, "id": "ELqZFQmmhHo", "fecha": "2026-11-06", "nota": "dato mantis" },
    { "formato": 6, "id": "tCaY7nso7CY", "fecha": "2026-11-07", "nota": "dato Cleopatra" },
    { "formato": 4, "id": "mBG93NTd51c", "fecha": "2026-11-09", "nota": "carrera estaciones" },
    { "formato": 2, "id": "vCBxbjwusnc", "fecha": "2026-11-10", "nota": "bola Para Elisa escape" },
    { "formato": 4, "id": "CvgoCXRxVCQ", "fecha": "2026-11-11", "nota": "carrera países" },
    { "formato": 7, "id": "6u43w_oAtTE", "fecha": "2026-11-10", "nota": "Bella Ciao, piano + bajo" },
    { "formato": 9, "id": "pi_-etXwymI", "fecha": "2026-11-11", "nota": "apuesta Marcha turca" },
    { "formato": 7, "id": "yO7rByQZW2k", "fecha": "2026-11-12", "nota": "Jingle Bells, campana" },
    { "formato": 8, "id": "bpZcIdShLpg", "fecha": "2026-11-13", "nota": "Still D.R.E." },
    { "formato": 10, "id": "ujPXyUS7ASY", "fecha": "2026-11-14", "nota": "Canon, 15:00" },
    { "formato": 4, "id": "5QFQ3xWI71c", "fecha": "2026-11-10", "nota": "carrera zodiaco, 07:00" },
    { "formato": 6, "id": "SKwduvciVTk", "fecha": "2026-11-11", "nota": "dato miel, 07:00" },
    { "formato": 6, "id": "E4wtIUfjZbE", "fecha": "2026-11-12", "nota": "dato Torre Eiffel, 07:00" },
    { "formato": 5, "id": "Hw8RS-K-KRM", "fecha": "2026-11-13", "nota": "carrera v2 superpoderes, 5 competidores, votación v1, 07:00" },
    { "formato": 12, "id": "yV2xgpjEOpY", "fecha": "2026-11-14", "nota": "batalla 4 colores, gana amarillo, votación v1, 07:00" },
    { "formato": 7, "id": "fHVj0At4E0U", "fecha": "2026-11-11", "nota": "DBGT adivina, 07:00" },
    { "formato": 9, "id": "iUBhm8a36Dc", "fecha": "2026-11-12", "nota": "DBGT apuesta, 07:00" },
    { "formato": 10, "id": "2p6VCKA2V9s", "fecha": "2026-11-13", "nota": "DBGT ritmo plano, 07:00" },
    { "formato": 11, "id": "7ja9SS_rMxA", "fecha": "2026-11-14", "nota": "DBGT ritmo figuras, 07:00" },
    { "formato": 13, "id": "poa80223y84", "fecha": "2026-11-15", "nota": "DBGT máquina 3D, 07:00" },
    { "formato": 5, "id": "4xZI3VplZw0", "fecha": "2026-11-16", "nota": "DBGT carrera (cama), 07:00" },
    { "formato": 12, "id": "oFa1laPNopI", "fecha": "2026-11-17", "nota": "DBGT colores (cama), 07:00" },
    { "formato": 11, "id": "V-geJGHFy48", "fecha": "2026-11-15", "nota": "Creep (notas de tutorial), 15:00" },
    { "formato": 6, "id": "dXorev0KyK8", "fecha": "2026-11-17", "nota": "dato primer sitio web 1991, 12:00" },
    { "formato": 4, "id": "xIVZYWIMeVM", "fecha": "2026-11-18", "nota": "carrera redes sociales, 12:00" },
    { "formato": 12, "id": "PxIwfqL-vx8", "fecha": "2026-11-19", "nota": "colores batalla 4, 12:00" },
    { "formato": 13, "id": "Liq64V3Kn34", "fecha": "2026-11-20", "nota": "máquina de canicas 3D, Oda a la alegría, 12:00 (ex prototipo privado)" },
    { "formato": 16, "id": "xJqtrarA79w", "fecha": "2026-11-23", "nota": "bucle 19 s: Para Elisa, 18:00" },
    { "formato": 14, "id": "ifYaoZV1jlU", "fecha": "2026-11-16", "nota": "LARGO Torneo de bolitas: 16 países, 10:33, lun 19:00" },
    { "formato": 17, "id": "JOzAjFGWNew", "fecha": "2026-11-24", "nota": "carrera remontada elige tu color: Colo-Colo/U/UC/Cobreloa, gana COLO-COLO, remontada a 18,1 s, 18:00" },
    { "formato": 17, "id": "i1ziHMpmE9o", "fecha": "2026-11-26", "nota": "carrera remontada elige tu color: Coca/Pepsi/Fanta/Sprite, gana PEPSI, remontada a 14,3 s, 18:00" },
    { "formato": 17, "id": "U3eOIC2cXJU", "fecha": "2026-11-28", "nota": "carrera remontada elige tu color: ARG/BRA/CHI/MEX, gana MÉXICO, remontada a 15,0 s, 18:00" },
    { "formato": 16, "id": "d5aguS65OdI", "fecha": "2026-11-25", "nota": "bucle 20 s · En la gruta del rey de la montaña (Grieg), 18:00" },
    { "formato": 16, "id": "8qARUo-q1M8", "fecha": "2026-11-27", "nota": "bucle 20 s · Oda a la alegría, 18:00" },
    { "formato": 16, "id": "8SOnngr9G-g", "fecha": "2026-11-29", "nota": "bucle 20 s · Marcha turca, 18:00" },
    { "formato": 16, "id": "JR6eqkaAoBI", "fecha": "2026-11-30", "nota": "bucle 20 s · Pequeña serenata nocturna, 18:00" },
    { "formato": 16, "id": "GvE6pD-WxdY", "fecha": "2026-12-01", "nota": "bucle 20 s · Marcha nupcial (Mendelssohn), 18:00" },
    { "formato": 16, "id": "1vL9XGTqwso", "fecha": "2026-12-02", "nota": "bucle 20 s · The Entertainer (Joplin), 18:00 · DESPROGRAMADO 01-12 (reemplazado por versión EN)" },
    { "formato": 16, "id": "uc8gE2EvEfE", "fecha": "2026-12-03", "nota": "bucle 20 s · Canción de cuna (Brahms), 18:00" },
    { "formato": 16, "id": "vv0pnCu23jU", "fecha": "2026-12-04", "nota": "bucle 20 s · Minueto en Sol (BWV Anh. 114), 18:00 · DESPROGRAMADO 01-12 (reemplazado por versión EN)" },
    { "formato": 16, "id": "UEQ4WMUfhbo", "fecha": "2026-12-05", "nota": "bucle 20 s · Greensleeves, 18:00" },
    { "formato": 16, "id": "QN4lOKkU-Zg", "fecha": "2026-12-06", "nota": "bucle 20 s · Noche de paz (Gruber), campana, 18:00 · DESPROGRAMADO 01-12 (reemplazado por versión EN)" },
    { "formato": 22, "id": "FtLksXa4Xzc", "fecha": "2026-12-02", "nota": "bucle EN The Entertainer" },
    { "formato": 20, "id": "gRzaiLFkrOg", "fecha": "2026-12-04", "nota": "fusión 2048 12:00" },
    { "formato": 22, "id": "G6YFjyviEi0", "fecha": "2026-12-04", "nota": "bucle EN Minueto en Sol" },
    { "formato": 18, "id": "DAvJRCSEkUg", "fecha": "2026-12-05", "nota": "rompe v2 12:00" },
    { "formato": 19, "id": "Nv4cWb0UlhI", "fecha": "2026-12-06", "nota": "dobla v2 12:00" },
    { "formato": 22, "id": "niS1LRuVayo", "fecha": "2026-12-06", "nota": "bucle EN Noche de paz" }
  ]
}
```

## Mediciones
### ⚠ INVERTIDA (corregida 2026-11-30, ver más abajo) — 2026-11-12 — "Se queda a ver" (Studio, `retencion-studio.mjs`; meta >= 55 %)
| Formato | Video (id) | Se queda a ver | Vistas |
|---|---|---|---|
| 2 bola "primer segundo" | vCBxbjwusnc | 43,1 % | 1.0K |
| 4 carrera "primer segundo" | 5QFQ3xWI71c (zodiaco, 07:00) | 75,4 % | 864 |
| 4 carrera "primer segundo" | mBG93NTd51c (estaciones) | 54,2 % | 290 |
| 4 carrera "primer segundo" | CvgoCXRxVCQ (países) | 50,7 % | 1.0K |
| 7 adivina (dominio público) | 6u43w_oAtTE (Bella Ciao) | 44,9 % | 1.1K |
| 7 adivina | yO7rByQZW2k (Jingle Bells) | 44,0 % | 967 |
| 7 adivina (DBGT) | fHVj0At4E0U | 37,9 % | 1.2K |
| 9 apuesta | pi_-etXwymI (Marcha turca) | 54,8 % | 982 |
| 9 apuesta (DBGT) | iUBhm8a36Dc | 33,3 % | 12 (muy reciente) |
| 1 bola clásica (vieja) | 6T5zmMoG93A (marcha crecer) | 59,7 % | 956 |
Lectura: carrera "primer segundo" promedia ~60 % (rango 51-75 %), la mejor; apuesta ~55 % con una muestra; adivina 38-45 %, bajo la meta; bola 43 %. n pequeño: no decide nada hasta la revisión del 11-29.

### 2026-11-30 — CORRECCIÓN: "se queda a ver" re-medido (Studio, script arreglado)
`retencion-studio.mjs` imprimía en "stayed" el % de "Swiped away" (Studio escribe el número ANTES de la etiqueta: `28.2% / Stayed to watch / 71.8% / Swiped away`). Todas las cifras de la tabla del 11-12 estaban **invertidas** (= desliza). Prueba: `salida/revisiones/capturas/retencion-JOzAjFGWNew.png` (28,2 % bajo "Stayed to watch"; el script ahora imprime 28.2 %). Valores reales a 30-11 (n pequeño; vistas a hoy):
| Formato | Video (id) | Se queda (real) | antes anotado |
|---|---|---|---|
| 2 bola "primer segundo" | vCBxbjwusnc (Para Elisa 2 bolitas) | 56,6 % | 43,1 % |
| 4 carrera "primer segundo" | 5QFQ3xWI71c (zodiaco) | **24,8 %** | 75,4 % |
| 4 carrera "primer segundo" | mBG93NTd51c (estaciones) | 45,4 % | 54,2 % |
| 4 carrera "primer segundo" | CvgoCXRxVCQ (países) | 49,6 % | 50,7 % |
| 7 adivina | 6u43w_oAtTE (Bella Ciao) | 55,3 % | 44,9 % |
| 7 adivina | yO7rByQZW2k (Jingle Bells) | 56,5 % | 44,0 % |
| 7 adivina (DBGT) | fHVj0At4E0U | 62,5 % | 37,9 % |
| 9 apuesta | pi_-etXwymI (Marcha turca) | 46,1 % | 54,8 % |
| 9 apuesta (DBGT) | iUBhm8a36Dc | 61,5 % (24 vistas) | 33,3 % |
| 1 bola clásica (vieja) | 6T5zmMoG93A | 41,4 % | 59,7 % |
Otros (30-11): bucle "¿Qué canción toca la bolita?" 56,4 / 54,4 / 54,4 / 60,5 / 55,8 % (23→30-11; % visto API 83, 74, 83, —, —); "Elige tu color" con remontada 28,2 / 18,7 / 35,3 %. Datos 11-04→11-08 re-medidos: billón 56,5, mantis 46,7, escape 44,2, consolas 40,2, Cleopatra 36,0, helados 31,2 (las cifras del 11-08 en `salida/revisiones/2026-11-08.md`/META-REFERENTE ya eran de "se queda", no invertidas, salvo diferencias de fecha de lectura).
**Lectura corregida:** lo que gana es **adivina/canción (55–62 %)**, no carrera. La carrera "primer segundo" promedia ~40 % (25–50 %), la peor, y la apuesta ~46 %. La conclusión del 11-12 ("carrera la mejor, adivina bajo la meta") era **falsa y se invierte**. Las cifras del bucle y de "Elige tu color" anotadas el 26-11 (56,6 / 54,4 / 27,8 %) estaban bien (se corrigieron a mano ese día): la decisión del bucle se sostiene, ahora con más evidencia.

### 2026-12-01 — Lectura del mes por formato (Analytics API 01→30-11, Shorts; vistas a hoy)
| Formato | n | Vistas medianas | % visto (mediana) | Se queda (Studio) | Subs / 1.000 vistas |
|---|---|---|---|---|---|
| 16 bucle "¿qué canción?" | 3 | 1.149 | 82,6 % | 54–60 % | 1,7 |
| 7 adivina (dominio público) | 3 | 1.231 | 66,4 % | 55–62 % | 1,1 |
| 1 bola vieja | 4 | 1.280 | 52,6 % | 41 % | 1,0 |
| 10 ritmo plano | 2 | 1.298 | 50,6 % | — | 3,9 |
| 4 carrera "primer segundo" | 4 | 588 | 68,0 % | 25–50 % | 0,4 |
| 17 "Elige tu color" remontada | 3 | 622 | 82,2 % | 19–35 % | 0,5 |
| 12 colores | 3 | 220 | 61,0 % | — | 0 |
| 6 dato | 6 | 182 | 62,7 % | 36–57 % | 1,6 |
| canal (todos los Shorts) | 41 | 1.032 | — | — | — |
Lectura: ningún formato rompe el techo de ~1.300; el bucle sube el % visto sin subir vistas. Prueba siguiente: idioma (formato 22) y mecánicas 18–20.

### 2026-12-07 — Lectura A/B de idioma (bucle) y mecánicas de outliers (vistas Data API + "se queda" de Studio)

| Video | Formato | Publicado | Vistas | Se queda |
|---|---|---|---|---|
| `DAvJRCSEkUg` | rompe v2 (EN) | sáb 05 12:00 | 3.099 (~36 h) | 63,3 % |
| `Nv4cWb0UlhI` | dobla v2 (EN) | dom 06 12:00 | 2.325 (~12 h) | 55,7 % |
| `gRzaiLFkrOg` | fusión 2048 (EN) | vie 04 12:00 | 1.355 (~60 h) | 32,6 % |
| `FtLksXa4Xzc` · `G6YFjyviEi0` · `niS1LRuVayo` | bucle EN | mié/vie/dom 18:00 | 1.258 · 1.050 · 1.140 | 42,4 · 41,4 · 43,3 % |
| `GvE6pD-WxdY` · `uc8gE2EvEfE` · `UEQ4WMUfhbo` | bucle ES | mar/jue/sáb 18:00 | 1.215 · 1.085 · 1.108 | 52,1 · 54,1 · 47,0 % |

Veredicto: **rompe ✅, dobla ✅ (por trayectoria), fusión ❌ (se mata), idioma = sin efecto → bucle en español.** Decisión completa en `docs/DECISIONES.md` (07-12).

## Reglas de esta tabla
- Al programar un video de un formato nuevo o en prueba, se agrega una línea al JSON (formato, id, fecha de publicación, nota).
- Un formato nuevo entra a la tabla de formatos con "prototipo" y pasa a "en prueba" con su primer video publicado.
- La revisión del 11-29 escribe aquí el veredicto por formato (duplicar / mantener / matar) y lo copia a `docs/DECISIONES.md`.
