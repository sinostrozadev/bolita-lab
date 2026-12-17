# Reglas de este repo para cualquier sesión (local o en la nube)

## La nube sube lo de `contenido/semana/` (desde 2026-12-17)
- Todo guion en `contenido/semana/AAAA-MM-DD-HHMM-<plantilla>-<slug>.json` lo renderiza y lo SUBE GitHub Actions
  (`semana.yml` → `producir*.yml` → `scripts/subir-nube.mts`): privado + publishAt de la ranura, carátula si es largo,
  verificado por API, registro en `salida/subidas/<clave>.json`. Interruptor: variable de repo `BOLITA_SUBIR_API` (`1` todo,
  `prueba` 1 pieza hasta la 1.ª subida verificada, `0` apagado).
- **Las sesiones locales NO suben por Studio ni por `subir.mts` nada que esté en `contenido/semana/`.** Si una pieza
  necesita arreglo: corrige el guion y haz push (la nube la re-produce; si ya estaba subida, primero desprográmala con
  `"desprogramar": "<motivo>"` en su registro → `tras-estreno.yml` la deja privada sin fecha; nunca se borra).
- Antes de subir algo a mano, mira `salida/subidas/` y el título en el canal: la idempotencia manda (mismo título =
  ya existe). Para un reemplazo, sácalo de `contenido/semana/` primero.

## Nada queda "listo para programar"
- Lo aprobado se programa EN EL ACTO: se mueve a `contenido/semana/` con el nombre de su ranura (la nube lo sube con
  fecha), o se programa a mano con fecha si no puede ir por la nube. Siempre con **plan B ya fechado**: una pieza de
  reserva aprobada en otra ranura o en `contenido/reserva/` con su fecha alternativa escrita en `docs/PLAN-SEMANAL.md`.
- Ninguna sesión termina con piezas aprobadas sin fecha.

## Alarmas
- `vigia.yml` (diario 09:00 Chile) revisa por API las próximas 48 h: ranura del plan sin video, video sin fecha o no
  "processed" → abre un issue (le llega a Santiago por correo de GitHub).
