extends RefCounted
## Simulación determinista de Bolita Paredes.
## Tick fijo de 60 Hz, sin nodos ni física de Godot. La presentación solo lee el estado y `events`.
## Dos RNG separados derivados de la semilla: "gen" (nivel) y "juego" (desvío del rebote).

const TICK := 1.0 / 60.0
const ENGINE := "bolita-paredes-sim-0.3.0"
const BUCKET := 64.0
const PERM := ["dano", "dano2", "tam", "vel"]

var cfg: Dictionary
var config_hash := ""
var seed_value := 0
var gen_rng := RandomNumberGenerator.new()
var play_rng := RandomNumberGenerator.new()

var W := 540.0
var tick := 0
var bricks: Array = []          # Dictionary por ladrillo
var buckets: Dictionary = {}    # int(y/BUCKET) -> Array[int]
var moving_rows: Array = []     # {idx:[...], ox:[...], amp, ph, w}
var regen_list: Array = []
var orbs: Array = []
var zones: Array = []           # {y0, y1}
var tramo_y: Array = []
var final_idx := -1             # núcleo (última capa) del muro final
var muros: Array = []           # muros por capas: {slabs, hp, hp_max, top, end, final, etapa, reached, cracks, capa, rotas}
var muro_k := 0                 # muro que toca pelear ahora (el primero sin derribar)
var etapas_n := 1
var etapa_s: Array = []         # segundo en que cayó cada muro de etapa
var escombros := 0
var rotas_etapas: Array = []   # paredes rotas acumuladas al caer cada muro de etapa (resumen del video)
var e_min_etapas: Array = []   # energía mínima dentro de cada etapa terminada (el apuro de cada etapa)
var min_e_etapa := 1.0e9
var rescates_etapa := 0
var rescates := 0
var dano_tramo: Array = []      # daño de la bola al entrar a cada tramo (para calibrar la vida contra el daño esperado)
var _rows_stage := 1
var golpes_cuartil: Array = [[], [], [], []]   # golpes que costó cada pared común, por cuartil de su etapa (muestra)
var jefe_idx: Array = []
var jefes_rotos := 0
var energia_llegada := -1.0
var final_y := 0.0
var total_bricks := 0

var balls: Array = []           # {x, y, vx, vy, main}
var energy := 100.0
var level := 0
var next_level_at := 0
var broken := 0
var perm_stack: Array = []
var temps: Dictionary = {}      # tipo -> tick de expiración
var explosions: Array = []
var current_tramo := 0
var result := ""
var finished := false
var events: Array = []

# métricas
var last_damage_tick := 0
var dead_ticks := 0
var min_energy := 100.0
var min_energy_tick := 0
var upgrades_log: Array = []
var lost_log: Array = []
var final_reached_tick := -1
var final_hits := 0
var low_ticks := 0
var energy_samples: Array = []
var _hash := HashingContext.new()

# índices ordenados por y (para no recorrer todo el nivel en cada paso; misma lógica, mismo orden)
var _mr_y: Array = []           # y de cada fila móvil
var _rg_y: Array = []           # y de cada ladrillo que regenera
var _orb_y0: Array = []         # y de generación de los orbes del nivel (los primeros _orb_static de `orbs`)
var _orb_static := 0
var _orb_drift := 0.0           # máximo desplazamiento de un orbe del nivel (imán): ensancha la ventana
var _zone_y0: Array = []

# ------------------------------------------------------------------ arranque
## Config base + perfil opcional (config/perfiles/<perfil>.json: pozo, tunel, largo) + override JSON en línea.
static func load_cfg(path := "res://config/balance.json", override_json := "", perfil := "") -> Dictionary:
	var txt := FileAccess.get_file_as_string(path)
	var c = JSON.parse_string(txt)
	if perfil != "":
		var pt := FileAccess.get_file_as_string("res://config/perfiles/%s.json" % perfil)
		_merge(c, JSON.parse_string(pt))
		txt += pt
		c["_perfil"] = perfil
	if override_json != "":
		_merge(c, JSON.parse_string(override_json))
		txt += override_json
	c["_hash"] = txt.sha256_text().substr(0, 12)
	return c

static func _merge(dst: Dictionary, src: Dictionary) -> void:
	for k in src:
		if dst.has(k) and dst[k] is Dictionary and src[k] is Dictionary:
			_merge(dst[k], src[k])
		else:
			dst[k] = src[k]

func setup(c: Dictionary, s: int) -> void:
	cfg = c
	config_hash = String(c.get("_hash", ""))
	seed_value = s
	gen_rng.seed = ("%d:gen" % s).hash()
	play_rng.seed = ("%d:juego" % s).hash()
	W = float(cfg["mundo"]["ancho"])
	_generate()
	energy = float(cfg["energia"]["inicial"])
	next_level_at = int(cfg["progreso"]["nivel_base"])
	var a := gen_rng.randf_range(-0.6, 0.6)
	balls = [{"x": W * 0.5, "y": 60.0, "vx": sin(a) * 300.0, "vy": 100.0, "main": true}]
	_hash.start(HashingContext.HASH_SHA256)

# ------------------------------------------------------------------ generación
func _add_brick(b: Dictionary) -> int:
	var i := bricks.size()
	b["id"] = i
	b["alive"] = true
	b["max_hp"] = b["hp"]
	bricks.append(b)
	var k := int(floor(float(b["y"]) / BUCKET))
	var k2 := int(floor((float(b["y"]) + float(b["h"])) / BUCKET))
	for kk in range(k, k2 + 1):
		if not buckets.has(kk):
			buckets[kk] = []
		buckets[kk].append(i)
	return i

