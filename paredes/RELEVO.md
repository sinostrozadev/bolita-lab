# RELEVO — Bolita Paredes (para retomar)

**Última actualización:** 2026-12-21 madrugada · v0.6 · EN PRODUCCIÓN dentro del repo del canal
(`sinostrozadev/bolita-lab`, carpeta `paredes/`; el repo viejo `bolita-paredes` quedó congelado en `f0b5a47`).

## Producción (desde 2026-12-20)
- **Short (pozo 9:16): aprobado como formato.** Guion `contenido/semana/AAAA-MM-DD-HHMM-paredes-<slug>.json` → `semana.yml` →
  `.github/workflows/producir-paredes.yml` (Godot 4.8 descargado, xvfb + llvmpipe, 1080×1920 60 fps, chequeo de hash de la
  partida contra `props.hash`, DURACIÓN, pentatónica, pico; `subir=true` → `scripts/subir-nube.mts`). ~5 min por Short.
- **Elegir partidas:** `python3 production/selector.py --variantes production/variantes-pozo.json --semillas 120 --desde …`
  (criterio escrito en el archivo). Cada guion lleva `variacion` (tema, muro, paleta, gancho) y `seleccion`.
- **Determinismo entre máquinas verificado:** mismo hash en el PC y en Actions.
- **Largo (túnel 16:9, perfil `largo`, plantilla de guion `paredes-largo`):** APROBADO 21-12, sáb 26-12 19:00 (`contenido/semana/2026-12-26-1900-paredes-largo-10-muros.json`). `semana.yml` lo despacha a `producir-paredes-largo.yml` con subida (carátula provisional; la GPT en `contenido/caratulas/<clave>.png` dispara la pasada `subir-nube.mts caratula`). Antes: `producir-paredes-largo.yml` lo renderiza completo
  (1920×1080 30 fps, hoja de 48, espectrograma) desde `contenido/prototipos/paredes/largo-*.json`. v0.6: energía 70 al
  entrar a cada etapa + `etapas.gasto_mult` calibrado + rescate bajo 15 (2/etapa); lote 60: 48 % victorias, mediana de
  la energía mínima por etapa 26–34; apertura de 5 s, marcador de etapa fijo, resumen de 3 s por muro, color = golpes
  necesarios, grave corto. Carátula: `production/PEDIDO-bolita-lab-paredes-largo-10-muros.md` (sin enviar).

## Estado
- **Simulación** determinista (`core/sim.gd`, motor 0.3.0):
  - 60 Hz; hash SHA-256 de un checkpoint por segundo;
  - perfiles `tunel` / `pozo` / `largo` en `config/perfiles/`.
- **Visor** (`presentation/viewer.gd`):
  - **túnel 16:9:** el perfil `tunel` corto o el `largo` por etapas;
  - **pozo 9:16:** el Short.
- **v0.3 nuevo:**
  - **muro por capas que contraataca:** 5 losas, escombros al caer cada una, empuje ×1,8 y núcleo de acero. La pelea
    final pasó de ~23 s a ~11–12 s;
  - **un rótulo grande a la vez, con cola;**
  - **largo por etapas ganable:** 10 etapas con tema, muro propio y recompensa; vida en potencia que sigue al daño;
  - **rendimiento:** índices ordenados por y; 30.000 paredes a 52–93× tiempo real.
