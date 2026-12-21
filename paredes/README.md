# Bolita Paredes (plantilla `paredes` de Bolita Lab)

Proyecto Godot 4.8: una bolita atraviesa miles de paredes, gana y pierde mejoras, gasta energía y termina contra un muro
por capas. Simulación determinista a 60 Hz (`core/sim.gd`), visor (`presentation/`), producción (`production/`).
Es la copia de trabajo canónica desde 2026-12-20 (antes vivía en `/home/santiago/projects/yt/bolita-paredes`, que queda
como historial). Diseño: `DISENO.md`; estado y números: `RELEVO.md`.

## Shorts en la nube
1. **Elegir partidas** (criterio escrito en `production/selector.py`: final ajustado, clip 30–45 s, pelea ≤ 30 %, ≥ 1 mejora
   ganada y ≥ 1 perdida antes del muro):
   `python3 production/selector.py --variantes production/variantes-pozo.json --semillas 120 --out salida/selector`
   Cada variante cambia tema de dificultades (`ov.tema`), tamaño del muro, paleta (`VIEW_PALETA`), rótulo de tema
   (`VIEW_TEMA`) y gancho (`VIEW_GANCHO`). Alternar victorias y derrotas.
2. **Guion** `contenido/semana/AAAA-MM-DD-HHMM-paredes-<variante>-<semilla>.json` con `props` = semilla, perfil, ov,
   desde_s, paleta, tema_txt, gancho y el **hash** que dio la partida aquí. `producir-paredes.yml` falla si en Actions el
   hash es otro (entonces correr el selector en Actions).
3. `semana.yml` lo despacha a `producir-paredes.yml` (1080×1920, 60 fps, chequeo de duración y de sonido, subida por API).

Fuente: Russo One (SIL Open Font License, `presentation/fonts/OFL-RussoOne.txt`). Sonido sintetizado en código.
