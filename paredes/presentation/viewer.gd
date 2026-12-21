extends Node2D
## Visor: re-simula la semilla y la dibuja. No decide nada del juego: solo lee el estado y los eventos de cada tick.
## Dos encuadres de la MISMA simulación (el mundo es un pozo: x = a lo ancho, y = avance):
##   - «tunel» (16:9): el avance va hacia la derecha (el mundo se dibuja con los ejes intercambiados).
##   - «pozo»  (9:16): el avance va hacia abajo, con zoom y cámara que sigue a la bola en los dos ejes.
## Args (después de --): --seed=N --perfil=tunel|pozo|largo --modo=tunel|pozo --speed=1 --start-tick=T --warm-ticks=W
##   --quit-on-end --hold=4 --intro=1 --ov='{json}'

const Sim := preload("res://core/sim.gd")
const Sfx := preload("res://presentation/sfx.gd")

var sim
var sfx
var font: FontFile
var args := {}
var speed := 1.0
var modo := "tunel"
var acc := 0.0
var quit_on_end := false
var hold := 4.0
var end_t := -1.0
var intro := true
var intro_t0 := 0.0
var vt := 0.0
var vrng := RandomNumberGenerator.new()

# vista
var VW := 960.0
var VH := 540.0
var sc := 1.0
var hud_h := 58.0
var bot_h := 0.0
var view_len := 0.0      # unidades de mundo visibles a lo largo del avance
var view_across := 0.0   # unidades de mundo visibles a lo ancho
var cam_t := 0.0
var cam_c := 0.0
var shake := 0.0
var xf := Transform2D.IDENTITY

# efectos
var flash: Dictionary = {}
var particles: Array = []
var rings: Array = []
var floats: Array = []
var trails: Array = [[], [], [], [], []]
var cracks: Array = []
var msgs: Array = []            # cola de rótulos: uno grande a la vez
var msg_cur: Dictionary = {}
var msg_t := -10.0
var lost_flash := -10.0
var energy_shown := 80.0
var wall_acc := {"sum": 0, "t": -10.0, "p": Vector2.ZERO}   # daño acumulado al muro (un solo rótulo, sin amontonar)
var pill_pop := -10.0
var resumen := {}               # resumen de 3 s al caer el muro de una etapa (largo)
var nums := 0                   # números dibujados en el cuadro (medida de limpieza; VIEW_LOG=ruta la guarda)
var nums_hist: PackedInt32Array = []
var log_from_tick := 0
var last_hit := {"i": -1, "t": -10.0}   # ladrillo que la bola está golpeando (único con número en el túnel)
var num_ladrillos := "duros"    # "duros" (pozo: 3+ golpes, blindados o cerca de la bola) | "golpeado" (túnel)

const BALL_CORE := Color(1, 1, 1)
const BALL_HALO := Color("00e5ff")      # color reservado SOLO para la bola
const ORB_COL := {"dano": Color("ff4d6d"), "dano2": Color("ffd60a"), "tam": Color("c77dff"), "vel": Color("80ffdb"),
	"multi": Color("ffbe0b"), "perfora": Color("f1f1f1"), "explosion": Color("ff8c1a"), "iman": Color("4361ee"), "energia": Color("70e000")}
const ORB_TXT := {"dano": "+35% DAÑO", "dano2": "×2 DAÑO", "tam": "MÁS GRANDE", "vel": "MÁS RÁPIDA", "multi": "MULTIBOLA",
	"perfora": "PERFORA", "explosion": "EXPLOSIVA", "iman": "IMÁN", "energia": "+ENERGÍA"}
var HIT_COLS := [Color("ffd166"), Color("f8a13f"), Color("ef6f5c"), Color("e0457b"), Color("b04ad8"), Color("7b4cff"), Color("4f5bd5"), Color("3b2f8f")]
## Paletas (variedad entre videos; el cian queda reservado para la bola). VIEW_PALETA=<nombre>.
const PALETAS := {
	"brasa": {"bg": ["12131c", "1c0f1e"], "bandas": ["ffd166", "f8a13f", "ef6f5c", "e0457b", "b04ad8", "7b4cff", "4f5bd5", "3b2f8f"]},
	"hielo": {"bg": ["0d1424", "0a1830"], "bandas": ["f1f5ff", "c8d8ff", "9db8ff", "7a96f0", "5c74d6", "4a56b8", "3d3f96", "2c2a6e"]},
	"selva": {"bg": ["0e1610", "121a0c"], "bandas": ["f4f1a8", "d8e86a", "a8d64e", "6fbf4a", "3f9e57", "2f7d5e", "245e5a", "1b3f48"]},
	"neon": {"bg": ["120c1e", "1a0820"], "bandas": ["fff275", "ff8cc6", "ff4fa3", "e83fd8", "a34dff", "6c4bff", "4338ca", "2e1f7a"]},
	"lava": {"bg": ["160c0a", "1e0a08"], "bandas": ["fff1c1", "ffd07a", "ffa640", "ff7a2e", "f0482a", "c42a2a", "8f1d2c", "5a1428"]},
}
var bg_cols := ["12131c", "1c0f1e"]

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else "1"
	speed = float(args.get("speed", "1"))
	quit_on_end = args.has("quit-on-end")
	hold = float(args.get("hold", "4"))
	intro = args.get("intro", "1" if not args.has("start-tick") else "0") == "1"
	font = FontFile.new()
	font.load_dynamic_font("res://presentation/fonts/RussoOne.ttf")
	var pal := OS.get_environment("VIEW_PALETA")
	if PALETAS.has(pal):
		HIT_COLS = []
		for h in PALETAS[pal]["bandas"]:
			HIT_COLS.append(Color(h))
		bg_cols = PALETAS[pal]["bg"]
	var vs := get_viewport_rect().size
	VW = vs.x
	VH = vs.y
	modo = String(args.get("modo", "pozo" if VH > VW else "tunel"))
	var perfil := String(args.get("perfil", modo))
	var seed_value := int(args.get("seed", "1"))
	vrng.seed = seed_value * 104729 + 11
	sim = Sim.new()
	sim.setup(Sim.load_cfg("res://config/balance.json", String(args.get("ov", "")), perfil), seed_value)
	sfx = Sfx.new()
	add_child(sfx)
	sfx.setup(seed_value)
	sfx.grave_corto = sim.etapas_n > 1
	if modo == "tunel":
		hud_h = 58.0
		bot_h = 0.0
		sc = (VH - hud_h) / sim.W
		view_len = VW / sc
		view_across = sim.W
	else:
		hud_h = 150.0
		bot_h = 64.0
		sc = 1.4
		view_across = VW / sc
		view_len = VH / sc
	_make_cracks()
	var start := int(args.get("start-tick", "0"))
	log_from_tick = start
	num_ladrillos = String(args.get("numeros", "golpeado" if modo == "tunel" else "duros"))
	var warm := int(args.get("warm-ticks", "0"))
	if start > 0:
		intro_t0 = float(warm) / 60.0 / speed
		while sim.tick < start - warm and not sim.finished:
			sim.step()
		energy_shown = sim.energy
	else:
		energy_shown = sim.energy
	cam_t = _cam_t_target()
	cam_c = _cam_c_target()