func _pick_orb(tr: int) -> String:
	var pesos: Dictionary = cfg["orbes"]["pesos"]
	var tot := 0.0
	for k in pesos:
		var w := float(pesos[k])
		if tr == 0 and k in ["multi", "perfora", "explosion", "iman"]:
			w *= 0.3
		tot += w
	var r := gen_rng.randf() * tot
	for k in pesos:
		var w := float(pesos[k])
		if tr == 0 and k in ["multi", "perfora", "explosion", "iman"]:
			w *= 0.3
		r -= w
		if r <= 0.0:
			return k
	return "dano"

func _generate() -> void:
	var m: Dictionary = cfg["mundo"]
	var L: Dictionary = cfg["ladrillos"]
	var cols := int(m["columnas"])
	var cw := W / cols
	var rh := float(m["alto_fila"])
	var bh := float(m["alto_ladrillo"])
	var mg := float(m["margen_ladrillo"])
	var y := float(m["inicio_y"])
	var row_g := 0
	var n_tr := int(m["tramos"])
	var rows := int(m["filas_por_tramo"])
	var O: Dictionary = cfg["orbes"]
	var rows_to_orb := gen_rng.randi_range(int(O["orbe_cada_min"]) / 2, int(O["orbe_cada_max"]) / 2)
	# etapas (perfil largo): cada una con sus tramos, su tema de dificultad y su propio muro por capas
	var per := n_tr
	var temas: Array = []
	if cfg.has("etapas"):
		etapas_n = int(cfg["etapas"]["n"])
		per = int(cfg["etapas"]["tramos"])
		n_tr = etapas_n * per
		temas = cfg["etapas"]["temas"]
	_rows_stage = per * rows
	for tr in n_tr:
		var e := tr / per
		var tl := tr % per
		var T: Dictionary
		if etapas_n > 1:
			T = _tema(cfg["tramos"][mini(tl + e, cfg["tramos"].size() - 1)], temas[e % temas.size()])
		else:
			T = cfg["tramos"][mini(tr, cfg["tramos"].size() - 1)]
			if cfg.has("tema"):
				# tema de dificultades de una partida suelta (Shorts): multiplica o fija las probabilidades de todos los tramos
				T = _tema(T, cfg["tema"])
		tramo_y.append(y)
		var lodo_from := -1
		if gen_rng.randf() < float(T["lodo"]):
			lodo_from = gen_rng.randi_range(2, rows - 6)
			zones.append({"y0": y + lodo_from * rh - 6.0, "y1": y + (lodo_from + 4) * rh})
		for r in rows:
			var empties: Array = []
			var hp_row := _hp_row(row_g)
			var full := (r % int(L["cada_pared_llena"])) == int(L["cada_pared_llena"]) - 1
			var fill := lerpf(float(L["relleno_min"]), float(L["relleno_max"]), float(tr) / maxf(1.0, n_tr - 1))
			if not full and gen_rng.randf() < float(T["movil"]):
				# fila móvil: un bloque compacto de 3–5 ladrillos que va y viene de lado a lado
				var n := gen_rng.randi_range(3, 5)
				var g := n * cw
				var mr := {"idx": [], "ox": [], "amp": (W - g) * 0.5, "ph": gen_rng.randf() * TAU,
					"w": float(L["movil_vel"]) * gen_rng.randf_range(0.8, 1.25)}
				for i in n:
					var hp := maxi(1, int(round(hp_row * gen_rng.randf_range(1.0 - float(L["variacion"]), 1.0 + float(L["variacion"])))))
					var bi := _add_brick({"x": 0.0, "y": y + mg * 0.5, "w": cw - mg, "h": bh, "hp": hp, "kind": "movil", "tramo": tr, "row": row_g})
					mr["idx"].append(bi)
					mr["ox"].append(i * cw + mg * 0.5)
				moving_rows.append(mr)
				_place_moving(mr)
			else:
				for c in cols:
					var x := c * cw + mg * 0.5
					if not full and gen_rng.randf() > fill:
						empties.append(x + (cw - mg) * 0.5)
						continue
					var hp := hp_row * gen_rng.randf_range(1.0 - float(L["variacion"]), 1.0 + float(L["variacion"]))
					if full:
						hp *= float(L["factor_pared_llena"])
					var kind := "normal"
					var roll := gen_rng.randf()
					var acc := float(T["blindado"])
					if roll < acc:
						kind = "blindado"
					elif roll < acc + float(T["bomba"]):
						kind = "bomba"
						hp *= 0.6
					elif roll < acc + float(T["bomba"]) + float(T["regen"]):
						kind = "regen"
					elif not full and roll < acc + float(T["bomba"]) + float(T["regen"]) + float(T["trampa"]):
						kind = "trampa"
						hp *= float(L["trampa_hp_frac"])
					var bi := _add_brick({"x": x, "y": y + mg * 0.5, "w": cw - mg, "h": bh, "hp": maxi(1, int(round(hp))), "kind": kind, "tramo": tr, "row": row_g})
					if kind == "regen":
						regen_list.append(bi)
			# mejoras espaciadas: un orbe cada `orbe_cada_min..max` filas, en un hueco de la fila
			rows_to_orb -= 1
			if rows_to_orb <= 0 and empties.size() > 0:
				orbs.append({"x": empties[gen_rng.randi_range(0, empties.size() - 1)], "y": y + bh * 0.5, "type": _pick_orb(tr), "alive": true, "tramo": tr})
				rows_to_orb = gen_rng.randi_range(int(O["orbe_cada_min"]), int(O["orbe_cada_max"]))
			y += rh
			row_g += 1
		var jc := int(cfg.get("jefes", {}).get("cada", 0))
		if jc > 0 and (tr + 1) % jc == 0 and tr < n_tr - 1 and (etapas_n == 1 or tl < per - 1):
			# muro jefe: de lado a lado, casi frena; al caer da energía y suelta una mejora que busca la bola
			y += 46.0
			var hp_j := _hp_row(row_g, true) * float(cfg["jefes"]["hp_mult"])
			jefe_idx.append(_add_brick({"x": 0.0, "y": y, "w": W, "h": float(cfg["jefes"]["alto"]), "hp": int(round(hp_j)), "kind": "jefe", "tramo": tr, "row": row_g}))
			y += float(cfg["jefes"]["alto"])
		y += float(m["respiro_entre_tramos"])
		if etapas_n > 1 and tl == per - 1 and e < etapas_n - 1:
			y += float(m["muro_final_respiro"]) - float(m["respiro_entre_tramos"])
			y = _add_muro(y, row_g, false, e, tr) + float(m["respiro_entre_tramos"]) + 60.0
	y += float(m["muro_final_respiro"]) - float(m["respiro_entre_tramos"])
	final_y = y
	_add_muro(y, row_g, true, etapas_n - 1, n_tr)
	final_idx = muros[-1]["slabs"][-1]
	total_bricks = bricks.size()
	_build_index()

