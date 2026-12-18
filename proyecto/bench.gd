extends SceneTree
const Sim = preload("res://sim.gd")
## Uso: godot --headless --path proyecto -s bench.gd -- --desde=1 --n=300
## Simula partidas completas sin dibujar; mide velocidad y elige la semilla con más drama.
func _init() -> void:
	var desde := 1
	var n := 200
	var check := -1
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--desde="): desde = int(a.split("=")[1])
		if a.begins_with("--n="): n = int(a.split("=")[1])
		if a.begins_with("--hash="): check = int(a.split("=")[1])
	if check >= 0:
		var s := Sim.new(check)
		s.run_to_end()
		print("HASH seed=%d frames=%d eventos=%d sha256=%s" % [check, s.frame, s.evlog.size(), s.log_hash()])
		quit()
		return
	var t0 := Time.get_ticks_usec()
	var best := -1
	var best_score := -1.0
	var total_frames := 0
	var rows := []
	for seed_value in range(desde, desde + n):
		var s := Sim.new(seed_value)
		s.run_to_end()
		total_frames += s.frame
		var sc := s.drama()
		rows.append([seed_value, sc, s.t, s.lead_changes, s.min_winner_hp])
		if sc > best_score:
			best_score = sc
			best = seed_value
	var secs := (Time.get_ticks_usec() - t0) / 1e6
	rows.sort_custom(func(a, b): return a[1] > b[1])
	for r in rows.slice(0, 5):
		print("TOP seed=%d drama=%.1f dur=%.1fs lideres=%d hp_ganador=%.0f" % r)
	print("BENCH partidas=%d en %.2fs => %.0f partidas/min; seg_simulados_promedio=%.1f; x_tiempo_real=%.0f" % [n, secs, n / secs * 60.0, total_frames / 60.0 / n, total_frames / 60.0 / secs])
	print("MEJOR seed=%d drama=%.1f" % [best, best_score])
	quit()
