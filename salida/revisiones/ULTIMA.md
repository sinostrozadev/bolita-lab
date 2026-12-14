# Revisión Bolita Lab · 2026-12-13 (dom 22:00 → lun 14 03:00)

## Detectado
- El ritual del jue 10-12 no corrió: la semana 14→20 estaba vacía el dom 13 a las 22:00.
- Lectura 07→13: mediana 1.535 vistas, 2× = 3.070 → solo **rompe hielo (3.916)** pasa. Bucles bajo la mediana; dobla x3 estalla en ~13 s.
- **Misma configuración + misma semilla = el mismo video con otra paleta** (la física no depende del color): 3 semillas coincidían con videos ya publicados.
- En rompe, las cifras de 4 dígitos ("1458", "1024") se cortan en el borde del anillo exterior.
- Studio a veces queda en el canal En Números Rojos (otro proceso usa el piloto sin lock) → la subida falla con "no estoy en el canal".
- La API devuelve publishAt viejo unos segundos después de desprogramar (caché): reverificar antes de dar algo por fallido.

## Mejorado
- Semillas cambiadas por la 2.ª/3.ª mejor de la búsqueda de drama en hielo-2, hexágono y 1024.
- Mié 16: hielo-7 reemplazado por la 7b (vidas con máx. 3 cifras); el viejo `ho2sQkSFXlA` quedó privado, sin fecha, "(versión anterior)". No se borró nada.
- El lote reintenta la subida pasando antes por `retencion-studio.mjs` (Switch account) bajo `piloto.lock`.

- **14-12 (mejora del día):** plantilla rompe con letra adaptativa a los dígitos y cifras que nunca tocan el borde. Re-render y reemplazo del jue 17 (espiral) y del vie 18 18:00 (1024), con la misma física.

## Herramientas exploradas
- `simular-rompe.mts --buscar` / `simular-dobla.mts --buscar` para elegir semillas por drama.
- `hoja-viral.mts` (hoja de contacto de 40–43 fotogramas) para revisar cada Short antes de su fecha.

## Agregado
- `scripts/retitular.mts`: cambia solo el título (conserva descripción, tags, categoría, idioma; exige canal Bolita).
- 10 guiones en `contenido/prototipos/viral-2026-12-14/` (+ 7b) y la semana 14→20 en `docs/PLAN-SEMANAL.md`.
- 10 Shorts programados y verificados por API (private + publishAt + processed): yL1rdNx-rC4, uIAqVGCjvDM, FyPkc2uLf8w, -oO6bpCby5U,
  VTKpEz1slCI, A2lt7Zv_KPw, fon4_GZm5wI, 7uxxktaL9Cs, V_t2G1LbSKg, RgF1_4YG2j8.

## Pendiente
- Persisten solapes puntuales entre cifras de anillos vecinos cuando coinciden en el mismo ángulo (ya pasaba antes; no es del borde).
- Comentarios fijados el día de salida de cada Short (la API da 403 en privados).
- Lectura jue 17-12 y semana 21→27 en el ritual de ese día (con melodías verificadas si vuelven los bucles).
