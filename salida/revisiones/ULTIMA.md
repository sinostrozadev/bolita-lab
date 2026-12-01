# Revisión 2026-12-01 (mar, madrugada) — mejora diaria

> Orden de Santiago (30-11): "encárgate de hacer virales… aplica mejoras cada día… renderízalos desde github". Agente de mejora de Bolita Lab.
> Datos: 68 subs, 51.449 vistas. Analytics API 01→30-11 por video (41 Shorts).

## Detectado
- **Techo común de ~1.000–1.250 vistas en TODOS los formatos.** Mediana del canal 1.032. Por formato (mediana · % visto · subs por 1.000 vistas):
  bucle "¿qué canción?" 1.149 · 83 % · 1,7 | adivina (dominio público) 1.231 · 66 % · 1,1 | bola vieja 1.280 · 53 % · 1,0 |
  ritmo plano 1.298 · 51 % · 3,9 (n=2) | carrera "primer segundo" 588 · 68 % · 0,4 | "Elige tu color" 622 · 82 % · 0,5 | colores 220 · 61 % · 0 | dato 182 · 63 % · 1,6.
  Subir el % visto al 83 % (bucle) no movió las vistas: el freno no es la retención dentro del video sino el grupo de prueba
  (Short en español, canal chico). Los 13 outliers del nicho son en inglés y con audiencia global.
- Prototipos: **rompe** tenía números chicos (~53 px en 1080; ilegibles en el celular); **dobla** reventaba viéndose medio
  lleno: el "lleno" era la suma de áreas de las bolas y el montón de bolitas de 11 px se comprimía (solapes) → 72 % de "área" con el recipiente a la mitad.
- Fusión revisada entera (fotogramas cada 0,5 s + perfil de audio): sin defectos; queda tal cual.
- Gotcha: `videos.list` justo después de `videos.update` devuelve a veces el snippet viejo (caché). Reverificar unos segundos después.
- Gotcha: la subida por Studio falló una vez con "no estoy en el canal" (Studio en otro canal de la cuenta); `retencion-studio.mjs` lo dejó en Bolita y el reintento pasó.

## Mejorado
- **rompe v2** (`DAvJRCSEkUg`): 5 capas en vez de 6 (anillos más gruesos) y letra de los números con tope 86 px (antes 62; factor 1,0 del grosor): +30 % de tamaño, menos números amontonados. Semilla 1247 (drama 7,9: 1.ª rotura 0,49 s, sale a 18,9 s).
- **dobla v2** (`Nv4cWb0UlhI`): llenado = **cobertura visual real** (rejilla de 18 px; lo solapado no cuenta doble), meta 80 %; radio mínimo 11→15 px; achique 0,88. Ahora revienta con el recipiente lleno ~85 % de alto (verificado en fotogramas). Semilla 12, estalla a 19,1 s con 741 bolas.
- **Bucle en inglés** para A/B de idioma: The Entertainer, Minueto en Sol y Noche de paz renderizados en GitHub Actions (3 runs de ~2,5 min, 4 fragmentos).
- `subir-viral-privado.sh` acepta `GUIONES=<carpeta>`; script nuevo `scripts/publicar-viral.mts` (título sin hashtags, descripción + hashtags, tags, idioma, localización es y publishAt en una llamada; rechaza títulos con PRUEBA/TMP).

## Herramientas exploradas
- YouTube Analytics API `reports.query` con `dimensions=video` (views, averageViewPercentage, subscribersGained) para la tabla por formato en una sola llamada.
- `producir.yml` por `workflow_dispatch` con guion explícito de `contenido/prototipos/…`: 2,5 min por Short con 4 fragmentos (el PC no interviene).

## Agregado
- Programados (verificados por API): fusión `gRzaiLFkrOg` vie 04-12 12:00 · rompe v2 `DAvJRCSEkUg` sáb 05-12 12:00 · dobla v2 `Nv4cWb0UlhI` dom 06-12 12:00 · bucles EN: The Entertainer `FtLksXa4Xzc` mié 02-12 18:00 · Minueto en Sol `G6YFjyviEi0` vie 04-12 18:00 · Noche de paz `niS1LRuVayo` dom 06-12 18:00 (las versiones ES `1vL9XGTqwso`, `vv0pnCu23jU`, `QN4lOKkU-Zg` quedaron privadas sin fecha; no se borró nada).
- Bloque "Mejora diaria" en `docs/PLAN-SEMANAL.md` (qué se prueba cada día hasta el dom 06-12; lecturas jue 03-12 y lun 07-12) y decisión con umbrales en `docs/DECISIONES.md`.

## Pendiente
- **Comentarios fijados de los bucles:** el día de salida se fija solo la PREGUNTA (sin revelar la canción); la respuesta se fija al día siguiente (decisión de la sesión principal, 01-12). En los EN, la pregunta en inglés. Respuestas en `contenido/partituras/bucle-*.json`. La API da 403 en privados: se hace tras publicarse.
- Tokens OAuth vencen el mié 02-12 ~22:27: los renueva la sesión principal, no el agente del canal.
- Lectura parcial del idioma jue 03-12 ≥ 20:00; final lun 07-12 20:00 (umbrales en DECISIONES 01-12).
- fusion/rompe/dobla aún no se renderizan en la nube (entrada propia; `producir.yml` solo conoce las plantillas del diario). Siguiente paso técnico si alguna mecánica pasa el umbral.
- Siguiente mejora en cola si el idioma no mueve la aguja: cambio de estado visible antes de 1 s en el bucle (contador de notas o figura que se dibuja).