## Vida base de una fila: exponencial (corto) o lineal (largo: crece al mismo paso que el daño).
## base = true: sin la curva de golpes dentro de la etapa (muros, jefes, escombros).
func _hp_row(row: int, base := false) -> float:
	var L: Dictionary = cfg["ladrillos"]
	if L.has("vida_por_dano"):
		# vida = daño ESPERADO de la bola en esa fila (tabla medida) × golpes deseados:
		# ~2,5 golpes al entrar a cada etapa, bajando a ~1 al final (cada etapa tiene su apuro y su alivio)
		var V: Dictionary = L["vida_por_dano"]
		# escala_fila: con ladrillos más grandes (menos filas por tramo) la tabla, medida en filas de la malla fina, se lee a escala
		var d := _interp(V["tabla"], float(row) * float(V.get("escala_fila", 1.0)))
		if base:
			return d
		var u := float(row % _rows_stage) / float(_rows_stage)
		return d * lerpf(float(V["golpes_inicio"]), float(V["golpes_fin"]), u) * float(V.get("golpes_mult", 1.0))
	if L.has("crecimiento_potencia"):
		# vida = hp0 + a·fila^p: sigue la curva medida del daño (nivel + mejoras), que crece más rápido que lineal
		return float(L["hp0"]) + float(L["crecimiento_potencia"][0]) * pow(float(row), float(L["crecimiento_potencia"][1]))
	if L.has("crecimiento_lineal"):
		return float(L["hp0"]) * (1.0 + float(L["crecimiento_lineal"]) * row)
	return float(L["hp0"]) * pow(float(L["crecimiento_fila"]), row)

static func _interp(tabla: Array, x: float) -> float:
	if x <= float(tabla[0][0]):
		return float(tabla[0][1])
	for i in range(1, tabla.size()):
		if x <= float(tabla[i][0]):
			var a: Array = tabla[i - 1]
			var b: Array = tabla[i]
			return lerpf(float(a[1]), float(b[1]), (x - float(a[0])) / (float(b[0]) - float(a[0])))
	var l: Array = tabla[-1]
	return float(l[1])

## Tema de una etapa: multiplica (o fija con "=") las probabilidades del tramo.
func _tema(base: Dictionary, tema: Dictionary) -> Dictionary:
	var T := base.duplicate()
	for k in tema:
		if k == "nombre" or not T.has(k):
			continue
		T[k] = float(T[k]) * float(tema[k])
	for k in tema.get("fijo", {}):
		T[k] = float(tema["fijo"][k])
	return T

## Muro por capas (losas de lado a lado). La última es el núcleo: recibe menos daño.
func _add_muro(y: float, row_g: int, final: bool, etapa: int, tr: int) -> float:
	var M: Dictionary = cfg["muro_final"]
	var mult := float(M["hp_mult"] if final else M.get("hp_mult_etapa", M["hp_mult"]))
	if not final:
		mult *= 1.0 + float(M.get("hp_mult_etapa_crece", 0.0)) * etapa
	var total := _hp_row(row_g, true) * mult
	var n := int(M["capas"])
	var ch := float(M["capa_alto"])
	var nf := float(M["nucleo_frac"] if final else M.get("nucleo_frac_etapa", M["nucleo_frac"]))
	var k := muros.size()
	var g := {"slabs": [], "hp": 0, "hp_max": 0, "top": y, "end": y + n * ch, "final": final, "etapa": etapa,
		"reached": -1, "cracks": 0, "capa": false, "rotas": 0}
	for i in n:
		var hp: float = total * nf if i == n - 1 else total * (1.0 - nf) / float(n - 1)
		var bi := _add_brick({"x": 0.0, "y": y + i * ch, "w": W, "h": ch, "hp": maxi(1, int(round(hp))), "kind": "muro",
			"tramo": tr, "row": row_g, "muro": k, "capa_i": i, "nucleo": i == n - 1})
		g["slabs"].append(bi)
		g["hp"] = int(g["hp"]) + int(bricks[bi]["hp"])
	g["hp_max"] = g["hp"]
	muros.append(g)
	return float(g["end"])