## Grietas normalizadas (x a lo ancho 0..1, y dentro de la capa 0..1), se dibujan escaladas a cada losa.
func _make_cracks() -> void:
	for k in 8:
		var p := Vector2(vrng.randf_range(0.08, 0.92), 0.0)
		var pts := [p]
		for j in 4:
			p += Vector2(vrng.randf_range(-0.07, 0.07), 0.25)
			pts.append(p)
		cracks.append(pts)

# ------------------------------------------------------------------ cámara
func _cam_t_target() -> float:
	var by: float = sim.balls[0]["y"]
	var lead: float
	if modo == "tunel":
		lead = VW * 0.34 / sc
	else:
		lead = (hud_h + (VH - hud_h - bot_h) * 0.36) / sc
	var maxc: float = float(sim.muros[-1]["end"]) + 12.0 - view_len + (bot_h / sc)
	return clampf(by - lead, -lead, maxc)

func _cam_c_target() -> float:
	if modo == "tunel":
		return 0.0
	var bx: float = sim.balls[0]["x"]
	return clampf(bx - view_across * 0.5, 0.0, sim.W - view_across)

func _update_xf() -> void:
	var sh := Vector2(vrng.randf_range(-shake, shake), vrng.randf_range(-shake, shake)) if shake > 0.1 else Vector2.ZERO
	if modo == "tunel":
		xf = Transform2D(Vector2(0, sc), Vector2(sc, 0), Vector2(-cam_t * sc, hud_h) + sh)
	else:
		xf = Transform2D(Vector2(sc, 0), Vector2(0, sc), Vector2(-cam_c * sc, -cam_t * sc) + sh)

func w2s(p: Vector2) -> Vector2:
	return xf * p

# ------------------------------------------------------------------ bucle
func _process(delta: float) -> void:
	vt += delta
	sfx.tick_frame(delta)
	if not sim.finished:
		acc += delta * 60.0 * speed
		while acc >= 1.0 and not sim.finished:
			sim.step()
			acc -= 1.0
			for e in sim.events:
				_on_event(e)
	elif end_t < 0.0:
		end_t = vt
		if sim.etapas_n > 1 and sim.result == "victoria":
			# el último muro no manda evento "etapa" (es la victoria): su resumen sale sobre la pantalla final
			var k: int = sim.etapa_s.size()
			var t_prev: float = 0.0 if k == 0 else float(sim.etapa_s[k - 1])
			var r_prev: int = 0 if k == 0 else int(sim.rotas_etapas[k - 1])
			resumen = {"t": vt, "n": sim.etapas_n, "dur": sim.seconds() - t_prev, "paredes": sim.broken - r_prev,
				"emin": sim.min_e_etapa, "dano": sim.dmg()}
	if end_t >= 0.0 and quit_on_end and vt - end_t >= hold:
		get_tree().quit()
	cam_t = lerpf(cam_t, _cam_t_target(), minf(1.0, 5.0 * delta))
	cam_c = lerpf(cam_c, _cam_c_target(), minf(1.0, 3.0 * delta))
	energy_shown = lerpf(energy_shown, sim.energy, minf(1.0, 10.0 * delta))
	shake = maxf(0.0, shake - delta * 30.0)
	for i in sim.balls.size():
		var tr: Array = trails[i]
		tr.push_front(Vector2(sim.balls[i]["x"], sim.balls[i]["y"]))
		if tr.size() > 22:
			tr.pop_back()
	for i in range(sim.balls.size(), 5):
		trails[i].clear()
	_update_fx(delta)
	queue_redraw()

func _frac(bi: int) -> float:
	var br: Dictionary = sim.bricks[bi]
	return maxf(0.0, float(br["hp"])) / float(br["max_hp"])

func _final_frac() -> float:
	return sim.muro_frac(sim.muro_actual())

## Rótulo grande: uno a la vez, con cola. prio 0 (tramo) se descarta si hay algo más esperando.
func _msg(t: String, c: Color, prio := 1) -> void:
	msgs.append({"txt": t, "col": c, "prio": prio})
	while msgs.size() > 3:
		var drop := 0
		for i in msgs.size():
			if int(msgs[i]["prio"]) < int(msgs[drop]["prio"]):
				drop = i
		msgs.remove_at(drop)

func _msg_update() -> void:
	var dur := 1.25 if msgs.is_empty() else 0.8
	if msg_cur.is_empty() or vt - msg_t > dur:
		msg_cur = {}
		while not msgs.is_empty():
			var m: Dictionary = msgs.pop_front()
			if int(m["prio"]) == 0 and not msgs.is_empty():
				continue
			msg_cur = m
			msg_t = vt
			break

func _etapa_nombre(e: int) -> String:
	if sim.etapas_n <= 1:
		return ""
	var temas: Array = sim.cfg["etapas"]["temas"]
	return String(temas[e % temas.size()]["nombre"])

