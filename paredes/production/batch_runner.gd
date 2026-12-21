extends SceneTree
## Lote headless: --from=1 --n=100 --out=/abs/res.jsonl
const Sim := preload("res://core/sim.gd")

func _init() -> void:
	var args := {}
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else "1"
	var cfg := Sim.load_cfg("res://config/balance.json", String(args.get("ov", "")), String(args.get("perfil", "")))
	var f := FileAccess.open(String(args["out"]), FileAccess.WRITE)
	var a0 := int(args.get("from", "1"))
	for sd in range(a0, a0 + int(args.get("n", "10"))):
		var s = Sim.new()
		s.setup(cfg, sd)
		while not s.finished:
			s.step()
		var sm: Dictionary = s.summary()
		sm["hash"] = s.state_hash()
		f.store_line(JSON.stringify(sm))
	f.close()
	quit()
