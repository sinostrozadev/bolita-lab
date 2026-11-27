# Revisión 2026-11-26 — "buscar un viral": anatomía de outliers y 3 Shorts candidatos (privados)

## Detectado
- 10 de 13 Shorts outliers del nicho (1,2–60 M de vistas, mirados cuadro a cuadro) muestran un cambio de estado antes de 1 s, una regla que se entiende sin leer, un número que cambia todo el tiempo y una pregunta de resultado; 3–12 palabras en pantalla; casi todos en bucle.
- Los nuestros: mismo cuadro de t=0 a t=10 s, 10–30 palabras, ningún número que cambie antes de 2 s, "comenta/vota" en vez de pregunta de resultado, tarjeta de marca al final.
- Variantes del 19-11: bucle `xJqtrarA79w` 1.157 vistas con 84 % visto (récord de % visto, mismas vistas); `d5aguS65OdI` 1.000 a 18 h; remontada `JOzAjFGWNew` 493 y 0 comentarios. 67 % de las vistas del feed son de Chile.
- Largo `Sz2GoSvspmA`: 15 vistas, 0 del feed. El modelo (AlgoRaces 1,47 M) tiene las 50 en pantalla en t=0 y elimina una cada ~30 s con cartel; el nuestro, 10 por carrera y primera eliminación a los 2:35, en español.

## Mejorado
- Nada en producción (programación y plantillas existentes intactas; render de prueba de `2026-11-27-bola-bucle-ode` con `src/index.ts` OK).

## Herramientas exploradas
- Navegador headless propio (Playwright) para capturar fotogramas de Shorts ajenos: `lab/viral-bolita-2026-11-26/captura.mjs` y `hoja.mjs`.
- `scripts/hoja-viral.mts` (hoja de contacto cada 0,5 s), `scripts/meta-viral.mts` (título EN + `localizations.es` + categoría por API sin tocar privacidad), `herramientas/navegador/subir-viral-privado.sh` (subida privada sin pasar por el diario).
- La API rechaza `defaultAudioLanguage: zxx` ("The request metadata is invalid"); Analytics no entrega impresiones/CTR ni "viewed vs swiped away".