func _build_index() -> void:
	for mr in moving_rows:
		_mr_y.append(float(bricks[mr["idx"][0]]["y"]))
	for bi in regen_list:
		_rg_y.append(float(bricks[bi]["y"]))
	_orb_static = orbs.size()
	for o in orbs:
		_orb_y0.append(float(o["y"]))
	for z in zones:
		_zone_y0.append(float(z["y0"]))

func _place_moving(mr: Dictionary) -> void:
	var off: float = mr["amp"] * (sin(mr["ph"] + tick * TICK * mr["w"]))
	for i in mr["idx"].size():
		bricks[mr["idx"][i]]["x"] = mr["ox"][i] + mr["amp"] + off

# ------------------------------------------------------------------ consultas
## Daño = (inicial + nivel) × (1 + dano_frac por cada «+daño») × 2 si tiene «×2».
func dmg() -> int:
	var base := float(int(cfg["progreso"]["dano_inicial"]) + level)
	var m := 1.0 + float(cfg["progreso"].get("dano_frac", 0.0)) * count_perm("dano")
	if count_perm("dano2") > 0:
		m *= 2.0
	return maxi(1, int(round(base * m)))

func count_perm(t: String) -> int:
	var n := 0
	for p in perm_stack:
		if p == t:
			n += 1
	return n

func radius() -> float:
	return float(cfg["bola"]["radio"]) + float(cfg["bola"]["radio_por_tamano"]) * count_perm("tam")

func speed_mult() -> float:
	return 1.0 + float(cfg["bola"]["vel_por_mejora"]) * count_perm("vel")

func has_temp(t: String) -> bool:
	return temps.has(t) and int(temps[t]) > tick

func temp_left(t: String) -> float:
	return maxf(0.0, (int(temps.get(t, 0)) - tick) * TICK) if temps.has(t) else 0.0

func in_zone(y: float) -> bool:
	# las zonas no se solapan y están ordenadas por y0: basta mirar la última que empieza antes de y
	var i := _zone_y0.bsearch(y, false) - 1
	if i < 0:
		return false
	var z: Dictionary = zones[i]
	return y >= z["y0"] and y <= z["y1"]

func seconds() -> float:
	return tick * TICK

func main_ball() -> Dictionary:
	return balls[0]

func final_hp() -> int:
	return maxi(0, int(muros[-1]["hp"]))

func muro_actual() -> Dictionary:
	return muros[mini(muro_k, muros.size() - 1)]

func muro_frac(g: Dictionary) -> float:
	return maxf(0.0, float(g["hp"])) / float(g["hp_max"])

## Primera losa viva de un muro (el frente que se ve golpear).
func muro_frente(g: Dictionary) -> int:
	for bi in g["slabs"]:
		if bricks[bi]["alive"]:
			return bi
	return g["slabs"][-1]

func drain_rate() -> float:
	var E: Dictionary = cfg["energia"]
	var g: Dictionary = muro_actual()
	if int(g["reached"]) >= 0:
		# el muro aprieta: el gasto sube con cada segundo de pelea (acota las peleas largas)
		return float(E["gasto_muro_final"]) + float(E.get("gasto_muro_rampa", 0.0)) * (tick - int(g["reached"])) * TICK
	var extra := 0.0
	if etapas_n > 1:
		extra = float(cfg["etapas"].get("gasto_por_etapa", 0.0)) * muro_k + float(cfg["etapas"].get("gasto_por_etapa2", 0.0)) * muro_k * muro_k
	var base := float(E["gasto_base"])
	if etapas_n > 1 and cfg["etapas"].has("gasto_mult"):
		# gasto calibrado por etapa (el tema de cada etapa la hace más o menos cara): mismo apuro en todas
		var gm: Array = cfg["etapas"]["gasto_mult"]
		base *= float(gm[mini(muro_k, gm.size() - 1)])
	return base + float(E["gasto_por_tramo"]) * current_tramo + extra