func _on_event(e: Dictionary) -> void:
	var ff := _final_frac()
	if e["t"] == "golpe" and sim.bricks[e["i"]]["kind"] != "muro":
		ff = _frac(e["i"])
	sfx.on_event(e, ff)
	match e["t"]:
		"golpe":
			flash[e["i"]] = vt
			var br: Dictionary = sim.bricks[e["i"]]
			if not e["rompe"] and not e.get("expl", false) and not (br["kind"] in ["muro", "jefe", "escombro"]):
				last_hit = {"i": e["i"], "t": vt}
			if br["kind"] == "muro" or br["kind"] == "jefe":
				shake = maxf(shake, 2.5)
				if vt - float(wall_acc["t"]) > 0.9:
					wall_acc["sum"] = 0
				wall_acc["sum"] = int(wall_acc["sum"]) + int(e["d"])
				wall_acc["t"] = vt
				wall_acc["p"] = Vector2(e["x"], e["y"])
				wall_acc["i"] = e["i"]
				for k in 3:
					_spark(Vector2(e["x"], e["y"]), Color(1, 0.85, 0.8), 260.0, 0.3, 3.5)
			elif not e["rompe"]:
				_spark(Vector2(e["x"], e["y"]), _brick_color(br).lightened(0.4), 160.0, 0.25, 3.0)
		"rompe":
			var br: Dictionary = sim.bricks[e["i"]]
			var col := _brick_color(br)
			var c := Vector2(br["x"] + br["w"] * 0.5, br["y"] + br["h"] * 0.5)
			for k in 9:
				particles.append({"p": c + Vector2(vrng.randf_range(-br["w"] * 0.4, br["w"] * 0.4), vrng.randf_range(-8, 8)),
					"v": Vector2(vrng.randf_range(-260, 260), vrng.randf_range(-380, -60)), "life": 0.0, "max": vrng.randf_range(0.45, 0.8),
					"col": col, "s": vrng.randf_range(4.0, 8.0), "g": 1500.0, "sq": true})
			shake = maxf(shake, 1.4)
		"orbe":
			var col: Color = ORB_COL[e["tipo"]]
			_msg(ORB_TXT[e["tipo"]], col, 2)
			pill_pop = vt
			rings.append({"p": Vector2(e["x"], e["y"]), "r0": 10.0, "r1": 110.0, "life": 0.0, "max": 0.5, "col": col, "w": 7.0})
			for k in 18:
				var a := TAU * k / 18.0
				particles.append({"p": Vector2(e["x"], e["y"]), "v": Vector2(cos(a), sin(a)) * 360.0, "life": 0.0, "max": 0.45,
					"col": col, "s": 4.5, "g": 0.0, "sq": false})
		"trampa":
			shake = 9.0
			lost_flash = vt
			if e["pierde"] != "":
				_msg("PIERDE " + String(ORB_TXT[e["pierde"]]).replace("+35% ", ""), Color("ff3355"), 2)
				pill_pop = vt
			else:
				_msg("TRAMPA  -%d ENERGÍA" % int(sim.cfg["energia"]["trampa"]), Color("ff3355"), 1)
			rings.append({"p": Vector2(e["x"], e["y"]), "r0": 10.0, "r1": 130.0, "life": 0.0, "max": 0.4, "col": Color("ff3355"), "w": 8.0})
		"explota":
			rings.append({"p": Vector2(e["x"], e["y"]), "r0": 8.0, "r1": e["r"], "life": 0.0, "max": 0.3 if e["chico"] else 0.45,
				"col": Color("ffb703"), "w": 4.0 if e["chico"] else 9.0, "fill": not e["chico"]})
			if not e["chico"]:
				shake = maxf(shake, 6.0)
		"nivel":
			pill_pop = vt
		"tramo":
			if sim.etapas_n > 1:
				var per := int(sim.cfg["etapas"]["tramos"])
				if int(e["n"]) % per == 0:
					var en := int(e["n"]) / per
					_msg("ETAPA %d · %s" % [en + 1, _etapa_nombre(en)], Color("ffd166"), 2)
			else:
				_msg("TRAMO %d" % (e["n"] + 1), Color(1, 1, 1), 0)
		"jefe_cae":
			shake = 12.0
			_msg("¡MURO JEFE ROTO!  +%d ENERGÍA" % int(sim.cfg["jefes"]["energia"]), Color("70e000"), 2)
			_burst(sim.bricks[e["i"]], Color("7a2232"), 60)
		"muro_final":
			if e["final"]:
				_msg("¡MURO FINAL!  %d CAPAS" % sim.muros[-1]["slabs"].size(), Color("ff6b81"), 3)
			else:
				_msg("MURO DE LA ETAPA %d" % (int(e["etapa"]) + 1), Color("ff6b81"), 3)
		"recarga":
			_msg("+%d ENERGÍA PARA EL MURO" % int(e["n"]), Color("70e000"), 2)
		"capa":
			_msg("¡NÚCLEO!  RESISTE EL DOBLE", Color("9fb3c8"), 3)
			shake = 8.0
		"capa_cae":
			shake = 11.0
			_burst(sim.bricks[e["i"]], Color("8a1c2b"), 70)
			_msg("¡CAPA ROTA!  QUEDAN %d" % int(e["quedan"]), Color("ff9fb0"), 2)
		"etapa":
			shake = 14.0
			_burst(sim.bricks[e["i"]], Color("ffd166"), 140)
			# todo sale de la simulación (sirve igual en un render por tramos)
			var k: int = sim.etapa_s.size() - 1
			var t_prev: float = 0.0 if k == 0 else float(sim.etapa_s[k - 1])
			var r_prev: int = 0 if k == 0 else int(sim.rotas_etapas[k - 1])
			resumen = {"t": vt, "n": int(e["n"]), "dur": float(sim.etapa_s[k]) - t_prev, "paredes": int(sim.rotas_etapas[k]) - r_prev,
				"emin": float(sim.e_min_etapas[k]), "dano": sim.dmg()}
		"rescate":
			_msg("¡ENERGÍA DE RESCATE!", Color("70e000"), 3)
		"grieta":
			shake = 10.0
			_burst(sim.bricks[sim.muro_frente(sim.muro_actual())], Color("8a1c2b"), 30)
		"fin":
			shake = 12.0 if e["r"] == "victoria" else 4.0
			if e["r"] == "victoria":
				_burst(sim.bricks[sim.final_idx], Color("ffd166"), 170)

func _burst(br: Dictionary, col: Color, n: int) -> void:
	for k in n:
		particles.append({"p": Vector2(vrng.randf_range(0, sim.W), br["y"] + vrng.randf_range(0, br["h"])),
			"v": Vector2(vrng.randf_range(-420, 420), vrng.randf_range(-900, -150)), "life": 0.0, "max": vrng.randf_range(0.7, 1.4),
			"col": [col, Color("ff4d6d"), Color("ffd166")][k % 3], "s": vrng.randf_range(5, 13), "g": 1300.0, "sq": true})

func _spark(p: Vector2, col: Color, spd: float, life: float, s: float) -> void:
	var a := vrng.randf() * TAU
	particles.append({"p": p, "v": Vector2(cos(a), sin(a)) * spd * vrng.randf_range(0.5, 1.0), "life": 0.0, "max": life, "col": col, "s": s, "g": 0.0, "sq": false})

## Rótulo flotante en pantalla, anclado sobre la bola. Máximo 2 a la vez (se reemplaza el más viejo).
func _float(txt: String, col: Color, size: int) -> void:
	_msg(txt, col, 1)

func _update_fx(dt: float) -> void:
	var keep: Array = []
	for p in particles:
		p["life"] += dt
		if p["life"] < p["max"]:
			p["v"].y += p["g"] * dt
			p["p"] += p["v"] * dt
			keep.append(p)
	if keep.size() > 900:
		keep = keep.slice(keep.size() - 900)
	particles = keep
	keep = []
	for r in rings:
		r["life"] += dt
		if r["life"] < r["max"]:
			keep.append(r)
	rings = keep
	keep = []
	for f in floats:
		f["life"] += dt
		if f["life"] < f["max"]:
			keep.append(f)
	floats = keep

# ------------------------------------------------------------------ utilidades de dibujo
func _fmt(n: int) -> String:
	var s := str(absi(n))
	var out := ""
	while s.length() > 3:
		out = "." + s.substr(s.length() - 3) + out
		s = s.substr(0, s.length() - 3)
	return ("-" if n < 0 else "") + s + out

func _band_color(v: int) -> Color:
	var idx := int(floor(log(maxf(1.0, float(v))) / log(2.2)))
	if sim.etapas_n > 1:
		# en el largo la vida llega a miles: el color dice cuántos golpes le cuesta a la bola de ahora (amarillo = uno)
		var hits := float(v) / float(sim.dmg())
		return HIT_COLS[clampi(int(ceil(hits)) - 1, 0, HIT_COLS.size() - 1)]
	return HIT_COLS[clampi(idx, 0, HIT_COLS.size() - 1)]

func _brick_color(br: Dictionary) -> Color:
	match br["kind"]:
		"blindado":
			return Color("7d8b99")
		"trampa":
			return Color("3a0d18")
		"bomba":
			return Color("ff8c1a")
		"final":
			return Color("6b1426")
		"jefe":
			return Color("4a1a2c")
		"escombro":
			return Color("9b2f45")
		"muro":
			return Color("6b1426")
	return _band_color(int(br["max_hp"]))

## Tamaño de letra que hace caber el texto en el ancho dado (nunca más grande que size).
func _fit(s: String, size: int, ancho: float) -> int:
	var w := font.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x + 2.0 * 8.0
	return size if w <= ancho else maxi(12, int(floor(size * ancho / w)))

