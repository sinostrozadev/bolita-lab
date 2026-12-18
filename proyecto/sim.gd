extends RefCounted
## Simulación pura (sin dibujo). Paso fijo 1/60 s. Misma semilla => mismos eventos.

const DT := 1.0 / 60.0
const C := Vector2(560, 540)      # centro de la arena
const R := 470.0                  # radio de la arena
const MAX_T := 90.0

const NAMES := ["FÉNIX", "TITÁN", "VÍBORA", "CENTELLA"]
const COLORS := [Color(1.0, 0.32, 0.25), Color(0.3, 0.62, 1.0), Color(0.3, 1.0, 0.5), Color(1.0, 0.8, 0.2)]
const PICKUPS := ["plasma", "rayo", "escudo", "x2"]

var rng := RandomNumberGenerator.new()
var frame := 0
var t := 0.0
var level := 1
var fighters: Array = []
var bullets: Array = []
var pickups: Array = []
var saws: Array = []
var events: Array = []          # eventos de ESTE paso (los lee la vista)
var evlog := PackedStringArray()  # registro completo (para el hash)
var finished := false
var winner := -1
var next_pickup := 1.2
var leader := -1
var lead_changes := 0
var min_winner_hp := 100.0

func _init(seed_value: int) -> void:
	rng.seed = seed_value
	for i in 4:
		var a := TAU * i / 4.0 + 0.4
		var dir := Vector2.from_angle(rng.randf() * TAU)
		fighters.append({
			"id": i, "pos": C + Vector2.from_angle(a) * 260.0, "vel": dir * 240.0, "r": 34.0,
			"hp": 100.0, "alive": true, "weapon": "pistola", "wtime": 0.0, "cd": rng.randf() * 0.5,
			"shield": 0.0, "mult": 0.0, "kills": 0, "hurt": 0.0,
		})
	for k in 2:
		saws.append({"ang": PI * k, "rad": 250.0, "r": 30.0, "hitcd": [0.0, 0.0, 0.0, 0.0]})

func _ev(e: Dictionary) -> void:
	e["f"] = frame
	events.append(e)
	var s := "%d %s" % [frame, e["type"]]
	for k in ["a", "b", "kind", "dmg", "x", "y"]:
		if e.has(k):
			var v = e[k]
			s += " %s=%s" % [k, str(snappedf(v, 0.01)) if v is float else str(v)]
	evlog.append(s)

func alive_ids() -> Array:
	var out := []
	for f in fighters:
		if f["alive"]:
			out.append(f["id"])
	return out

