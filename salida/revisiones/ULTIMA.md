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
