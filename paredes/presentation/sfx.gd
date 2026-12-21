extends Node
## Sonido sintetizado en código (original, sin archivos ni licencias).
## Golpes afinados en escala pentatónica de Do mayor (Do Re Mi Sol La): cada golpe sube un grado; tras 0,6 s sin golpes
## vuelve a empezar. El muro final suena en registro grave y sube de tono a medida que se agrieta.
## Solo reacciona a eventos; RNG propio (nunca el de la simulación).

const RATE := 44100
const PENT := [0, 2, 4, 7, 9]
const MURO_GAP := 1.0 / 6.0   # máximo 6 golpes de muro/jefe por segundo
var muro_acum := 0
const VOCES_MAX := 10        # tope de voces sonando a la vez: los golpes comunes se omiten si ya hay 10 (el resto siempre entra)
const PRIORITARIOS := ["final", "trap", "trap2", "boom", "lvl", "grieta", "capa", "capa2"]
var freq_of: Dictionary = {} # stream -> frecuencia fundamental (para el registro de verificación)
var log_lines: PackedStringArray = []
var voces_max_vistas := 0
var omitidos := 0
var notes: Array = []        # marimba, 3 octavas desde Do4
var low: Array = []
var low_corto: Array = []    # golpe grave corto (largo): muro/jefe sin colchón continuo
var grave_corto := false     # lo activa el visor en el largo (etapas > 1); el Short conserva su sonido aprobado
var bells: Array = []        # campana para mejoras
var s_break: AudioStreamWAV
var s_thud: AudioStreamWAV
var s_boom: AudioStreamWAV
var players: Array = []
var nextp := 0
var t := 0.0
var combo := 0
var last_hit_t := -10.0
var last_play: Dictionary = {}
var plays_this_frame := 0
var pending: Array = []      # [tiempo, stream, db]
var rng := RandomNumberGenerator.new()

func _freq(semi_from_c4: int) -> float:
	return 261.63 * pow(2.0, semi_from_c4 / 12.0)

func setup(seed_value: int) -> void:
	rng.seed = seed_value * 7919 + 3
	for i in 15:
		var semi: int = PENT[i % 5] + 12 * (i / 5)
		notes.append(_reg(_freq(semi), _synth(_freq(semi), 0.45, [[1.0, 1.0, 7.0], [3.99, 0.28, 22.0], [9.8, 0.07, 45.0]], 0.0)))
	for i in 10:
		var semi: int = PENT[i % 5] + 12 * (i / 5) - 24
		low.append(_reg(_freq(semi), _synth(_freq(semi), 0.55, [[1.0, 1.0, 6.0], [2.0, 0.35, 12.0], [5.0, 0.08, 30.0]], 0.18)))
		low_corto.append(_reg(_freq(semi), _synth(_freq(semi), 0.2, [[1.0, 1.0, 16.0], [2.0, 0.35, 24.0], [5.0, 0.08, 40.0]], 0.22)))
	for i in 5:
		var semi: int = PENT[i] + 12
		bells.append(_reg(_freq(semi), _synth(_freq(semi), 0.7, [[1.0, 1.0, 4.0], [2.76, 0.5, 7.0], [5.4, 0.25, 12.0]], 0.0)))
	s_break = _reg(0.0, _synth(0.0, 0.09, [], 1.0))
	s_thud = _reg(_freq(-29), _synth(_freq(-29), 0.35, [[1.0, 1.0, 9.0], [1.5, 0.4, 14.0]], 0.35))
	# parcial 1,5 (quinta, Sol) y no 1,33 (cuarta = Fa, fuera de la pentatónica)
	s_boom = _reg(_freq(-36), _synth(_freq(-36), 0.6, [[1.0, 1.0, 5.0], [1.5, 0.5, 8.0]], 0.6))
	var bus := AudioServer.get_bus_index("Master")
	if AudioServer.get_bus_effect_count(bus) == 0:
		var lim := AudioEffectHardLimiter.new()
		lim.ceiling_db = -2.0
		AudioServer.add_bus_effect(bus, lim)
	for i in 28:
		var p := AudioStreamPlayer.new()
		add_child(p)
		players.append(p)

func _reg(f: float, st: AudioStreamWAV) -> AudioStreamWAV:
	freq_of[st] = f
	return st

## parciales: [múltiplo, amplitud, caída exponencial]; noise = mezcla de ruido corto (ataque percusivo).
func _synth(f: float, dur: float, partials: Array, noise: float) -> AudioStreamWAV:
	var n := int(dur * RATE)
	var data := PackedByteArray()
	data.resize(n * 2)
	var norm := 0.0
	for pa in partials:
		norm += pa[1]
	norm = maxf(norm, 1.0)
	for i in n:
		var tt := float(i) / RATE
		var s := 0.0
		for pa in partials:
			s += sin(TAU * f * pa[0] * tt) * pa[1] * exp(-pa[2] * tt)
		s /= norm
		if noise > 0.0:
			s += rng.randf_range(-1.0, 1.0) * noise * exp(-60.0 * tt)
		var env := minf(1.0, i / 60.0)
		data.encode_s16(i * 2, int(clampf(s * env * 0.8, -1.0, 1.0) * 32767.0))
	var st := AudioStreamWAV.new()
	st.format = AudioStreamWAV.FORMAT_16_BITS
	st.mix_rate = RATE
	st.data = data
	return st