## Texto en pantalla (sin transformación). center = centro del texto.
func _txt(s: String, center: Vector2, size: int, col: Color, outline := 0, ocol := Color(0, 0, 0, 0.85)) -> void:
	var w := 2000.0
	var pos := Vector2(center.x - w * 0.5, center.y + size * 0.35)
	if outline > 0:
		draw_string_outline(font, pos, s, HORIZONTAL_ALIGNMENT_CENTER, w, size, outline, ocol)
	draw_string(font, pos, s, HORIZONTAL_ALIGNMENT_CENTER, w, size, col)

## Texto anclado a un punto del mundo (siempre derecho, en cualquier encuadre).
func _wtxt(s: String, wp: Vector2, size_world: float, col: Color, outline := 0, ocol := Color(0, 0, 0, 0.85)) -> void:
	var sp := w2s(wp)
	draw_set_transform_matrix(Transform2D.IDENTITY)
	_txt(s, sp, maxi(8, int(size_world * sc)), col, outline, ocol)
	draw_set_transform_matrix(xf)

func _bar(r: Rect2, frac: float, col: Color, back := Color(1, 1, 1, 0.12)) -> void:
	draw_rect(r, back)
	draw_rect(Rect2(r.position, Vector2(r.size.x * clampf(frac, 0.0, 1.0), r.size.y)), col)
	draw_rect(r, Color(1, 1, 1, 0.35), false, 1.5)

# ------------------------------------------------------------------ dibujo
func _draw() -> void:
	if sim.tick >= log_from_tick and not sim.finished:
		nums_hist.append(nums)
	nums = 0
	_update_xf()
	var depth_t: float = clampf(sim.balls[0]["y"] / float(sim.muros[-1]["top"]), 0.0, 1.0)
	_msg_update()
	var bg := Color(bg_cols[0]).lerp(Color(bg_cols[1]), depth_t)
	draw_rect(Rect2(0, 0, VW, VH), bg.darkened(0.3))
	draw_set_transform_matrix(xf)
	var y0 := cam_t - 60.0
	var y1 := cam_t + view_len + 60.0
	draw_rect(Rect2(0, y0, sim.W, y1 - y0), bg)
	# bordes del pozo/túnel
	var stripe := 120.0
	var ys := floorf(y0 / stripe) * stripe
	while ys < y1:
		draw_rect(Rect2(0, ys, 5, stripe * 0.5), Color(1, 1, 1, 0.06))
		draw_rect(Rect2(sim.W - 5, ys, 5, stripe * 0.5), Color(1, 1, 1, 0.06))
		ys += stripe
	for i in sim.tramo_y.size():
		var ty: float = sim.tramo_y[i] - 40.0
		if ty > y0 and ty < y1 and i > 0:
			draw_line(Vector2(0, ty), Vector2(sim.W, ty), Color(1, 1, 1, 0.08), 2.0)
	for z in sim.zones:
		if z["y1"] > y0 and z["y0"] < y1:
			draw_rect(Rect2(0, z["y0"], sim.W, z["y1"] - z["y0"]), Color(0.45, 0.3, 0.12, 0.33))
			_wtxt("LODO", Vector2(sim.W * 0.5, (z["y0"] + z["y1"]) * 0.5), 16, Color(0.85, 0.65, 0.35, 0.55))
	# ladrillos visibles
	var bp := Vector2(sim.balls[0]["x"], sim.balls[0]["y"])
	var k0 := int(floor(y0 / sim.BUCKET))
	var k1 := int(floor(y1 / sim.BUCKET))
	var seen := {}
	var labels: Array = []
	for kb in range(k0, k1 + 1):
		if not sim.buckets.has(kb):
			continue
		for bi in sim.buckets[kb]:
			if seen.has(bi):
				continue
			seen[bi] = true
			var br: Dictionary = sim.bricks[bi]
			if not br["alive"]:
				continue
			if br["kind"] == "muro":
				_draw_slab(br)
			elif br["kind"] == "jefe":
				_draw_jefe(br)
			else:
				_draw_brick(br, bp, labels)
	for g in sim.muros:
		if float(g["end"]) > y0 and float(g["top"]) < y1 and int(g["hp"]) > 0:
			_draw_muro_label(g)
	for lb in labels:
		nums += 1
		_wtxt(lb[0], lb[1], 16 if num_ladrillos == "golpeado" else 15, lb[2], 4, Color(0, 0, 0, 0.6))
	for o in sim.orbs:
		if o["alive"] and o["y"] > y0 and o["y"] < y1:
			_draw_orb(Vector2(o["x"], o["y"]), String(o["type"]), 14.0 * (1.0 + 0.1 * sin(vt * 6.0 + o["x"])))
	for r in rings:
		var u: float = r["life"] / r["max"]
		var rad := lerpf(r["r0"], r["r1"], 1.0 - pow(1.0 - u, 2.0))
		var c: Color = r["col"]
		if r.get("fill", false):
			draw_circle(r["p"], rad, Color(c.r, c.g, c.b, 0.25 * (1.0 - u)))
		draw_arc(r["p"], rad, 0, TAU, 40, Color(c.r, c.g, c.b, 1.0 - u), r["w"] * (1.0 - u * 0.6))
	for pt in particles:
		var u: float = pt["life"] / pt["max"]
		var c: Color = pt["col"]
		c.a = 1.0 - u
		var s: float = pt["s"] * (1.0 - 0.5 * u)
		if pt["sq"]:
			draw_rect(Rect2(pt["p"] - Vector2(s, s) * 0.5, Vector2(s, s)), c)
		else:
			draw_circle(pt["p"], s, c)
	_draw_balls()
	# daño acumulado al muro (un solo rótulo)
	var wa := vt - float(wall_acc["t"])
	if wa < 0.9 and int(wall_acc["sum"]) > 0:
		var a := clampf(1.0 - (wa - 0.5) / 0.4, 0.0, 1.0)
		# anclado al muro (no a la bola) para no tapar el daño de la bola
		# al lado contrario de la bola, delante del muro (no tapa la placa de daño)
		var wb: Dictionary = sim.bricks[int(wall_acc.get("i", sim.final_idx))]
		var across: float = sim.W * (0.8 if float(sim.balls[0]["x"]) < sim.W * 0.5 else 0.2)
		if modo == "pozo":
			across = clampf(sim.W - float(sim.balls[0]["x"]), cam_c + 110.0, cam_c + view_across - 110.0)
		var wp := Vector2(across, float(wb["y"]) - 46.0)
		nums += 1
		_wtxt("-" + _fmt(int(wall_acc["sum"])), wp, 26, Color(1, 0.9, 0.9, a), 7, Color(0.3, 0, 0.05, 0.9 * a))
	draw_set_transform_matrix(Transform2D.IDENTITY)
	_draw_ball_pill()
	_draw_msg()
	if sim.energy < 25.0 and not sim.finished:
		var av: float = (25.0 - sim.energy) / 25.0 * (0.3 + 0.15 * sin(vt * 9.0))
		for i in 6:
			var w := 6.0 + i * 9.0
			var c := Color(0.9, 0.05, 0.1, av * (1.0 - i / 6.0) * 0.6)
			draw_rect(Rect2(0, 0, w, VH), c)
			draw_rect(Rect2(VW - w, 0, w, VH), c)
	if vt - lost_flash < 0.25:
		draw_rect(Rect2(0, 0, VW, VH), Color(1, 0.1, 0.2, 0.18 * (1.0 - (vt - lost_flash) / 0.25)))
	if modo == "tunel":
		_hud_tunel()
	else:
		_hud_pozo()
	_banners()

