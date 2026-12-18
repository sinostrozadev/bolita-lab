# Banco de ideas: largos de "batalla en una pantalla" (Bolita Lab)

Origen: conversación con Santiago, 18-12-2026. Vio el largo "1 Ball vs 100 Layers" (`Th3dAkBKYTk`): bonito, pero no le resultó interesante. Pide probar otra línea a la par.

## Lo que pidió (sus palabras, resumidas)
- Una sola pantalla, pero MUY difícil. No tiene que ser redonda ni ser bolitas.
- Que vayan apareciendo armas, multiplicadores, escudos, trampas; que sea una batalla.
- Que suba de nivel y se ponga cada vez más poderoso; obstáculos y enemigos distintos.
- Arte "pro", lucirse. Pueden representar países y pelear entre ellos.
- No casarse con una forma: lista de ideas distintas, ir probando, unos 3 largos por semana.

## Principios (de Claude, a validar con datos)
- Se puede perder: el resultado no se sabe hasta el final.
- El protagonista cambia de aspecto a medida que se hace fuerte.
- Momentos de "casi muere" elegidos por búsqueda de semillas (simulación determinista).
- Un solo motor con piezas (armas, recogibles, enemigos, arenas): cada video es una configuración, no un desarrollo nuevo.
- Países: solo banderas y colores, tono de juego; nada de conflictos reales, insultos ni estereotipos. Antecedente: "50 países, eliminación" (21-11) tuvo 541 impresiones → el país solo no basta, tiene que haber batalla y riesgo.

## Ideas
1. **Asedio: 1 héroe vs 50 niveles.** Fortaleza arriba con vida en número grande; héroe abajo con 3 vidas; armas que caen, puertas ×2/÷2, escudos, jefe cada 10 niveles; la arena se estrecha y sube lava.
2. **Dos bandos (rojo vs azul).** Cada uno con su base; mismas armas en el campo; la gente elige equipo en comentarios.
3. **Batalla de países, todos contra todos.** 8–16 países en una arena; cada uno con base y color; recogen armas; el último en pie gana. Serie por continentes y "final mundial".
4. **Torneo de países por llaves.** Duelos 1 vs 1 de 40–60 s con armas al azar; cuartos, semis y final en un solo video.
5. **Conquista de territorio.** Mapa en celdas; cada país pinta al avanzar; armas y trampas cambian el frente; gana quien tenga más al sonar el reloj.
6. **Supervivencia por oleadas.** Un héroe al centro, enemigos por todos lados; cada 30 s elige (al azar visible) una mejora; ¿hasta qué oleada llega?
7. **Carrera con trampas.** 10 competidores cruzan una pantalla llena de sierras, cañones y multiplicadores; reaparecen más lento cada vez.
8. **Jefe final.** 100 bolitas débiles contra un jefe enorme con fases; cada fase cambia el ataque y la arena.
9. **Variantes de serie:** "sin escudos", "solo sierra", "¿llega al nivel 100?", "revancha" del que perdió.

## Qué se mide en cada uno
Impresiones y CTR a 48 h y 7 días, % visto a los 30 s y promedio, comentarios por 1.000 vistas. Se repite el formato que rinda 2× la mediana; el resto se descarta.

## Pedidos de Santiago del 18-12 (tarde), para TODO el motor de batalla
1. **Arte y animación primero**, por encima de la cantidad de piezas: personajes con carácter (cara que cambia al recibir
   daño, al subir de nivel y al quedar con poca vida), anticipación y remate en cada ataque, entrada espectacular de cada
   poder y eliminaciones con secuencia propia. Mejor 4 poderes preciosos que 10 planos.
2. **Poderes con nombre propio**, inventado, en español, corto y memorable (nada de marcas ni nombres de juegos/animes);
   rótulo grande 1–1,5 s con ícono y color al recogerlo y al usarlo.
3. **Narración en TEXTO** en el panel lateral (sin voz), generada desde los eventos (primer golpe, racha, "queda a 1 vida",
   remontada, eliminación, duelo final): frases ≤ 8 palabras, ≥ 1,5 s en pantalla, sin repetir en un video, callada
   cuando no pasa nada. Tono de relator deportivo, sin burlas a países.
4. **Los países son solo una piel**: los combatientes llevan una "piel" intercambiable (países, criaturas, elementos,
   colores) que no toca el motor.
