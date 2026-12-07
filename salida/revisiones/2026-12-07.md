# Revisión 2026-12-07 (lun, madrugada) — semana 07→13 armada y lectura de la prueba de idioma + mecánicas

> El ritual del jue 03 no corrió: a las 00:30 del lun 07 no había nada programado para la semana. Agente de Bolita Lab (orden de Santiago: "pon a generar todos los videos de la semana").

## Detectado
- **Idioma sin efecto:** bucle EN (mié/vie/dom) mediana 1.140 vistas, se queda 41–43 %; bucle ES (mar/jue/sáb) mediana 1.108, se queda 47–54 %. EN/ES = 1,03 → el idioma no es la palanca; EN retiene peor.
- **Dos mecánicas rompen el techo de ~1.100 por primera vez:** rompe v2 `DAvJRCSEkUg` 3.099 vistas a ~36 h (se queda 63,3 %); dobla v2 `Nv4cWb0UlhI` 2.325 a ~12 h (55,7 %; 2,5 K una hora después). Fusión `gRzaiLFkrOg` 1.355 a 60 h (32,6 %) → se mata.
- `dobla` con regla ×3 llena demasiado rápido: el estallido cae a ~13–14 s con cualquier radio/achique (criterio de búsqueda pide 15,5–20 s). Se aceptó (video de 15 s).
- `rompe` forma `anillos` es determinista (todas las semillas dan lo mismo) y sin "casi" → mal puntaje de drama; se reemplazó por ladrillos de 7 capas.
- Studio quedó varias veces en el canal En Números Rojos mientras subíamos (otro proceso usa el piloto sin lock y navega a páginas de comentarios): 2 subidas fallaron con "no estoy en el canal".
- Comentarios de la semana pasada al día (pregunta + respuesta en los 6 bucles y comentario en las 3 mecánicas, verificado por API).

## Mejorado
- Variantes de las mecánicas ganadoras con semilla buscada por drama: rompe espiral/fuego (puntaje 4,6), hielo ×3 (2,8), 1→1024 neón (2,8), 7 capas arcoíris (−1,6); dobla hexágono/fuego (8,4), ×3 cuadrado/hielo, octógono/neón (8,1). Hojas de contacto revisadas una por una (`salida/pruebas/viral/*-hoja.jpg`).
- El bucle vuelve al español reutilizando las 3 versiones ES ya subidas (sin render ni gasto de cupo de subida).

## Herramientas exploradas
- `scripts/listar-subidas.mts` (nuevo): últimas N subidas del canal con estado, publishAt, vistas y duración en una pasada (uploads playlist + videos.list).
- Búsqueda en Mutopia por curl para melodías navideñas: el buscador no devuelve resultados por curl; el listado por compositor (`make-table.cgi?Composer=Traditional`) sí, pero no trae Jingle Bells. Queda para el ritual del jue.

## Agregado
- Semana 07→13 programada (10 Shorts, publishAt verificado por API): ver tabla en `docs/PLAN-SEMANAL.md`.
- Decisión con números en `docs/DECISIONES.md` (07-12) y medición en `docs/FORMATOS.md`.

## Pendiente
- **Comentarios fijados** de esta semana (la API da 403 en privados): bucle de hoy `1vL9XGTqwso` → pregunta tras las 18:00, respuesta ("Era The Entertainer de Scott Joplin") el mar 08; igual con Minueto (mié/jue) y Noche de paz (vie/sáb); mecánicas → pregunta el día de salida.
- Reconfirmar dobla v2 ≥ 3.000 a 48 h (mar 08 ~12:00).
- Melodías nuevas verificadas contra MIDI para el bucle de la semana 14→20 (ritual del jue 10).
- Sin largo esta semana (decisión: no repetir el de eliminación; candidato si las mecánicas sostienen: compilación de rondas de rompe).