func step() -> void:
	events.clear()
	if finished:
		return
	frame += 1
	t += DT
	# --- nivel: cada 6 s todo se vuelve más peligroso
	var new_level := 1 + int(t / 6.0)
	if new_level != level:
		level = new_level
		if saws.size() < 2 + level / 2:
			saws.append({"ang": rng.randf() * TAU, "rad": 120.0 + rng.randf() * 280.0, "r": 26.0, "hitcd": [0.0, 0.0, 0.0, 0.0]})
		_ev({"type": "level", "kind": level})
	# --- recogibles
	next_pickup -= DT
	if next_pickup <= 0.0 and pickups.size() < 3:
		next_pickup = 2.2 - min(level, 5) * 0.2
		var p := C + Vector2.from_angle(rng.randf() * TAU) * sqrt(rng.randf()) * R * 0.7
		var kind: String = PICKUPS[rng.randi() % PICKUPS.size()]
		pickups.append({"pos": p, "kind": kind})
		_ev({"type": "spawn", "kind": kind, "x": p.x, "y": p.y})
	# --- sierras
	for s in saws:
		s["ang"] += DT * (1.2 + level * 0.25) * (1.0 if s["rad"] > 200.0 else -1.3)
		s["pos"] = C + Vector2.from_angle(s["ang"]) * s["rad"]
		for i in 4:
			s["hitcd"][i] = max(0.0, s["hitcd"][i] - DT)
	# --- combatientes
	for f in fighters:
		if not f["alive"]:
			continue
		f["vel"] = f["vel"].rotated(rng.randf_range(-0.04, 0.04))
		var sp := 240.0 + level * 12.0
		f["vel"] = f["vel"].normalized() * lerpf(f["vel"].length(), sp, 0.05)
		f["pos"] += f["vel"] * DT
		var d: Vector2 = f["pos"] - C
		if d.length() > R - f["r"]:
			var n := d.normalized()
			f["pos"] = C + n * (R - f["r"])
			f["vel"] = f["vel"].bounce(n)
			_ev({"type": "wall", "a": f["id"]})
		for key in ["shield", "mult", "hurt"]:
			f[key] = max(0.0, f[key] - DT)
		if f["weapon"] != "pistola":
			f["wtime"] -= DT
			if f["wtime"] <= 0.0:
				f["weapon"] = "pistola"
		# sierras
		for s in saws:
			if s["hitcd"][f["id"]] <= 0.0 and f["pos"].distance_to(s["pos"]) < f["r"] + s["r"]:
				s["hitcd"][f["id"]] = 0.6
				f["vel"] = (f["pos"] - s["pos"]).normalized() * 420.0
				_damage(-1, f, 9.0 + level * 2.0, "sierra")
	# choques entre combatientes
	for i in 4:
		for j in range(i + 1, 4):
			var a = fighters[i]
			var b = fighters[j]
			if not (a["alive"] and b["alive"]):
				continue
			var d: Vector2 = b["pos"] - a["pos"]
			var mind: float = a["r"] + b["r"]
			if d.length() < mind and d.length() > 0.001:
				var n := d.normalized()
				var overlap := mind - d.length()
				a["pos"] -= n * overlap * 0.5
				b["pos"] += n * overlap * 0.5
				var va: float = a["vel"].dot(n)
				var vb: float = b["vel"].dot(n)
				a["vel"] += n * (vb - va)
				b["vel"] += n * (va - vb)
				_ev({"type": "bump", "a": i, "b": j})
	# recoger
	for f in fighters:
		if not f["alive"]:
			continue
		for k in range(pickups.size() - 1, -1, -1):
			var p = pickups[k]
			if f["pos"].distance_to(p["pos"]) < f["r"] + 22.0:
				pickups.remove_at(k)
				match p["kind"]:
					"plasma", "rayo":
						f["weapon"] = p["kind"]
						f["wtime"] = 6.0
					"escudo":
						f["shield"] = 4.0
					"x2":
						f["mult"] = 5.0
				_ev({"type": "pickup", "a": f["id"], "kind": p["kind"]})
	# disparar
	for f in fighters:
		if not f["alive"]:
			continue
		f["cd"] -= DT
		if f["cd"] > 0.0:
			continue
		var target = _nearest_enemy(f)
		if target == null:
			continue
		var aim: Vector2 = (target["pos"] - f["pos"]).normalized().rotated(rng.randf_range(-0.12, 0.12))
		match f["weapon"]:
			"pistola":
				f["cd"] = 0.55
				_bullet(f, aim, 720.0, 5.0, "bala")
			"plasma":
				f["cd"] = 0.7
				for k in 5:
					_bullet(f, aim.rotated((k - 2) * 0.16), 600.0, 4.5, "plasma")
				_ev({"type": "fire", "a": f["id"], "kind": "plasma"})
			"rayo":
				f["cd"] = 1.0
				_ev({"type": "beam", "a": f["id"], "b": target["id"], "x": target["pos"].x, "y": target["pos"].y})
				_damage(f["id"], target, 20.0, "rayo")
	# balas
	for k in range(bullets.size() - 1, -1, -1):
		var b = bullets[k]
		b["pos"] += b["vel"] * DT
		b["life"] -= DT
		var hit := false
		for f in fighters:
			if f["alive"] and f["id"] != b["owner"] and b["pos"].distance_to(f["pos"]) < f["r"] + 6.0:
				_damage(b["owner"], f, b["dmg"], b["kind"])
				hit = true
				break
		if hit or b["life"] <= 0.0 or b["pos"].distance_to(C) > R:
			bullets.remove_at(k)
	_track_leader()
	var alive := alive_ids()
	if alive.size() <= 1 or t >= MAX_T:
		finished = true
		winner = alive[0] if alive.size() == 1 else leader
		_ev({"type": "end", "a": winner})

func _bullet(f: Dictionary, dir: Vector2, speed: float, dmg: float, kind: String) -> void:
	bullets.append({"pos": f["pos"] + dir * (f["r"] + 8.0), "vel": dir * speed, "owner": f["id"], "dmg": dmg, "kind": kind, "life": 1.6})

func _nearest_enemy(f: Dictionary):
	var best = null
	var bd := INF
	for g in fighters:
		if g["alive"] and g["id"] != f["id"]:
			var d: float = f["pos"].distance_to(g["pos"])
			if d < bd:
				bd = d
				best = g
	return best

func _damage(src: int, f: Dictionary, dmg: float, kind: String) -> void:
	if f["shield"] > 0.0:
		_ev({"type": "block", "a": f["id"], "b": src, "kind": kind})
		return
	if src >= 0 and fighters[src]["mult"] > 0.0:
		dmg *= 2.0
	f["hp"] -= dmg
	f["hurt"] = 0.25
	_ev({"type": "hit", "a": f["id"], "b": src, "kind": kind, "dmg": dmg, "x": f["pos"].x, "y": f["pos"].y})
	if f["hp"] <= 0.0:
		f["hp"] = 0.0
		f["alive"] = false
		if src >= 0:
			fighters[src]["kills"] += 1
		_ev({"type": "ko", "a": f["id"], "b": src, "kind": kind, "x": f["pos"].x, "y": f["pos"].y})

func _track_leader() -> void:
	var best := -1
	var bhp := -1.0
	for f in fighters:
		if f["alive"] and f["hp"] > bhp:
			bhp = f["hp"]
			best = f["id"]
	if best != leader and best >= 0:
		if leader >= 0:
			lead_changes += 1
		leader = best
	if leader >= 0:
		pass

func run_to_end() -> void:
	while not finished:
		step()
		for f in fighters:
			pass
	min_winner_hp = fighters[winner]["hp"] if winner >= 0 else 0.0

## Puntaje de "drama" para elegir semillas: cambios de líder, final ajustado, duración buena.
func drama() -> float:
	var close := (100.0 - min_winner_hp) / 10.0
	var dur_bonus := 5.0 if (t > 16.0 and t < 22.0) else 0.0
	return lead_changes * 1.5 + close + dur_bonus

func log_hash() -> String:
	return "\n".join(evlog).sha256_text()