- **v0.5 nuevo (pantalla del largo):**
  - **números:** en el túnel (perfiles `largo` y `tunel`) la vida de los ladrillos comunes se lee solo por color y grietas;
    número solo en jefes, muros y el ladrillo que la bola está golpeando (uno, 0,6 s). El pozo conserva la regla vieja
    (`--numeros=duros|golpeado` en el visor; `NUMEROS=` en `render.sh`);
  - **medida nueva:** `render.sh` guarda los números dibujados por cuadro (`salida/demo/numeros-*.csv`, `VIEW_LOG`) e
    imprime `NUMEROS por cuadro`. Clip del largo (semilla 6, s 440–518): **antes mediana 48,5 · p90 97 · máx 109;
    después mediana 2 · p90 3 · máx 4**. Túnel corto (semilla 21): mediana 2, máx 3;
  - **ladrillos grandes en el largo:** 6 columnas × 12 filas por tramo (1,5× más altos y anchos) en vez de 9 × 18; cada
    ladrillo vale 1,85× los golpes (`vida_por_dano.golpes_mult`) y la tabla de daño se lee a escala (`escala_fila` 1,5).
    Elegido frente a la malla fina porque en la hoja se distinguen ladrillos, colores y pasillos; la cámara más cerca no
    se probó (en el túnel el ancho completo del pozo ya ocupa el alto del cuadro: acercarla exigiría seguir a la bola
    a lo ancho y se pierden los rebotes);
  - **render:** tramos iguales de ≤ 15 s para que el último empiece antes del final (la pantalla final ya no se
    recorta) y **comprobación de duración** (`DURACIÓN OK/MAL`, sale con error si faltan cuadros);
  - **sonido del muro/jefe:** máximo 6 golpes/s; los que caen entre medio se acumulan y suben la intensidad del
    siguiente (hasta +6 dB).
- **v0.4 nuevo:**
  - **largo:** vida de las paredes = daño esperado × golpes (2,3 → 0,7 dentro de cada etapa), gasto creciente por
    etapa, muro que aprieta (gasto que sube con cada segundo de pelea), núcleo de etapa del 35 %, E10 más suave;
  - **pozo:** núcleo chico y duro + muro que aprieta;
  - **rótulo del muro:** solo se dibuja sobre la parte visible del muro; si asoma menos de ~100 px, todavía no sale;
  - **sonido verificado** (ver DISENO §Sonido): 3 sonidos desafinados corregidos y tope de 10 voces;
  - **determinismo:** 20 semillas × 3 perfiles, dos procesos, 8 hilos contra 1 hilo (`taskset -c 0`): 60/60 hashes
    idénticos.
- **Los hashes cambiaron en la v0.3** por el muro nuevo, como era de esperar. La optimización sola no los cambió:
  240/240 idénticos, en el commit «Rendimiento…».
- **Tests** (`tests/test_runner.gd`): 9 casos, todos pasan (166 comprobaciones).
  - determinismo;
  - semillas distintas;
  - siempre termina;
  - los perfiles terminan;
  - el largo tiene etapas, un muro por etapa y miles de paredes;
  - termina sin derrota posible;
  - la bola no sale;
  - la trampa roba;
  - el núcleo resiste y la capa rota suelta escombros.

## Cómo correr (desde la raíz del repo)
```bash
G=/home/santiago/projects/yt/lab/godot-batalla/bin/Godot_v4.8-stable_linux.x86_64
$G --headless --path . -s tests/test_runner.gd
$G --headless --path . -s production/sim_cli.gd -- --seed=6 --perfil=largo --trace
$G --headless --path . -s production/bench.gd -- --perfil=largo --segundos=300 --ov='{"etapas":{"n":72}}'   # velocidad
PERFIL=tunel production/run_batch.sh 120 1 8 salida/lote-tunel        # OV='{json}' para probar balance sin tocar archivos
PERFIL=pozo  production/run_batch.sh 120 1 8 salida/lote-pozo
PERFIL=largo production/run_batch.sh 60 1 8 salida/lote-largo
PERFIL=largo DESDE_S=125 HASTA_S=200 production/render.sh 6 h nombre   # tramo del largo en túnel
DESDE_S=15 INTRO=1 production/render.sh 10 v nombre                    # Short del pozo
```
- **`render.sh`:**
  - graba en tramos de 15 s (cada .avi < 50 MB);
  - normaliza a −15 LUFS y hace la hoja de 16 cuadros;
  - `PERFIL` vale `tunel` por defecto en h y `pozo` en v;
  - en vertical escribe un `override.cfg` temporal: **no correr dos renders a la vez.**

## Números (`salida/lote-*/resumen.txt`, v0.4)