## Agregado
- Plantillas nuevas aisladas (entrada propia en `src/entradas/`): `rompe`, `dobla`, `fusion` (Shorts) y `ultimo` (largo "last one standing", sin render).
- 3 Shorts PRIVADOS SIN FECHA: rompe `ReNiHFlxUOQ`, dobla `5pPy1ees-Jw`, fusión `gRzaiLFkrOg`. mp4 y hojas en `Descargas\bolita-prototipo\`.
- Documento: `/home/santiago/projects/yt/_propuestas/2026-11-26-viral-bolita-lab.md`.

## Pendiente
- Santiago: ver los 3 privados y aprobar el lanzamiento (uno por día 12:00; umbral 3.000 vistas a 48 h; duplicar solo lo que pase).
- `dobla` v2 (el recipiente revienta viéndose medio lleno). Mecánicas sin construir: pincho que mata + cementerio; lista de 6 canciones.
- Largo `ultimo`: primera prueba de 90 s y revisión visual (comandos en el documento §5.3). Carátulas GPT pedidas 26-11 11:34, sin llegar a las 15:20.
- Decidir inglés por defecto en texto y títulos.

---

# Revisión 2026-11-26 noche — hito del jueves: semana lun 30-11 → dom 06-12 asegurada

## Detectado
- Lectura de 48 h de las dos apuestas de Shorts de la semana 23→29: "¿Qué canción toca la bolita?" (bucle) gana. Para Elisa `xJqtrarA79w` 1.157 vistas (84 % visto) y Montaña `d5aguS65OdI` 1.000 a 1 día. "Elige tu color" con remontada `JOzAjFGWNew` hizo 493 vistas y 0 comentarios. Por eso la semana 30-11 → 06-12 va entera con bucle.
- El revisor independiente rechazó 2 de 6 guiones en la ronda 1, y ninguno por la melodía. "Estrellita" (Mozart K. 265) quedó fuera por ser canción infantil (riesgo de que YouTube marque el canal como "hecho para niños", B9). "Noche de paz" quedó fuera porque el sufijo del título ("ya huele a diciembre") regalaba la respuesta (B3).
- La autocorrelación casera confunde la altura cuando dos notas se pisan (quintas y la campana, que suena largo) y da falsos fallos. Goertzel, que mide si la nota esperada domina a sus vecinas y tiene ataque, sí sirve para revisar el audio de un render.
- El piloto estaba en Studio de En Números Rojos ("Oops, you don't have permission" en la URL de Bolita). El `subir-studio.mjs` de Bolita no asegura el canal por sí solo.

## Mejorado
- Melodías verificadas por script contra el MIDI de dominio público de Mutopia, con la voz superior por instante de ataque. Cada ficha queda en `contenido/partituras/bucle-<slug>.json` con la fuente, el pasaje, la transposición y los nombres de las notas.
- Estrellita reemplazada por la Marcha nupcial de Mendelssohn, aprobada en la ronda 2. Noche de paz pasó a "· ¿la sabes?", también aprobada en la ronda 2.
- Renders hechos en local con `flock -w 7200 /tmp/bolita-render.lock` (≈ 1 min por Short, disco C: 9–10 GB libres). Para estos Shorts conviene más que la nube, que obliga a hacer push y luego bajar el artifact.

## Herramientas exploradas
- Parser MIDI en Python puro (sin pip) y extractor de la voz superior. Están en el scratchpad de la sesión, que se borra; la receta va en la skill `guiones-de-video`.
- Revisión de audio de un render con Goertzel: nota esperada frente a ±1–2 semitonos, más el ataque. Dio 28/28, 72/72, 27/27, 64/64 y 37/37. En la campana (Noche de paz) dio 44/46: dos notas de paso cortas quedan tapadas por la cola de la nota anterior, aunque el ataque sí está.
- La búsqueda de Mutopia (`make-table.cgi?searchingfor=`) no tiene Jingle Bells, Cascanueces ni Can-can. Sí tiene Joplin, Mendelssohn, Gruber, Brahms, el Minueto BWV Anh. 114 y Greensleeves.

## Agregado
- 6 guiones de bucle con su veredicto en `salida/revisiones/guiones/`: Marcha nupcial, The Entertainer, Canción de cuna de Brahms, Minueto en Sol, Greensleeves y Noche de paz. Los 6 tienen mp4 en la bandeja y su hoja de contacto.
- `salida/tmp/subir-semana-2026-11-30.sh`: sube los 6 con un solo lock del piloto. Asegura el canal con `retencion-studio.mjs` y comprueba `#entity-name` antes de cada subida.
- Estrellita queda en `contenido/reserva/` (descartada por B9).

- **Programados y verificados por API** (private + publishAt 21:00Z = 18:00 Chile): mar 01 `GvE6pD-WxdY`, mié 02 `1vL9XGTqwso`, jue 03 `uc8gE2EvEfE`, vie 04 `vv0pnCu23jU`, sáb 05 `UEQ4WMUfhbo`, dom 06 `QN4lOKkU-Zg`. Con esto la semana lun 30-11 → dom 06-12 queda completa (lun 30 `JR6eqkaAoBI` ya estaba).

## Pendiente
- Comentario fijado con la respuesta el día de salida de cada bucle (la API da 403 en videos privados): Marcha nupcial (01-12), The Entertainer (02-12), Canción de cuna de Brahms (03-12), Minueto en Sol de Petzold/Bach (04-12), Greensleeves (05-12) y Noche de paz (06-12). Para leer la respuesta: `contenido/partituras/bucle-*.json`.
- `herramientas/navegador/retencion-studio.mjs` imprime en "stayed" el % de "Swiped away", porque Studio pone el número ANTES de la etiqueta. Hay que arreglar la regex antes de la lectura del 28-11 y del 03-12. Los valores del 12-11 en `docs/FORMATOS.md` pueden estar invertidos.
- Lectura del largo `Sz2GoSvspmA` el sáb 28-11. Decisión de Santiago sobre los 3 prototipos (ranuras de vie 04 y sáb 05 a las 12:00 reservadas).
- El piloto quedó en Studio de Bolita Lab: la próxima sesión de otro canal tiene que volver a asegurar el suyo.