# ------------------------------------------------------------------ paso
func step() -> void:
	if finished:
		return
	events.clear()
	tick += 1
	var dt := TICK
	# temporales que vencen
	for t in temps.keys():
		if int(temps[t]) == tick:
			events.append({"t": "temp_fin", "tipo": t})
			if t == "multi":
				balls = [balls[0]]
	# solo se actualiza lo cercano a la bola (la posición de los móviles depende solo del tick: es determinista igual)
	var near_y: float = balls[0]["y"]
	var lo := _mr_y.bsearch(near_y - 1510.0)
	var hi := _mr_y.bsearch(near_y + 1510.0)
	for mi in range(lo, hi):
		var mr: Dictionary = moving_rows[mi]
		if absf(float(bricks[mr["idx"][0]]["y"]) - near_y) < 1500.0:
			_place_moving(mr)
	var regen_rate := float(cfg["ladrillos"]["regen_por_s"])
	lo = _rg_y.bsearch(near_y - 1510.0)
	hi = _rg_y.bsearch(near_y + 1510.0)
	for ri in range(lo, hi):
		var bi: int = regen_list[ri]
		var b: Dictionary = bricks[bi]
		if b["alive"] and b["hp"] < b["max_hp"] and absf(float(b["y"]) - near_y) < 1500.0:
			b["regen_acc"] = float(b.get("regen_acc", 0.0)) + float(b["max_hp"]) * regen_rate * dt
			if b["regen_acc"] >= 1.0:
				var add := int(b["regen_acc"])
				b["hp"] = mini(int(b["max_hp"]), int(b["hp"]) + add)
				b["regen_acc"] -= add
	for b in balls:
		_step_ball(b, dt)
	_orbs_step(dt)
	_explosions_step()
	# tramo actual y llegada al muro final
	var my: float = balls[0]["y"]
	while current_tramo + 1 < tramo_y.size() and my > tramo_y[current_tramo + 1]:
		current_tramo += 1
		dano_tramo.append(dmg())
		events.append({"t": "tramo", "n": current_tramo})
	var g: Dictionary = muro_actual()
	if int(g["reached"]) < 0 and my > float(g["top"]) - 260.0:
		g["reached"] = tick
		if g["final"]:
			final_reached_tick = tick
			energia_llegada = energy
		events.append({"t": "muro_final", "final": g["final"], "etapa": g["etapa"]})
		var rec := float(cfg["energia"].get("recarga_final", 0.0))
		if rec > 0.0:
			energy = minf(float(cfg["energia"]["max"]), energy + rec)
			events.append({"t": "recarga", "n": rec})
	# energía
	if seconds() > float(cfg["energia"]["gracia_s"]):
		energy -= drain_rate() * dt
	if energy < min_energy:
		min_energy = energy
		min_energy_tick = tick
	if energy < min_e_etapa:
		min_e_etapa = energy
	if etapas_n > 1 and cfg["etapas"].has("rescate"):
		# rescate: con la energía bajo el umbral aparece UNA energía que busca la bola (tope por etapa). Hay apuro sin
		# que la etapa sea una lotería: la segunda vez ya no hay red.
		var RS: Dictionary = cfg["etapas"]["rescate"]
		if energy < float(RS["umbral"]) and rescates_etapa < int(RS["por_etapa"]) and energy > 0.0:
			rescates_etapa += 1
			rescates += 1
			orbs.append({"x": W * (0.25 + 0.5 * play_rng.randf()), "y": float(balls[0]["y"]) + 220.0, "type": "energia",
				"alive": true, "tramo": -1})
			events.append({"t": "rescate"})
	if energy < 50.0:
		low_ticks += 1
	if tick % 300 == 0:
		energy_samples.append(int(energy))
	if tick - last_damage_tick > 90:
		dead_ticks += 1
	if tick % 60 == 0:
		_hash.update(("%d|%.2f|%.2f|%d|%d|%.3f|%d" % [tick, my, balls[0]["x"], broken, final_hp(), energy, dmg()]).to_utf8_buffer())
	if int(muros[-1]["hp"]) <= 0:
		_finish("victoria")
	elif energy <= 0.0:
		energy = 0.0
		_finish("derrota")
	elif tick >= int(cfg["mundo"]["max_segundos"]) * 60:
		_finish("tiempo")

func _finish(r: String) -> void:
	result = r
	finished = true
	events.append({"t": "fin", "r": r})

func _step_ball(b: Dictionary, dt: float) -> void:
	var B: Dictionary = cfg["bola"]
	var L: Dictionary = cfg["ladrillos"]
	var lodo := in_zone(b["y"])
	var g := float(B["gravedad"]) * (float(L["lodo_gravedad"]) if lodo else 1.0)
	var vmax := float(B["vel_max"]) * speed_mult()
	if lodo:
		vmax = float(L["lodo_vel_max"])
	var v := Vector2(b["vx"], b["vy"])
	v.y += g * dt
	if v.length() > vmax:
		v = v.normalized() * vmax
	var r := radius()
	var n := maxi(1, int(ceil(v.length() * dt / float(B["paso_max_px"]))))
	var sub := dt / n
	var p := Vector2(b["x"], b["y"])
	for s in n:
		p += v * sub
		if p.x < r:
			p.x = r
			v.x = absf(v.x)
		elif p.x > W - r:
			p.x = W - r
			v.x = -absf(v.x)
		if p.y < r:
			p.y = r
			v.y = absf(v.y)
		# colisión con el ladrillo de mayor penetración
		var best := -1
		var best_pen := 0.0
		var best_n := Vector2.ZERO
		var k0 := int(floor((p.y - r) / BUCKET))
		var k1 := int(floor((p.y + r) / BUCKET))
		# (un ladrillo repetido en dos cubetas da la misma penetración y no reemplaza al mejor: no hace falta deduplicar)
		for k in range(k0, k1 + 1):
			if not buckets.has(k):
				continue
			for bi in buckets[k]:
				var br: Dictionary = bricks[bi]
				if not br["alive"]:
					continue
				var cx := clampf(p.x, br["x"], br["x"] + br["w"])
				var cy := clampf(p.y, br["y"], br["y"] + br["h"])
				var d := Vector2(p.x - cx, p.y - cy)
				var dl := d.length()
				if dl >= r:
					continue
				var nrm: Vector2
				var pen: float
				if dl > 0.0001:
					nrm = d / dl
					pen = r - dl
				else:
					# centro dentro del ladrillo: sale por el lado más cercano
					var opts := [[p.x - br["x"], Vector2.LEFT], [br["x"] + br["w"] - p.x, Vector2.RIGHT],
						[p.y - br["y"], Vector2.UP], [br["y"] + br["h"] - p.y, Vector2.DOWN]]
					var mi := 0
					for oi in range(1, 4):
						if opts[oi][0] < opts[mi][0]:
							mi = oi
					nrm = opts[mi][1]
					pen = opts[mi][0] + r
				if pen > best_pen:
					best_pen = pen
					best = bi
					best_n = nrm
		if best >= 0:
			var pierce := _hit(best, p - best_n * r)
			if not pierce:
				p += best_n * best_pen
				if v.dot(best_n) < 0.0:
					v = v - 2.0 * v.dot(best_n) * best_n
				# rebote con impulso fijo + desvío leve (el RNG de juego)
				var reb := float(B["rebote"]) * speed_mult() * (float(L["lodo_rebote"]) if lodo else 1.0)
				if bricks[best]["kind"] == "muro":
					reb *= float(cfg["muro_final"].get("empuje", 1.0))   # el muro empuja: la bola rebota con recorrido
				v = v.normalized().rotated(play_rng.randf_range(-float(B["jitter_rad"]), float(B["jitter_rad"]))) * maxf(reb, v.length() * 0.6)
				# salida mínima a lo largo de la normal: sin esto la bola "rueda" pegada a una superficie y golpea cada tick
				var spd := v.length()
				var vn := v.dot(best_n)
				var min_n := float(B.get("min_salida_frac", 0.55)) * spd
				if vn < min_n:
					v += best_n * (min_n - vn)
					v = v.normalized() * spd
				var minvx := float(B["min_vx_frac"]) * v.length()
				if absf(v.x) < minvx:
					v.x = minvx * (1.0 if play_rng.randf() < 0.5 else -1.0)
				break
	b["x"] = p.x
	b["y"] = p.y
	b["vx"] = v.x
	b["vy"] = v.y