func _play(key: String, st: AudioStream, db: float, gap: float, pitch := 1.0) -> void:
	if t - float(last_play.get(key, -10.0)) < gap or plays_this_frame >= 4:
		return
	var activas := 0
	for q in players:
		if q.playing:
			activas += 1
	if activas >= VOCES_MAX and not (key in PRIORITARIOS):
		omitidos += 1
		return
	voces_max_vistas = maxi(voces_max_vistas, activas + 1)
	if log_lines.size() < 20000:
		log_lines.append("%.3f,%s,%.3f,%.1f,%d" % [t, key, float(freq_of.get(st, -1.0)) * pitch, db, activas + 1])
	last_play[key] = t
	plays_this_frame += 1
	var p: AudioStreamPlayer = players[nextp]
	nextp = (nextp + 1) % players.size()
	p.stream = st
	p.volume_db = db
	p.pitch_scale = pitch
	p.play()

func tick_frame(dt: float) -> void:
	t += dt
	plays_this_frame = 0
	var keep: Array = []
	for pe in pending:
		if pe[0] <= t:
			_play("arp%d" % pe[3], pe[1], pe[2], 0.0)
		else:
			keep.append(pe)
	pending = keep

func on_event(e: Dictionary, final_frac: float) -> void:
	match e["t"]:
		"golpe":
			if e.get("expl", false):
				return
			if e["kind"] in ["final", "jefe", "muro"]:
				# cadencia limitada a 6 golpes/s: los golpes que caen entre medio se acumulan y suben la intensidad del siguiente
				muro_acum += 1
				if t - float(last_play.get("final", -10.0)) < MURO_GAP:
					return
				var i := clampi(int((1.0 - final_frac) * 9.99), 0, 9)
				var extra := minf(6.0, 2.0 * log(float(muro_acum)) / log(2.0))
				_play("final", low_corto[i] if grave_corto else low[i], -7.0 + extra, MURO_GAP)
				_play("tic", notes[i % 5], -18.0 + extra, MURO_GAP)
				muro_acum = 0
				return
			if t - last_hit_t > 0.6:
				combo = 0
			last_hit_t = t
			var idx := combo % 10
			combo += 1
			var db := -8.0
			if e["kind"] == "blindado":
				db = -11.0
			_play("hit", notes[idx], db, 0.045)
			if e["rompe"]:
				_play("brk", notes[mini(idx + 5, 14)], -13.0, 0.05)
				_play("brkn", s_break, -20.0, 0.05)
		"orbe":
			if e["tipo"] == "energia":
				for k in 3:
					pending.append([t + 0.06 * k, bells[[0, 2, 4][k]], -9.0, k])
			else:
				for k in 3:
					pending.append([t + 0.07 * k, bells[[0, 3, 4][k]], -8.0, k])
		"trampa":
			_play("trap", s_thud, -2.0, 0.15)
			_play("trap2", low[0], -6.0, 0.15)
		"explota":
			_play("boom", s_boom, -5.0 if not e["chico"] else -13.0, 0.08)
		"nivel":
			_play("lvl", bells[4], -10.0, 0.3)
		"jefe_cae", "recarga":
			_play("grieta", s_boom, -2.0, 0.3)
			for k in 5:
				pending.append([t + 0.07 * k, notes[[5, 7, 9, 10, 12][k]], -8.0, k + 40])
		"capa":
			_play("capa", low[0], 0.0, 0.5)
			_play("capa2", s_thud, -2.0, 0.5)
		"grieta":
			_play("grieta", s_boom, -1.0, 0.3)
			for k in 4:
				pending.append([t + 0.08 * k, notes[[0, 2, 4, 7][k]], -9.0, k + 10])
		"fin":
			if e["r"] == "victoria":
				for k in 6:
					pending.append([t + 0.11 * k, notes[[5, 7, 9, 10, 12, 14][k]], -5.0, k + 20])
			else:
				for k in 4:
					pending.append([t + 0.22 * k, low[[7, 5, 2, 0][k]], -3.0, k + 30])

## Registro para verificar el sonido sin oírlo (SFX_LOG=ruta): t,clave,frecuencia,dB,voces activas.
func _exit_tree() -> void:
	var path := OS.get_environment("SFX_LOG")
	if path == "":
		return
	var f := FileAccess.open(path, FileAccess.READ_WRITE if FileAccess.file_exists(path) else FileAccess.WRITE)
	f.seek_end()
	f.store_line("#tramo,voces_max=%d,omitidos=%d" % [voces_max_vistas, omitidos])
	for l in log_lines:
		f.store_line(l)
	f.close()
