# Largo "escape": pendientes para el siguiente (revisiones de contexto limpio, dic-2026)

Notas del revisor independiente sobre el video real (rúbrica gancho / progresión / variedad / legibilidad / final):
- 15-12, versión 8:09: 4 / 4 / 3 / 3 / 3 = 3,4
- 17-12, versión 7:12 (vuelta 1, `Th3dAkBKYTk`): 4 / 4 / 3 / 3 / 4 = 3,6

## Arreglado en la vuelta 2 (da9bd0c)
- La cámara lenta del jefe no tiene zoom (el anillo exterior r = 500 llena el alto) y "SLOW MOTION" va en una franja propia.
- El escape final se ve: el lavado de color es suave, la bola sale volando y "IT ESCAPED!" aparece con fondo oscuro sobre la zona de juego.
- Máximo 6 cifras en pantalla con muchas bolas o ≥ 10 ladrillos: 3 etiquetas y 3 de daño.
- Franjas de 64 px arriba en lugar de los carteles de 196 px. "STARTING AT LAYER 1…" ya no choca con el anillo.
- MAZE: el único ladrillo rompible pulsa en dorado.
- VOID: "+1 BALL!" real a los 17 s (campo `refuerzo` del guion).
- THE CORE: "RING k/8 DOWN" cuando cae cada anillo.

## Pendiente (por impacto)
1. **Gancho:** abrir en el cuadro 0 con la tarjeta del jefe ("300,000,000 HP · IT HEALS" + la curación); el plano de varias bolas queda después o se corta.
2. **Regla de cada mundo visible en el juego, no solo en el HUD:**
   - CURSE: bolas pequeñas y apagadas, cifras de daño en rojo "÷10".
   - GOLD: cifras doradas y estallido de monedas.
   - JUNGLE y VOID: pulso verde "+HEAL" en las paredes.
3. **Transiciones:** el HUD queda opaco al 100 % y el lavado blanco solo cae sobre la zona de juego. Hoy el HUD se apaga al 30 % y el revisor lo lee como "lavado".
4. **Dificultad que se sienta:** agregar "golpes en esta capa" o "segundos por capa". La vida y el daño suben juntos, así que la cifra sola no transmite nada.
5. **Cierre:** numerar los 14 mundos en la tarjeta final ("comenta el número") y dejar libre la zona de la pantalla final.
6. **Cifras:** fusionar el daño por ladrillo en ventanas de 200 ms ("-500K ×4"), separar radialmente las que se pisan y usar ≥ 28 px.
7. **Audio:** el wav con techo −2,5 dB salió a +0,7 dBTP tras AAC (picos entre muestras de la síntesis). Se corrigió con remux a −3,2 dB. Lo bueno: un limitador true-peak (sobremuestreo 4×) en `masterizar`, o techo −4 dB.

## Operación (lecciones)
- **Nada de renders largos en el PC:** WSL se cae con C: lleno. Usar `.github/workflows/producir-escape.yml` (16 tramos, unos 15 min; artifact con mp4 y 540p).
- Para revisar, bajar solo el 540p. El mp4 final se baja únicamente para subirlo.
- Revisor de contexto limpio sobre hojas de 12 cuadros seguidos (`scripts/secuencias-escape.mts`). Pasarle solo la rúbrica, sin notas previas.