## Golpe de una bola. Devuelve true si la bola atraviesa (perforación).
func _hit(bi: int, at: Vector2) -> bool:
	var br: Dictionary = bricks[bi]
	var d := dmg()
	if br["kind"] == "blindado":
		d = maxi(1, int(ceil(d * float(cfg["ladrillos"]["blindaje_factor"]))))
	var g = null
	if br["kind"] == "muro":
		g = muros[int(br["muro"])]
		if br["nucleo"]:
			# núcleo: la última capa resiste (el final se estira justo cuando falta poco)
			d = maxi(1, int(ceil(d * float(cfg["muro_final"]["nucleo_factor"]))))
			if not g["capa"]:
				g["capa"] = true
				if g["final"]:
					final_capa = true
				events.append({"t": "capa", "final": g["final"]})
	if br["kind"] == "trampa":
		_trap(at)
	var pierce: bool = has_temp("perfora") and not (br["kind"] in ["muro", "blindado", "jefe"]) and int(br["hp"]) <= d * 3
	if pierce:
		d = maxi(d, int(br["hp"]))
	if g != null:
		g["hp"] = int(g["hp"]) - mini(d, int(br["hp"]))
	br["hp"] = int(br["hp"]) - d
	br["golpes"] = int(br.get("golpes", 0)) + 1
	last_damage_tick = tick
	if g != null:
		if g["final"]:
			final_hits += 1
		_final_cracks(g)
	var broke: bool = br["hp"] <= 0
	events.append({"t": "golpe", "i": bi, "x": at.x, "y": at.y, "kind": br["kind"], "rompe": broke, "d": d})
	if has_temp("explosion"):
		explosions.append({"x": at.x, "y": at.y, "r": float(cfg["orbes"]["explosion_radio"]),
			"d": maxi(1, int(ceil(d * float(cfg["orbes"]["explosion_frac"])))), "src": bi, "chico": true})
	if broke:
		_destroy(bi)
	return pierce and broke

## El muro final se agrieta cada 25 % y suelta una energía + una mejora temporal (posibilidad de remontada).
var final_cracks := 0
var final_capa := false
func _final_cracks(g: Dictionary) -> void:
	var frac := muro_frac(g)
	var n_drops := int(cfg["muro_final"].get("grietas", 3))
	while int(g["cracks"]) < n_drops and frac <= 1.0 - float(int(g["cracks"]) + 1) / float(n_drops + 1):
		g["cracks"] = int(g["cracks"]) + 1
		if g["final"]:
			final_cracks = g["cracks"]
		events.append({"t": "grieta", "n": g["cracks"]})
		var cx := W * (0.3 + 0.4 * play_rng.randf())
		var fy: float = bricks[muro_frente(g)]["y"]
		orbs.append({"x": cx, "y": fy - 70.0, "type": "energia", "alive": true, "tramo": -1, "vy": -60.0})

## Contraataque al caer una capa: el muro escupe escombros por encima de la capa siguiente.
func _escombros(g: Dictionary, ny: float, row: int) -> void:
	var M: Dictionary = cfg["muro_final"]
	var cols := int(cfg["mundo"]["columnas"])
	var cw := W / cols
	var mg := float(cfg["mundo"]["margen_ladrillo"])
	var bh := float(cfg["mundo"]["alto_ladrillo"])
	var ey := ny - float(M["escombros_dist"])
	var want := play_rng.randi_range(int(M["escombros_min"]), int(M["escombros_max"]))
	var cells: Array = []
	for c in cols:
		cells.append(c)
	for i in range(cols - 1, 0, -1):
		var j := play_rng.randi_range(0, i)
		var t = cells[i]
		cells[i] = cells[j]
		cells[j] = t
	var put := 0
	for c in cells:
		if put >= want:
			break
		var rect := Rect2(c * cw + mg * 0.5, ey, cw - mg, bh)
		var free := true
		for b in balls:
			if rect.grow(radius() + 6.0).has_point(Vector2(b["x"], b["y"])):
				free = false
		if not free:
			continue
		var hp := maxi(1, int(round(_hp_row(row, true) * float(M["escombros_hp"]) * play_rng.randf_range(0.8, 1.2))))
		_add_brick({"x": rect.position.x, "y": ey, "w": rect.size.x, "h": bh, "hp": hp, "kind": "escombro", "tramo": -1, "row": row})
		escombros += 1
		put += 1