| | Túnel (120) | Pozo (120) | Largo por etapas (60) |
|---|---|---|---|
| Victorias | 52 % | 53 % | 43 % (v0.5) |
| Duración, mediana (p10–p90) | 69 s (56–83) | 43 s (28–57) | 9,0 min (3,5–13,2); máximo 15,1 |
| Paredes rotas / total | 490 / ~982 | 415 / ~742 | ~1.840 / ~4.165 |
| Llegan al muro final | 79 % | 98 % | 43 % |
| Derrotas con el muro (final, o de su etapa en el largo) bajo 15 % | 25 % | **30 %** | **37 %** (13 de 35) |
| **Pelea final / duración (mediana, p90)** | 17 %, 25 % | **15 %, 22 %** | — |
| Mejoras sin contar energía (mediana) | 8 | 9 | 30 (se roban 13) |
| Tiempo muerto | 0 s | 0 s | 0 s |

- **Largo v0.5 (ladrillos grandes, 60 semillas):** 43 % victorias; 10,3 min de mediana (p10 4,0 · p90 13,7 · máx 16,9);
  ~2.068 paredes (860 rotas de mediana); derrotas por etapa E1 3 · E2 3 · E3 5 · E4 3 · E5 2 · E6 4 · E7 2 · E8 5 ·
  E9 0 · E10 7 (máximo 21 %); 9 de 34 derrotas (26 %) con el muro de su etapa bajo 15 %.
- **Largo, golpes por pared común** (mediana por cuartil de etapa): v0.4 3 · 2 · 2 · 1; **v0.5 4 · 3 · 3 · 2** (cada
  ladrillo grande reemplaza a ~2 chicos).
- **Clips v0.4** (`salida/demo/`):
  - `bolita-paredes-largo-etapa7.mp4` (v0.5, ladrillos grandes): semilla 6, segundos 440–518 (78 s). Etapa 7 BOMBAS,
    jefe y muro de la etapa 7, que cae con energía de sobra; entra a la etapa 8. Con el balance nuevo la semilla 6
    muere más tarde (s 615, etapa 8): este tramo ya no es el de más apuro;
  - `bolita-paredes-pozo-short.mp4`: semilla 47 desde el segundo 20 con intro (30 s). Gana MULTIBOLA y +35 % DAÑO,
    pierde DAÑO dos veces antes del muro; la pelea es 7,3 s (24 % del clip); pierde con el muro en 5 (2 %).
## Escala y rendimiento (headless)
- **Antes de la optimización:** 28.182 paredes a 3,7× tiempo real. 2.829 paredes a 33×.
- **Después:** 28.182 paredes a 84×; 29.977 paredes a 93× en un tramo de 5 min.
- **Partida completa con 29.977 paredes** (72 etapas, energía infinita salvo el gasto por etapa): 53 min simulados y
  8.558 paredes rotas en 61,6 s de cálculo, o sea 52× tiempo real. Termina por el gasto por etapa.
- **Render:** el costo no depende del total de paredes. 75 s de clip tardan ~300 s porque se re-simula hasta el
  segundo 125 en cada tramo.

## Qué falta / ideas siguientes
1. **Largo:**
   - con ladrillos grandes casi todos piden 3–5 golpes y caen en la misma franja de color (magenta): el color distingue
     poco. Probar una paleta relativa a la etapa o más franjas;
   - el número del ladrillo golpeado es chico (16 px); si no se lee en móvil, subirlo;
   - para un clip con apuro de la semilla 6 hay que ir a la etapa 8 (s 540–618);
   - la tabla de daño se midió con la malla fina: si se cambian las mejoras o el nivel, volver a medirla.
2. **Túnel corto (perfil `tunel`):** ya muestra pocos números (mediana 2), pero sigue con la malla fina de 9 columnas;
   llevarlo a ladrillos grandes exige rebalancear ese perfil.
3. **Sonido:** sigue sin oírse. La pelea con el jefe aún forma un colchón grave (notas de 0,55 s que se solapan) aunque
   ahora sean ≤ 4 golpes/s (antes mediana 3, máx 6; la cifra de «14/s» del informe anterior estaba sobrestimada: salió
   de mirar el espectrograma, no del registro).
4. **Determinismo entre máquinas distintas:** no verificado (sí entre procesos e hilos).
