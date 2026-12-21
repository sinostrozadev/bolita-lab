extends SceneTree
## Tests sin interfaz. Uso: godot --headless --path . -s tests/test_runner.gd   (código 0 = todo pasa)
const Sim := preload("res://core/sim.gd")

var fails: Array = []
var checks := 0
var cfg: Dictionary

func check(c: bool, msg: String) -> void:
	checks += 1
	if not c:
		fails.append(msg)

func run(seed_value: int, c := {}) -> Object:
	var s = Sim.new()
	s.setup(c if not c.is_empty() else cfg, seed_value)
	while not s.finished:
		s.step()
	return s

func _init() -> void:
	cfg = Sim.load_cfg()
	var names := []
	for m in get_method_list():
		if String(m["name"]).begins_with("test_"):
			names.append(m["name"])
	names.sort()
	var bad := 0
	for n in names:
		var before := fails.size()
		var t0 := Time.get_ticks_msec()
		call(n)
		if fails.size() == before:
			printerr("PASS  %s (%d ms)" % [n, Time.get_ticks_msec() - t0])
		else:
			bad += 1
			printerr("FAIL  %s" % n)
			for f in fails.slice(before):
				printerr("      - " + f)
	printerr("TESTS total=%d fail=%d checks=%d" % [names.size(), bad, checks])
	quit(0 if bad == 0 else 1)

## misma semilla = mismo hash y mismo resumen
func test_determinismo() -> void:
	for sd in [1, 7, 42, 85]:
		var a = run(sd)
		var b = run(sd)
		var ha: String = a.state_hash()
		var hb: String = b.state_hash()
		check(ha == hb, "semilla %d: hash distinto %s vs %s" % [sd, ha, hb])
		check(JSON.stringify(a.summary()) == JSON.stringify(b.summary()), "semilla %d: resumen distinto" % sd)

## semillas distintas dan partidas distintas
func test_semillas_distintas() -> void:
	var hs := {}
	for sd in range(1, 11):
		hs[run(sd).state_hash()] = true
	check(hs.size() == 10, "10 semillas dieron %d hashes distintos" % hs.size())

## la partida siempre termina, con victoria o derrota y antes del tope de tiempo
func test_siempre_termina() -> void:
	var cap := int(cfg["mundo"]["max_segundos"]) * 60
	for sd in range(200, 260):
		var s = run(sd)
		check(s.finished and s.tick <= cap, "semilla %d no terminó" % sd)
		check(s.result in ["victoria", "derrota"], "semilla %d terminó por %s" % [sd, s.result])

## los perfiles pozo (Short) y largo también terminan
func test_perfiles_terminan() -> void:
	var cp := Sim.load_cfg("res://config/balance.json", "", "pozo")
	for sd in range(300, 320):
		var s = run(sd, cp)
		check(s.result in ["victoria", "derrota"], "pozo %d terminó por %s" % [sd, s.result])
	var cl := Sim.load_cfg("res://config/balance.json", "", "largo")
	var s2 = run(1, cl)
	check(s2.result in ["victoria", "derrota"], "largo 1 terminó por %s" % s2.result)
	check(s2.total_bricks > 1800, "largo debe tener miles (v0.5: ladrillos grandes, ~2.000) de paredes (tiene %d)" % s2.total_bricks)

## el núcleo (última capa) del muro final recibe menos daño y al caer una capa el muro contraataca
func test_ultima_capa() -> void:
	var s = Sim.new()
	s.setup(cfg, 2)
	var g: Dictionary = s.muros[-1]
	var d: int = s.dmg()
	var first: int = g["slabs"][0]
	var core: int = g["slabs"][-1]
	var hp0: int = s.bricks[first]["hp"]
	s._hit(first, Vector2(10, s.bricks[first]["y"]))
	check(hp0 - int(s.bricks[first]["hp"]) == d, "golpe a la primera capa debía restar %d" % d)
	check(int(g["hp"]) == int(g["hp_max"]) - d, "la vida total del muro no bajó igual que la capa")
	var c0: int = s.bricks[core]["hp"]
	s._hit(core, Vector2(10, s.bricks[core]["y"]))
	check(c0 - int(s.bricks[core]["hp"]) < d or d == 1, "el núcleo no redujo el daño")
	check(g["capa"], "no se marcó el núcleo")
	var n_before: int = s.bricks.size()
	s.balls[0]["y"] = float(s.bricks[first]["y"]) - 300.0
	s._destroy(first)
	check(s.bricks.size() > n_before, "al caer una capa debían aparecer escombros")
	check(int(g["rotas"]) == 1, "la capa rota no se contó")

## el largo tiene etapas con su propio muro
func test_largo_etapas() -> void:
	var cl := Sim.load_cfg("res://config/balance.json", "", "largo")
	var s = Sim.new()
	s.setup(cl, 1)
	check(s.etapas_n == int(cl["etapas"]["n"]), "etapas mal leídas")
	check(s.muros.size() == s.etapas_n, "debe haber un muro por etapa (hay %d)" % s.muros.size())
	check(s.total_bricks > 1800, "el largo debe tener miles (v0.5: ladrillos grandes, ~2.000) de paredes (tiene %d)" % s.total_bricks)

## aun con energía infinita (sin derrota posible) termina: hay un número finito de paredes y el muro final cae
func test_termina_sin_derrota() -> void:
	var c := cfg.duplicate(true)
	c["energia"]["gasto_base"] = 0.0
	c["energia"]["gasto_por_tramo"] = 0.0
	c["energia"]["gasto_muro_final"] = 0.0
	c["energia"]["trampa"] = 0.0
	for sd in [3, 9]:
		var s = run(sd, c)
		check(s.result == "victoria", "semilla %d sin gasto: %s en %.1f s" % [sd, s.result, s.seconds()])

## la bola nunca sale del pozo ni atraviesa el muro final
func test_bola_dentro() -> void:
	var s = Sim.new()
	s.setup(cfg, 5)
	var fr: Dictionary = s.bricks[s.final_idx]
	while not s.finished:
		s.step()
		for b in s.balls:
			if b["x"] < 0.0 or b["x"] > s.W or b["y"] > fr["y"] + fr["h"]:
				check(false, "bola fuera en tick %d: %.1f, %.1f" % [s.tick, b["x"], b["y"]])
				return
	check(true, "")

## la trampa roba la mejora permanente más reciente (salvo ×2) y resta energía
func test_trampa_roba() -> void:
	var s = Sim.new()
	s.setup(cfg, 1)
	s.perm_stack = ["dano", "dano2", "tam"]
	var e0: float = s.energy
	s._trap(Vector2.ZERO)
	check(s.perm_stack == ["dano", "dano2"], "debía perder tam: %s" % [s.perm_stack])
	s._trap(Vector2.ZERO)
	check(s.perm_stack == ["dano2"], "debía perder dano y conservar ×2: %s" % [s.perm_stack])
	check(is_equal_approx(s.energy, e0 - 2.0 * float(cfg["energia"]["trampa"])), "energía mal descontada")