func _destroy(bi: int) -> void:
	var br: Dictionary = bricks[bi]
	if not br["alive"]:
		return
	br["alive"] = false
	br["hp"] = 0
	broken += 1
	if br["kind"] in ["normal", "movil", "bomba", "regen"] and br.has("golpes"):
		var q: int = clampi(int(4.0 * float(int(br["row"]) % _rows_stage) / float(_rows_stage)), 0, 3)
		if golpes_cuartil[q].size() < 400:
			golpes_cuartil[q].append(int(br["golpes"]))
	energy = minf(float(cfg["energia"]["max"]), energy + float(cfg["energia"]["por_pared"]))
	events.append({"t": "rompe", "i": bi, "kind": br["kind"]})
	if broken >= next_level_at:
		level += 1
		next_level_at = broken + int(cfg["progreso"]["nivel_base"]) + int(cfg["progreso"]["nivel_paso"]) * level
		events.append({"t": "nivel", "n": level})
	if br["kind"] == "jefe":
		jefes_rotos += 1
		energy = minf(float(cfg["energia"]["max"]), energy + float(cfg["jefes"]["energia"]))
		var opts := ["dano", "tam", "vel", "dano"]
		orbs.append({"x": W * 0.5, "y": br["y"] + br["h"] + 60.0, "type": opts[play_rng.randi_range(0, 3)], "alive": true, "tramo": -1})
		events.append({"t": "jefe_cae", "i": bi})
	if br["kind"] == "muro":
		var g: Dictionary = muros[int(br["muro"])]
		g["rotas"] = int(g["rotas"]) + 1
		if br["nucleo"]:
			g["hp"] = 0
			if not g["final"]:
				# etapa superada: recompensa grande y a la siguiente
				var R: Dictionary = cfg["etapas"]
				if R.has("energia_al_entrar"):
					# cada etapa arranca con la misma energía: las etapas son independientes y cada una tiene su apuro
					energy = float(R["energia_al_entrar"])
				else:
					energy = minf(float(cfg["energia"]["max"]), energy + float(R["recompensa_energia"]))
				var opts := ["dano2" if count_perm("dano2") == 0 else "dano", "tam", "vel", "dano"]
				orbs.append({"x": W * 0.5, "y": br["y"] + br["h"] + 60.0, "type": opts[play_rng.randi_range(0, 3)], "alive": true, "tramo": -1})
				etapa_s.append(snappedf(seconds(), 0.1))
				e_min_etapas.append(snappedf(min_e_etapa, 0.1))
				rotas_etapas.append(broken)
				min_e_etapa = energy
				rescates_etapa = 0
				muro_k += 1
				events.append({"t": "etapa", "n": int(g["etapa"]) + 1, "i": bi})
		else:
			events.append({"t": "capa_cae", "i": bi, "final": g["final"], "quedan": g["slabs"].size() - int(g["rotas"])})
			_escombros(g, float(br["y"]) + float(br["h"]), int(br["row"]))
	if br["kind"] == "bomba":
		explosions.append({"x": br["x"] + br["w"] * 0.5, "y": br["y"] + br["h"] * 0.5, "r": float(cfg["ladrillos"]["bomba_radio"]),
			"d": int(ceil(dmg() * float(cfg["ladrillos"]["bomba_mult"]))), "src": bi, "chico": false})

func _trap(at: Vector2) -> void:
	energy -= float(cfg["energia"]["trampa"])
	var lost := ""
	# roba la mejora permanente más reciente (el ×2 de daño no se roba: es demasiado decisivo)
	for i in range(perm_stack.size() - 1, -1, -1):
		if perm_stack[i] != "dano2":
			lost = perm_stack[i]
			perm_stack.remove_at(i)
			lost_log.append([snappedf(seconds(), 0.1), lost])
			break
	events.append({"t": "trampa", "x": at.x, "y": at.y, "pierde": lost})

func _explosions_step() -> void:
	var guard := 0
	while explosions.size() > 0 and guard < 24:
		guard += 1
		var e: Dictionary = explosions.pop_front()
		events.append({"t": "explota", "x": e["x"], "y": e["y"], "r": e["r"], "chico": e["chico"]})
		var k0 := int(floor((e["y"] - e["r"]) / BUCKET))
		var k1 := int(floor((e["y"] + e["r"]) / BUCKET))
		var seen := {}
		for k in range(k0, k1 + 1):
			if not buckets.has(k):
				continue
			for bi in buckets[k]:
				if seen.has(bi) or bi == e["src"]:
					continue
				seen[bi] = true
				var br: Dictionary = bricks[bi]
				if not br["alive"] or br["kind"] == "muro":
					continue   # los muros por capas no reciben explosiones: se derriban a golpes
				var cx := clampf(e["x"], br["x"], br["x"] + br["w"])
				var cy := clampf(e["y"], br["y"], br["y"] + br["h"])
				if Vector2(e["x"] - cx, e["y"] - cy).length() > e["r"]:
					continue
				var d: int = e["d"]
				if br["kind"] == "blindado":
					d = maxi(1, int(ceil(d * float(cfg["ladrillos"]["blindaje_factor"]))))
				br["hp"] = int(br["hp"]) - d
				last_damage_tick = tick
				events.append({"t": "golpe", "i": bi, "x": cx, "y": cy, "kind": br["kind"], "rompe": br["hp"] <= 0, "d": d, "expl": true})
				if br["hp"] <= 0:
					_destroy(bi)
	explosions.clear()

