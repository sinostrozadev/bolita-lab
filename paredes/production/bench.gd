extends SceneTree
## Mide la velocidad de la simulación: genera el nivel y avanza N segundos simulados.
## Uso: godot --headless --path . -s production/bench.gd -- --perfil=largo --ov='{json}' --segundos=120 --seed=1
const Sim := preload("res://core/sim.gd")

func _init() -> void:
	var args := {}
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else "1"
	var s = Sim.new()
	var t0 := Time.get_ticks_usec()
	s.setup(Sim.load_cfg("res://config/balance.json", String(args.get("ov", "")), String(args.get("perfil", ""))), int(args.get("seed", "1")))
	var t1 := Time.get_ticks_usec()
	var n := int(float(args.get("segundos", "120")) * 60.0)
	while not s.finished and s.tick < n:
		s.step()
	var t2 := Time.get_ticks_usec()
	var sim_s: float = s.seconds()
	var wall := (t2 - t1) / 1e6
	printerr("BENCH paredes=%d gen=%.2fs simulado=%.1fs calculo=%.2fs x_tiempo_real=%.1f rotas=%d fin=%s" % [s.total_bricks, (t1 - t0) / 1e6, sim_s, wall, sim_s / wall, s.broken, s.result])
	quit()
