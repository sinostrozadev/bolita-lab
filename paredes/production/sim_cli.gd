extends SceneTree
## Simula UNA semilla sin gráficos e imprime el resumen.
## Uso: godot --headless --path . -s production/sim_cli.gd -- --seed=7 [--trace]
const Sim := preload("res://core/sim.gd")

func _init() -> void:
	var args := {}
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else "1"
	var s = Sim.new()
	s.setup(Sim.load_cfg("res://config/balance.json", String(args.get("ov", "")), String(args.get("perfil", ""))), int(args.get("seed", "1")))
	var t0 := Time.get_ticks_usec()
	var kinds := {}
	while not s.finished:
		s.step()
		for e in s.events:
			if e["t"] == "golpe":
				kinds[e["kind"]] = int(kinds.get(e["kind"], 0)) + 1
			if args.has("trace") and e["t"] in ["trampa", "orbe", "tramo", "nivel"]:
				printerr("   %5.1f %s" % [s.seconds(), JSON.stringify(e)])
		if args.has("trace") and s.tick % 60 == 0:
			printerr("   golpes %s lodo=%s" % [JSON.stringify(kinds), s.in_zone(s.balls[0]["y"])])
			kinds = {}
		if args.has("trace") and s.tick % 60 == 0:
			printerr("t=%5.1f y=%7.1f E=%5.1f dmg=%3d rotas=%4d tramo=%d muro=%d bolas=%d" % [s.seconds(), s.balls[0]["y"], s.energy, s.dmg(), s.broken, s.current_tramo, s.final_hp(), s.balls.size()])
	var sm: Dictionary = s.summary()
	sm["hash"] = s.state_hash()
	printerr("RESULT ", JSON.stringify(sm))
	printerr("WALL %.2fs" % ((Time.get_ticks_usec() - t0) / 1e6))
	quit()