func _orbs_step(dt: float) -> void:
	var O: Dictionary = cfg["orbes"]
	var iman := has_temp("iman")
	var my: float = balls[0]["y"]
	var lo := _orb_y0.bsearch(my - 401.0 - _orb_drift)
	var hi := _orb_y0.bsearch(my + 401.0 + _orb_drift)
	var todo: Array = []
	for oi in range(lo, hi):
		todo.append(oi)
	for oi in range(_orb_static, orbs.size()):
		todo.append(oi)
	for oi in todo:
		var o: Dictionary = orbs[oi]
		if not o["alive"] or absf(o["y"] - my) > 400.0:
			continue
		var op := Vector2(o["x"], o["y"])
		if int(o["tramo"]) == -1:
			# lo que suelta el muro final va solo hacia la bola principal (rescate visible, no regalo instantáneo)
			op = op.move_toward(Vector2(balls[0]["x"], balls[0]["y"]), float(O.get("grieta_vel", 170.0)) * dt)
			o["x"] = op.x
			o["y"] = op.y
		for b in balls:
			var bp := Vector2(b["x"], b["y"])
			var dist := op.distance_to(bp)
			if iman and dist < float(O["iman_radio"]):
				op = op.move_toward(bp, float(O["iman_vel"]) * dt)
				o["x"] = op.x
				o["y"] = op.y
				if oi < _orb_static:
					_orb_drift = maxf(_orb_drift, absf(op.y - float(_orb_y0[oi])))
				dist = op.distance_to(bp)
			if dist < radius() + 13.0:
				o["alive"] = false
				_apply_orb(String(o["type"]), op)
				break

func _apply_orb(t: String, at: Vector2) -> void:
	var O: Dictionary = cfg["orbes"]
	var mx: Dictionary = O["max"]
	var tt := t
	if t in PERM:
		if mx.has(t) and count_perm(t) >= int(mx[t]):
			tt = "dano"
		if tt == "dano" and mx.has("dano") and count_perm("dano") >= int(mx["dano"]):
			tt = "energia"   # todo al máximo: la mejora se vuelve energía
	if tt in PERM:
		perm_stack.append(tt)
	elif tt == "energia":
		energy = minf(float(cfg["energia"]["max"]), energy + float(cfg["energia"]["orbe"]))
	else:
		temps[t] = tick + int(float(O["temp_s"][t]) * 60.0)
		if t == "multi":
			var src: Dictionary = balls[0]
			var want := mini(int(O["max_bolas"]), 1 + int(O["multi_extra"]))
			var k := 0
			while balls.size() < want:
				var ang := (k + 1) * 0.9 * (1.0 if k % 2 == 0 else -1.0)
				var v := Vector2(src["vx"], src["vy"]).rotated(ang)
				if v.y > 0:
					v.y = -absf(v.y)
				balls.append({"x": src["x"], "y": src["y"], "vx": v.x, "vy": v.y, "main": false})
				k += 1
	upgrades_log.append([snappedf(seconds(), 0.1), tt])
	events.append({"t": "orbe", "tipo": tt, "x": at.x, "y": at.y})

# ------------------------------------------------------------------ salida
func state_hash() -> String:
	var c := _hash.finish()
	_hash = HashingContext.new()
	_hash.start(HashingContext.HASH_SHA256)
	_hash.update(c)
	return c.hex_encode().substr(0, 16)

func summary() -> Dictionary:
	var fg: Dictionary = muros[-1]
	return {
		"seed": seed_value, "engine": ENGINE, "godot": Engine.get_version_info()["string"], "config_hash": config_hash,
		"result": result, "ticks": tick, "s": snappedf(seconds(), 0.01),
		"paredes_rotas": broken, "paredes_total": total_bricks, "nivel": level, "dano_final": dmg(),
		"energia_min": snappedf(min_energy, 0.1), "energia_min_s": snappedf(min_energy_tick * TICK, 0.1), "energia_fin": snappedf(energy, 0.1),
		"muro_final_hp": int(fg["hp_max"]), "muro_final_restante": maxi(0, int(fg["hp"])),
		"muro_final_frac": snappedf(muro_frac(fg), 0.001),
		"etapas": etapas_n, "etapa_alcanzada": mini(muro_k, muros.size() - 1) + 1, "etapa_s": etapa_s, "e_min_etapas": e_min_etapas + [snappedf(min_e_etapa, 0.1)], "rescates": rescates,
		"pelea_final_s": snappedf((tick - final_reached_tick) * TICK, 0.1) if final_reached_tick >= 0 else -1.0,
		"escombros": escombros, "dano_tramo": dano_tramo, "golpes_cuartil": golpes_cuartil,
		"en_muro": int(muro_actual()["reached"]) >= 0, "muro_actual_frac": snappedf(muro_frac(muro_actual()), 0.001),
		"llega_muro_s": snappedf(final_reached_tick * TICK, 0.1) if final_reached_tick >= 0 else -1.0,
		"golpes_muro": final_hits,
		"mejoras": upgrades_log, "perdidas": lost_log,
		"muerto_s": snappedf(dead_ticks * TICK, 0.1),
		"perfil": String(cfg.get("_perfil", "")), "jefes": jefe_idx.size(), "jefes_rotos": jefes_rotos,
		"energia_llegada": snappedf(energia_llegada, 0.1),
		"bajo50_frac": snappedf(float(low_ticks) / maxf(1.0, tick), 0.01), "energia_cada5s": energy_samples,
	}