func _vis_r() -> float:
	return sim.radius() + 3.0

func _draw_balls() -> void:
	var r := _vis_r()
	var nd: int = sim.count_perm("dano")
	var x2: bool = sim.count_perm("dano2") > 0
	var fast: bool = sim.count_perm("vel") > 0
	if sim.has_temp("iman"):
		draw_arc(Vector2(sim.balls[0]["x"], sim.balls[0]["y"]), float(sim.cfg["orbes"]["iman_radio"]), 0, TAU, 64, Color(0.26, 0.38, 0.93, 0.3), 3.0)
	for i in sim.balls.size():
		var tr: Array = trails[i]
		var n := tr.size() if fast else mini(tr.size(), 14)
		for j in range(n - 1, 0, -1):
			var a := 1.0 - float(j) / n
			draw_circle(tr[j], r * (0.3 + 0.7 * a), Color(BALL_HALO.r, BALL_HALO.g, BALL_HALO.b, 0.35 * a))
		var p := Vector2(sim.balls[i]["x"], sim.balls[i]["y"])
		var main: bool = i == 0
		draw_circle(p, r * 2.6, Color(BALL_HALO.r, BALL_HALO.g, BALL_HALO.b, 0.10))
		draw_circle(p, r * 1.75, Color(BALL_HALO.r, BALL_HALO.g, BALL_HALO.b, 0.22))
		# púas: una por cada «+daño» (se ven aparecer y desaparecer)
		for k in nd:
			var ang := vt * 3.0 + TAU * k / maxf(1.0, nd)
			var d := Vector2.from_angle(ang)
			draw_colored_polygon(PackedVector2Array([p + d * (r + 9.0), p + d.rotated(0.35) * (r - 1.0), p + d.rotated(-0.35) * (r - 1.0)]), Color(1, 1, 1, 0.95))
		if x2:
			draw_arc(p, r + 5.0, 0, TAU, 32, Color("ffd60a"), 3.0)
		if sim.has_temp("explosion"):
			draw_arc(p, r + 9 + 2 * sin(vt * 30.0), 0, TAU, 28, Color("ff8c1a"), 3.0)
		if sim.has_temp("perfora"):
			var v := Vector2(sim.balls[i]["vx"], sim.balls[i]["vy"]).normalized()
			draw_colored_polygon(PackedVector2Array([p + v * (r + 14), p + v.orthogonal() * r, p - v.orthogonal() * r]), Color(1, 1, 1, 0.9))
		draw_circle(p, r, BALL_HALO if not main else BALL_CORE)
		draw_arc(p, r, 0, TAU, 32, BALL_HALO, 3.0)
		draw_circle(p + Vector2(-r * 0.3, -r * 0.3), r * 0.32, Color(1, 1, 1, 0.9))

## Daño de la bola: grande y pegado a ella (en pantalla, siempre derecho).
func _draw_ball_pill() -> void:
	var sp := w2s(Vector2(sim.balls[0]["x"], sim.balls[0]["y"]))
	var rs := _vis_r() * sc
	var pop := 1.0 + 0.35 * clampf(1.0 - (vt - pill_pop) / 0.35, 0.0, 1.0)
	var size := int(22 * pop)
	var txt := _fmt(sim.dmg())
	nums += 1
	var w := font.get_string_size(txt, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x + 16.0
	var c := sp + Vector2(0, -rs - 24.0 * pop)
	c.x = clampf(c.x, w * 0.5 + 4, VW - w * 0.5 - 4)
	c.y = maxf(c.y, hud_h + 18.0)
	var rr := Rect2(c - Vector2(w * 0.5, size * 0.62), Vector2(w, size * 1.24))
	draw_rect(rr, Color(0.02, 0.06, 0.09, 0.85))
	draw_rect(rr, BALL_HALO, false, 2.0)
	_txt(txt, c, size, Color(1, 1, 1))

func _draw_msg() -> void:
	if msg_cur.is_empty():
		return
	var u := vt - msg_t
	var a := clampf(minf(u / 0.12, (1.25 - u) / 0.25 + 1.0), 0.0, 1.0)
	var pop := 1.0 + 0.25 * clampf(1.0 - u / 0.15, 0.0, 1.0)
	var c: Color = msg_cur["col"]
	var size := int((30 if modo == "tunel" else 26) * pop)
	var y := hud_h + 40.0
	_txt(msg_cur["txt"], Vector2(VW * 0.5, y), size, Color(c.r, c.g, c.b, a), 8, Color(0, 0, 0, 0.85 * a))

func _draw_brick(br: Dictionary, bp: Vector2, labels: Array) -> void:
	var col := _brick_color(br)
	var r := Rect2(br["x"], br["y"], br["w"], br["h"])
	var f := vt - float(flash.get(br["id"], -10.0))
	if f < 0.1:
		r = r.grow(2.0 * (1.0 - f / 0.1))
	draw_rect(r, col)
	draw_rect(Rect2(r.position, Vector2(r.size.x, 4)), col.lightened(0.3))
	draw_rect(Rect2(r.position + Vector2(0, r.size.y - 4), Vector2(r.size.x, 4)), col.darkened(0.3))
	match br["kind"]:
		"blindado":
			draw_rect(r, Color("dfe6ec"), false, 3.0)
			for c in [Vector2(5, 5), Vector2(r.size.x - 5, 5), Vector2(5, r.size.y - 5), Vector2(r.size.x - 5, r.size.y - 5)]:
				draw_circle(r.position + c, 2.2, Color("dfe6ec"))
		"regen":
			var a := 0.55 + 0.45 * sin(vt * 6.0 + br["id"])
			draw_rect(r, Color(0.2, 1.0, 0.55, a), false, 3.0)
		"trampa":
			var n := 5
			var w: float = r.size.x / n
			for i in n:
				var x0: float = r.position.x + i * w
				draw_colored_polygon(PackedVector2Array([Vector2(x0, r.position.y), Vector2(x0 + w * 0.5, r.position.y - 8), Vector2(x0 + w, r.position.y)]), Color("ff3355"))
				draw_colored_polygon(PackedVector2Array([Vector2(x0, r.end.y), Vector2(x0 + w * 0.5, r.end.y + 8), Vector2(x0 + w, r.end.y)]), Color("ff3355"))
		"bomba":
			draw_circle(r.get_center(), 7.0, Color(0.1, 0.05, 0.05))
		"movil":
			draw_rect(r, Color(1, 1, 1, 0.5), false, 1.5)
	# vida por grietas (sin número salvo en duros o cerca de la bola)
	var fr := float(br["hp"]) / float(br["max_hp"])
	if fr < 0.7:
		draw_line(r.position + Vector2(r.size.x * 0.3, 0), r.position + Vector2(r.size.x * 0.5, r.size.y), Color(0, 0, 0, 0.55), 2.0)
	if fr < 0.4:
		draw_line(r.position + Vector2(r.size.x * 0.75, 0), r.position + Vector2(r.size.x * 0.55, r.size.y * 0.6), Color(0, 0, 0, 0.55), 2.0)
		draw_line(r.position + Vector2(r.size.x * 0.1, r.size.y * 0.7), r.position + Vector2(r.size.x * 0.5, r.size.y * 0.4), Color(0, 0, 0, 0.55), 2.0)
	if f < 0.08:
		draw_rect(r, Color(1, 1, 1, 0.75 * (1.0 - f / 0.08)))
	if num_ladrillos == "golpeado":
		# la vida se lee por color y grietas; solo el ladrillo que la bola está golpeando muestra su número
		if int(last_hit["i"]) == int(br["id"]) and vt - float(last_hit["t"]) < 0.6:
			labels.append([_fmt(int(br["hp"])), r.get_center(), Color(1, 1, 1)])
		return
	var hits := ceili(float(br["hp"]) / float(sim.dmg()))
	var near := r.get_center().distance_to(bp) < 150.0
	if hits >= 3 or br["kind"] == "blindado" or (near and hits >= 2):
		var tc := Color(1, 1, 1) if col.get_luminance() < 0.5 else Color(0.08, 0.06, 0.1)
		labels.append([_fmt(int(br["hp"])), r.get_center(), tc])

func _draw_jefe(br: Dictionary) -> void:
	var r := Rect2(br["x"], br["y"], br["w"], br["h"])
	var f := vt - float(flash.get(br["id"], -10.0))
	var fr := float(br["hp"]) / float(br["max_hp"])
	draw_rect(r, Color("4a1a2c"))
	draw_rect(Rect2(r.position, Vector2(r.size.x * 1.0, 6)), Color("ff4d6d"))
	draw_rect(Rect2(r.position + Vector2(0, r.size.y - 6), Vector2(r.size.x, 6)), Color("ff4d6d"))
	var x := 0.0
	while x < sim.W:
		draw_line(Vector2(x, r.position.y), Vector2(x + 20, r.end.y), Color(0, 0, 0, 0.35), 3.0)
		x += 30.0
	# barra de vida del jefe a lo ancho
	draw_rect(Rect2(r.position + Vector2(0, r.size.y * 0.5 - 3), Vector2(r.size.x * fr, 6)), Color(1, 0.4, 0.5, 0.8))
	if f < 0.08:
		draw_rect(r, Color(1, 1, 1, 0.35 * (1.0 - f / 0.08)))
	var lbl_pos := Vector2(sim.W * 0.5, r.get_center().y)
	if modo == "pozo":
		lbl_pos = Vector2(clampf(sim.balls[0]["x"], 120.0, sim.W - 120.0), r.get_center().y)
	nums += 1
	_wtxt("JEFE  " + _fmt(int(br["hp"])), lbl_pos, 22, Color(1, 1, 1), 6, Color(0.2, 0, 0.05, 0.9))

## Una losa del muro por capas. El frente muestra grietas según su vida; el núcleo es acero.
func _draw_slab(br: Dictionary) -> void:
	var g: Dictionary = sim.muros[int(br["muro"])]
	var r := Rect2(br["x"], br["y"], br["w"], br["h"])
	var f := vt - float(flash.get(br["id"], -10.0))
	var fr := float(br["hp"]) / float(br["max_hp"])
	var col := Color("6b1426") if g["final"] else Color("5a2a5e")
	col = col.lerp(Color("a3243b") if g["final"] else Color("8a3c8f"), 1.0 - fr)
	if br["nucleo"]:
		col = Color("55606e").lerp(Color("8a96a3"), 1.0 - fr)
	draw_rect(r, col)
	var rowh := r.size.y * 0.5
	for j in 2:
		var yy: float = r.position.y + j * rowh
		draw_line(Vector2(0, yy), Vector2(sim.W, yy), col.darkened(0.35), 2.0)
		var xx := 30.0 if j % 2 == 0 else 0.0
		while xx < sim.W:
			draw_line(Vector2(xx, yy), Vector2(xx, yy + rowh), col.darkened(0.35), 2.0)
			xx += 60.0
	draw_rect(Rect2(r.position, Vector2(r.size.x, 4)), col.lightened(0.35))
	var nk := int((1.0 - fr) * cracks.size() + 0.5)
	for i in nk:
		var pts := PackedVector2Array()
		for q in cracks[i]:
			pts.append(Vector2(q.x * sim.W, r.position.y + q.y * r.size.y))
		draw_polyline(pts, Color(0.05, 0.0, 0.02, 0.9), 3.0)
	if f < 0.08:
		draw_rect(r, Color(1, 1, 1, 0.35 * (1.0 - f / 0.08)))

## Rótulo del muro: vida total que le queda y capas.
func _draw_muro_label(g: Dictionary) -> void:
	var front: Dictionary = sim.bricks[sim.muro_frente(g)]
	# solo la parte visible del muro; si asoma muy poco por el borde, todavía no se rotula (así no sale cortado)
	var v0: float = maxf(float(front["y"]), cam_t)
	var v1: float = minf(float(g["end"]), cam_t + view_len - bot_h / sc)
	if (v1 - v0) * sc < (110.0 if modo == "tunel" else 90.0):
		return
	var mid := (v0 + v1) * 0.5
	if modo == "tunel":
		mid = clampf(mid, cam_t + 80.0 / sc, cam_t + (VW - 80.0) / sc)
	var n: int = g["slabs"].size()
	var quedan: int = n - int(g["rotas"])
	nums += 1
	var nombre := "MURO FINAL" if g["final"] else "MURO ETAPA %d" % (int(g["etapa"]) + 1)
	if modo == "tunel":
		_wtxt(nombre, Vector2(sim.W * 0.3, mid), 22, Color(1, 0.85, 0.85, 0.95), 6)
		_wtxt(_fmt(maxi(0, int(g["hp"]))), Vector2(sim.W * 0.5, mid), 52, Color(1, 1, 1), 10, Color(0.15, 0.0, 0.03, 0.9))
		_wtxt("CAPAS %d/%d" % [quedan, n], Vector2(sim.W * 0.7, mid), 20, Color(1, 0.85, 0.85, 0.9), 6)
	else:
		var across: float = clampf(sim.balls[0]["x"], cam_c + 150.0, cam_c + view_across - 150.0)
		var top := clampf(float(front["y"]) + 26.0, v0 + 20.0, v1 - 70.0)
		_wtxt(nombre + "  ·  CAPAS %d/%d" % [quedan, n], Vector2(across, top), 18, Color(1, 0.85, 0.85, 0.95), 6)
		_wtxt(_fmt(maxi(0, int(g["hp"]))), Vector2(across, top + 44.0), 46, Color(1, 1, 1), 10, Color(0.15, 0.0, 0.03, 0.9))

func _draw_orb(p: Vector2, t: String, r: float) -> void:
	var c: Color = ORB_COL[t]
	draw_circle(p, r * 1.8, Color(c.r, c.g, c.b, 0.2))
	draw_circle(p, r, c)
	draw_arc(p, r, 0, TAU, 24, Color(1, 1, 1, 0.9), 2.0)
	var ink := Color(0.05, 0.05, 0.08)
	match t:
		"dano":
			for k in 3:
				var d := Vector2.from_angle(k * TAU / 3.0 - PI / 2)
				draw_colored_polygon(PackedVector2Array([p + d * r * 0.8, p + d.rotated(0.6) * r * 0.25, p + d.rotated(-0.6) * r * 0.25]), ink)
		"dano2":
			draw_arc(p, r * 0.55, 0, TAU, 16, ink, 3.0)
			draw_circle(p, r * 0.2, ink)
		"tam":
			draw_circle(p, r * 0.45, ink)
			draw_arc(p, r * 0.72, 0, TAU, 16, ink, 1.5)
		"vel":
			for dx in [-4.0, 3.0]:
				draw_polyline(PackedVector2Array([p + Vector2(dx - 3, -6), p + Vector2(dx + 3, 0), p + Vector2(dx - 3, 6)]), ink, 2.5)
		"multi":
			for a in 3:
				draw_circle(p + Vector2.from_angle(a * TAU / 3.0 - PI / 2) * r * 0.45, r * 0.25, ink)
		"perfora":
			draw_line(p + Vector2(-r * 0.6, 0), p + Vector2(r * 0.4, 0), ink, 3.0)
			draw_colored_polygon(PackedVector2Array([p + Vector2(r * 0.7, 0), p + Vector2(r * 0.2, -r * 0.4), p + Vector2(r * 0.2, r * 0.4)]), ink)
		"explosion":
			var pts := PackedVector2Array()
			for i in 16:
				pts.append(p + Vector2.from_angle(i * TAU / 16.0) * (r * (0.75 if i % 2 == 0 else 0.35)))
			draw_colored_polygon(pts, Color("3a1500"))
		"iman":
			draw_arc(p + Vector2(0, -1), r * 0.5, 0, PI, 12, Color(1, 1, 1), 3.5)
		"energia":
			draw_colored_polygon(PackedVector2Array([p + Vector2(2, -r * 0.75), p + Vector2(-r * 0.45, r * 0.1), p + Vector2(0, r * 0.1),
				p + Vector2(-2, r * 0.75), p + Vector2(r * 0.45, -r * 0.1), p + Vector2(0, -r * 0.1)]), ink)

# ------------------------------------------------------------------ HUD
func _energy_col() -> Color:
	if sim.energy > 50.0:
		return Color("70e000")
	if sim.energy > 25.0:
		return Color("ffd60a")
	return Color("ff3355")

func _perm_icons(origin: Vector2, step: float, r: float, max_n := 99) -> void:
	var i := 0
	for pt in sim.perm_stack:
		if i >= max_n:
			break
		_draw_orb(origin + Vector2(i * step, 0), pt, r)
		i += 1

func _temps(origin: Vector2, w: float) -> void:
	var y := origin.y
	for t in ["multi", "perfora", "explosion", "iman"]:
		if sim.has_temp(t):
			_draw_orb(Vector2(origin.x + 10, y + 6), t, 10.0)
			_bar(Rect2(origin.x + 26, y + 1, w - 26, 10), sim.temp_left(t) / float(sim.cfg["orbes"]["temp_s"][t]), ORB_COL[t])
			y -= 24.0

## Mapa de avance: tramos, jefes, muro final y la bola.
## Mapa de avance: tramos, jefes, muros de etapa, muro final y la bola.
func _map(r: Rect2) -> void:
	var total: float = float(sim.muros[-1]["end"])
	draw_rect(r, Color(1, 1, 1, 0.08))
	var u: float = clampf(sim.balls[0]["y"] / total, 0.0, 1.0)
	draw_rect(Rect2(r.position, Vector2(r.size.x * u, r.size.y)), Color(1, 1, 1, 0.22))
	if sim.etapas_n <= 1:
		for ty in sim.tramo_y:
			var x: float = r.position.x + r.size.x * ty / total
			draw_line(Vector2(x, r.position.y), Vector2(x, r.end.y), Color(1, 1, 1, 0.25), 1.0)
	for ji in sim.jefe_idx:
		var jb: Dictionary = sim.bricks[ji]
		var x: float = r.position.x + r.size.x * float(jb["y"]) / total
		var c := Color("ff4d6d") if jb["alive"] else Color(1, 1, 1, 0.3)
		draw_rect(Rect2(x - 1.5, r.position.y - 3, 3, r.size.y + 6), c)
	for g in sim.muros:
		var x: float = r.position.x + r.size.x * float(g["top"]) / total
		var c := Color("c9184a") if int(g["hp"]) > 0 else Color(1, 1, 1, 0.35)
		if g["final"]:
			draw_rect(Rect2(x, r.position.y - 6, r.end.x - x, r.size.y + 12), c)
		else:
			draw_rect(Rect2(x - 3, r.position.y - 6, 6, r.size.y + 12), c)
	var bx := r.position.x + r.size.x * u
	draw_circle(Vector2(bx, r.get_center().y), 7.0, BALL_HALO)
	draw_circle(Vector2(bx, r.get_center().y), 4.0, BALL_CORE)

func _muro_hud() -> Array:
	var g: Dictionary = sim.muro_actual()
	var nombre := "MURO FINAL" if g["final"] else "MURO ETAPA %d/%d" % [int(g["etapa"]) + 1, sim.etapas_n]
	return [nombre, maxi(0, int(g["hp"]))]

func _tramo_txt() -> String:
	if sim.etapas_n > 1:
		var e: int = mini(sim.muro_k, sim.etapas_n - 1)
		return "ETAPA %d / %d · %s" % [e + 1, sim.etapas_n, _etapa_nombre(e)]
	return "TRAMO %d / %d" % [sim.current_tramo + 1, sim.tramo_y.size()]

func _hud_tunel() -> void:
	draw_rect(Rect2(0, 0, VW, hud_h), Color(0.04, 0.04, 0.07, 0.95))
	draw_line(Vector2(0, hud_h), Vector2(VW, hud_h), Color(1, 1, 1, 0.2), 2.0)
	var gray := Color(1, 1, 1, 0.55)
	_txt("PAREDES ROTAS", Vector2(70, 14), 11, gray)
	_txt(_fmt(sim.broken), Vector2(70, 38), 28, Color(1, 1, 1))
	_txt("DAÑO · NV %d" % sim.level, Vector2(178, 14), 11, gray)
	_txt(_fmt(sim.dmg()), Vector2(178, 38), 28, BALL_HALO)
	_perm_icons(Vector2(250, 30), 22.0, 9.0, 4)
	_map(Rect2(350, 24, 290, 12))
	_txt(_tramo_txt(), Vector2(495, 48), 11, gray)
	_txt("ENERGÍA", Vector2(712, 14), 11, gray)
	_bar(Rect2(662, 24, 100, 16), energy_shown / float(sim.cfg["energia"]["max"]), _energy_col())
	var pulse: float = 1.0 + (0.1 * sin(vt * 10.0) if sim.energy < 25.0 else 0.0)
	_txt("%d" % int(ceil(maxf(0.0, sim.energy))), Vector2(790, 32), int(24 * pulse), _energy_col())
	var mh := _muro_hud()
	_txt(mh[0], Vector2(890, 14), 11, gray)
	_txt(_fmt(mh[1]), Vector2(890, 38), 26, Color("ff6b81"))
	_temps(Vector2(14, VH - 22), 140.0)

func _hud_pozo() -> void:
	draw_rect(Rect2(0, 0, VW, hud_h), Color(0.04, 0.04, 0.07, 0.92))
	draw_line(Vector2(0, hud_h), Vector2(VW, hud_h), Color(1, 1, 1, 0.2), 2.0)
	var gray := Color(1, 1, 1, 0.55)
	var cw := VW / 3.0
	_txt("PAREDES", Vector2(cw * 0.5, 20), 15, gray)
	_txt(_fmt(sim.broken), Vector2(cw * 0.5, 54), 38, Color(1, 1, 1))
	_txt("DAÑO · NV %d" % sim.level, Vector2(cw * 1.5, 20), 15, gray)
	_txt(_fmt(sim.dmg()), Vector2(cw * 1.5, 54), 38, BALL_HALO)
	var mh := _muro_hud()
	_txt(mh[0], Vector2(cw * 2.5, 20), 15, gray)
	_txt(_fmt(mh[1]), Vector2(cw * 2.5, 54), 32, Color("ff6b81"))
	var er := Rect2(20, 86, VW - 40, 26)
	_bar(er, energy_shown / float(sim.cfg["energia"]["max"]), _energy_col())
	_txt("ENERGÍA %d" % int(ceil(maxf(0.0, sim.energy))), er.get_center(), 17, Color(1, 1, 1), 5)
	_map(Rect2(24, 126, VW - 48, 8))
	draw_rect(Rect2(0, VH - bot_h, VW, bot_h), Color(0.04, 0.04, 0.07, 0.75))
	_perm_icons(Vector2(26, VH - bot_h * 0.5), 28.0, 11.0, 9)
	_temps(Vector2(VW - 190, VH - bot_h * 0.5 - 6), 170.0)

func _banners() -> void:
	var cx := VW * 0.5
	var cy := (hud_h + VH - bot_h) * 0.5 - (40.0 if modo == "pozo" else 20.0)
	var it := vt - intro_t0
	var dur_intro := 5.0 if sim.etapas_n > 1 else 2.6
	if intro and it < dur_intro and it >= 0.0:
		var a := clampf(dur_intro - it, 0.0, 1.0)
		draw_rect(Rect2(0, cy - 70, VW, 140), Color(0, 0, 0, 0.6 * a))
		if sim.etapas_n > 1:
			_txt("%d MUROS  ·  %s PAREDES" % [sim.etapas_n, _fmt(sim.total_bricks)], Vector2(cx, cy - 24), 30, Color(1, 0.6, 0.65, a), 6)
			_txt("¿HASTA DÓNDE LLEGA?", Vector2(cx, cy + 30), 50, Color(1, 1, 1, a), 8)
		else:
			# gancho y tema por video (VIEW_GANCHO, VIEW_TEMA): ningún inicio idéntico a otro
			var tema := OS.get_environment("VIEW_TEMA")
			var l1 := "MURO FINAL  %s" % _fmt(int(sim.muros[-1]["hp_max"]))
			if tema != "":
				l1 = tema + "  ·  " + l1
			var g := OS.get_environment("VIEW_GANCHO")
			if g == "":
				g = "¿LLEGA?"
			_txt(l1, Vector2(cx, cy - 24), _fit(l1, 30, VW - 40.0), Color(1, 0.6, 0.65, a), 6)
			_txt(g, Vector2(cx, cy + 30), _fit(g, 54, VW - 40.0), Color(1, 1, 1, a), 8)
	if sim.etapas_n > 1 and modo == "tunel":
		var et := "ETAPA %d/%d · %s" % [mini(sim.muro_k, sim.etapas_n - 1) + 1, sim.etapas_n, _etapa_nombre(mini(sim.muro_k, sim.etapas_n - 1))]
		var fs := 20
		var w := font.get_string_size(et, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x + 28.0
		draw_rect(Rect2(VW - w - 12, VH - 44, w, 34), Color(0.03, 0.03, 0.06, 0.82))
		draw_rect(Rect2(VW - w - 12, VH - 44, 5, 34), Color("ffd166"))
		_txt(et, Vector2(VW - 12 - w * 0.5 + 2, VH - 27), fs, Color(1, 1, 1, 0.95), 4)
	if end_t >= 0.0:
		var u := clampf((vt - end_t - 0.5) / 0.6, 0.0, 1.0)
		if u > 0.0:
			draw_rect(Rect2(0, 0, VW, VH), Color(0, 0, 0, 0.55 * u))
			var win: bool = sim.result == "victoria"
			var t1 := "¡MURO DERRIBADO!" if win else "SIN ENERGÍA"
			var c1 := Color("ffd166") if win else Color("ff3355")
			_txt(t1, Vector2(cx, cy - 20), 52 if modo == "tunel" else 44, Color(c1.r, c1.g, c1.b, u), 9)
			var t2 := "PAREDES ROTAS %s  ·  %d:%02d" % [_fmt(sim.broken), int(sim.seconds()) / 60, int(sim.seconds()) % 60]
			if not win:
				var g: Dictionary = sim.muro_actual()
				if int(g["reached"]) >= 0:
					t2 = "AL MURO LE QUEDABAN %s (%d %%)" % [_fmt(maxi(0, int(g["hp"]))), int(ceil(_final_frac() * 100.0))]
				elif sim.etapas_n > 1:
					t2 = "CAYÓ EN LA ETAPA %d DE %d" % [mini(sim.muro_k, sim.etapas_n - 1) + 1, sim.etapas_n]
				else:
					t2 = "SE QUEDÓ EN EL TRAMO %d DE %d" % [sim.current_tramo + 1, sim.tramo_y.size()]
			_txt(t2, Vector2(cx, cy + 40), 24 if modo == "tunel" else 20, Color(1, 1, 1, u), 5)
	if not resumen.is_empty() and vt - float(resumen["t"]) < 3.0:
		var ra := clampf(minf(vt - float(resumen["t"]), 3.0 - (vt - float(resumen["t"]))) / 0.25, 0.0, 1.0)
		var py := VH * 0.72
		draw_rect(Rect2(VW * 0.18, py - 46, VW * 0.64, 96), Color(0.02, 0.02, 0.05, 0.82 * ra))
		draw_rect(Rect2(VW * 0.18, py - 46, VW * 0.64, 4), Color(1, 0.82, 0.4, ra))
		_txt("MURO %d DE %d DERRIBADO" % [int(resumen["n"]), sim.etapas_n], Vector2(cx, py - 18), 28, Color(1, 0.84, 0.4, ra), 6)
		var d: float = resumen["dur"]
		_txt("%d:%02d  ·  %s PAREDES  ·  DAÑO %s  ·  ENERGÍA MÍNIMA %d" % [int(d) / 60, int(d) % 60, _fmt(int(resumen["paredes"])), _fmt(int(resumen["dano"])), int(resumen["emin"])],
			Vector2(cx, py + 22), 18, Color(1, 1, 1, ra), 4)

func _exit_tree() -> void:
	var path := OS.get_environment("VIEW_LOG")
	if path == "" or nums_hist.is_empty():
		return
	var f := FileAccess.open(path, FileAccess.READ_WRITE if FileAccess.file_exists(path) else FileAccess.WRITE)
	f.seek_end()
	var parts: PackedStringArray = []
	for x in nums_hist:
		parts.append(str(x))
	f.store_line(",".join(parts))
	f.close()
