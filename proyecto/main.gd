extends Node2D
## Vista: avanza la simulación 1 paso por fotograma (Movie Maker a 60 fps fijos) y dibuja.
## Args: -- --seed=11 --log=res://../salida/eventos.txt

const Sim = preload("res://sim.gd")

const POWER_NAMES := {
	"plasma": ["TORMENTA DE PLASMA", Color(1.0, 0.35, 1.0)],
	"rayo": ["LANZA VOLTAICA", Color(0.45, 0.9, 1.0)],
	"escudo": ["ÉGIDA DE CRISTAL", Color(0.6, 1.0, 0.85)],
	"x2": ["FURIA DOBLE", Color(1.0, 0.6, 0.15)],
}
const LEVEL_TEXT := ["", "", "LAS SIERRAS DESPIERTAN", "EL SUELO ARDE", "NADIE ESTÁ A SALVO", "CAOS TOTAL"]

var sim
var seed_value := 11
var log_path := ""
var vrng := RandomNumberGenerator.new()   # azar SOLO visual (no toca la simulación)
var trauma := 0.0
var flash := 0.0
var beams: Array = []
var trails: Array = []                    # estelas de balas
var end_timer := -1.0
var font_title: FontFile
var font_body: FontFile
var dot_tex: Texture2D
var bars := []
var narrated := {}

@onready var cam: Camera2D = $Camera
@onready var fx: Node2D = $FX
@onready var power: Label = $PowerLayer/Power
@onready var log_label: RichTextLabel = $UILayer/Panel/VBox/Log
@onready var level_label: Label = $UILayer/Panel/VBox/Level

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--seed="): seed_value = int(a.split("=")[1])
		if a.begins_with("--log="): log_path = a.split("=")[1]
	sim = Sim.new(seed_value)
	vrng.seed = seed_value * 7919
	font_title = FontFile.new()
	font_title.load_dynamic_font("res://fonts/RussoOne.ttf")
	font_body = FontFile.new()
	font_body.load_dynamic_font("res://fonts/Rajdhani-SemiBold.ttf")
	dot_tex = _make_dot()
	power.add_theme_font_override("font", font_title)
	power.add_theme_font_size_override("font_size", 96)
	power.add_theme_constant_override("outline_size", 18)
	power.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.85))
	var title: Label = $UILayer/Panel/VBox/Title
	title.add_theme_font_override("font", font_title)
	title.add_theme_font_size_override("font_size", 40)
	title.add_theme_color_override("font_color", Color(0.75, 0.68, 1.0))
	level_label.add_theme_font_override("font", font_title)
	level_label.add_theme_font_size_override("font_size", 30)
	level_label.add_theme_color_override("font_color", Color(1.0, 0.55, 0.3))
	log_label.add_theme_font_override("normal_font", font_body)
	log_label.add_theme_font_override("bold_font", font_title)
	log_label.add_theme_font_size_override("normal_font_size", 32)
	log_label.add_theme_font_size_override("bold_font_size", 30)
	for i in 4:
		var bar := HpBar.new()
		bar.idx = i
		bar.name_txt = Sim.NAMES[i]
		bar.col = Sim.COLORS[i]
		bar.font = font_title
		bar.custom_minimum_size = Vector2(0, 46)
		$UILayer/Panel/VBox/Bars.add_child(bar)
		bars.append(bar)
	_narrate("[color=#bbb]Cuatro guerreros. Una arena. Solo uno saldrá en pie.[/color]")

func _process(_delta: float) -> void:
	# Movie Maker entrega delta = 1/60 exacto: un paso de simulación por fotograma.
	sim.step()
	for e in sim.events:
		_on_event(e)
	if sim.finished and end_timer < 0.0:
		end_timer = 1.5
		if log_path != "":
			var fa := FileAccess.open(log_path, FileAccess.WRITE)
			fa.store_string("\n".join(sim.evlog) + "\nSHA256 " + sim.log_hash() + "\n")
			print("HASH_RENDER seed=%d sha256=%s" % [seed_value, sim.log_hash()])
	if end_timer >= 0.0:
		end_timer -= 1.0 / 60.0
	# sacudida de cámara (trauma^2)
	trauma = max(0.0, trauma - 1.6 / 60.0)
	var s := trauma * trauma
	cam.offset = Vector2(vrng.randf_range(-1, 1), vrng.randf_range(-1, 1)) * 28.0 * s
	cam.rotation = vrng.randf_range(-1, 1) * 0.02 * s
	flash = max(0.0, flash - 3.0 / 60.0)
	for b in beams:
		b["life"] -= 1.0 / 60.0
	beams = beams.filter(func(b): return b["life"] > 0.0)
	for i in 4:
		bars[i].hp = sim.fighters[i]["hp"]
		bars[i].alive = sim.fighters[i]["alive"]
		bars[i].shield = sim.fighters[i]["shield"] > 0.0
		bars[i].mult = sim.fighters[i]["mult"] > 0.0
		bars[i].queue_redraw()
	queue_redraw()

# ---------------------------------------------------------------- eventos
func _on_event(e: Dictionary) -> void:
	match e["type"]:
		"hit":
			trauma = min(1.0, trauma + (0.35 if e["kind"] == "rayo" else 0.12))
			_burst(Vector2(e["x"], e["y"]), Sim.COLORS[e["a"]], 14 if e["kind"] != "rayo" else 30, false)
		"ko":
			trauma = 1.0
			flash = 1.0
			_burst(Vector2(e["x"], e["y"]), Sim.COLORS[e["a"]] * 1.5, 120, true)
			var killer: String = "LA SIERRA" if e["b"] < 0 else _n(e["b"])
			_narrate("[b][color=#ff5050]¡K.O.![/color][/b] %s cae ante %s. %s" % [_n(e["a"]), killer, ["Silencio en la arena.", "¡Increíble!", "Nadie lo vio venir."][vrng.randi() % 3]])
			_show_power("¡K.O.!", Color(1, 0.25, 0.25))
		"pickup":
			var pn = POWER_NAMES[e["kind"]]
			_show_power(pn[0], pn[1])
			_burst(sim.fighters[e["a"]]["pos"], pn[1] * 1.4, 50, true)
			trauma = min(1.0, trauma + 0.2)
			_narrate("%s obtiene [b][color=#%s]%s[/color][/b]. %s" % [_n(e["a"]), pn[1].to_html(false), pn[0], _hype(e["kind"])])
		"beam":
			var a = sim.fighters[e["a"]]
			beams.append({"from": a["pos"], "to": Vector2(e["x"], e["y"]), "life": 0.22, "col": POWER_NAMES["rayo"][1]})
			_beam_sparks(a["pos"], Vector2(e["x"], e["y"]))
		"fire":
			_burst(sim.fighters[e["a"]]["pos"], POWER_NAMES["plasma"][1] * 1.8, 18, false)
		"block":
			_burst(sim.fighters[e["a"]]["pos"], Color(0.6, 1.0, 0.9) * 2.0, 12, false)
			if not narrated.has("block%d" % e["a"]):
				narrated["block%d" % e["a"]] = true
				_narrate("El escudo de %s [i]resiste[/i]. ¡Ni un rasguño!" % _n(e["a"]))
		"level":
			level_label.text = "NIVEL %d" % e["kind"]
			var lt: String = LEVEL_TEXT[min(e["kind"], LEVEL_TEXT.size() - 1)]
			_show_power("NIVEL %d" % e["kind"], Color(1.0, 0.55, 0.25))
			_narrate("[b][color=#ff8c40]NIVEL %d[/color][/b] — %s" % [e["kind"], lt if lt != "" else "Todo se acelera."])
		"end":
			_show_power("¡%s GANA!" % Sim.NAMES[e["a"]], Sim.COLORS[e["a"]] * 1.4)
			_narrate("[b]¡%s es el último en pie con %d de vida![/b]" % [_n(e["a"]), int(sim.fighters[e["a"]]["hp"])])

func _n(i: int) -> String:
	return "[b][color=#%s]%s[/color][/b]" % [Sim.COLORS[i].to_html(false), Sim.NAMES[i]]

func _hype(kind: String) -> String:
	var opts := {
		"plasma": ["Cinco proyectiles por disparo.", "La arena se ilumina de magenta."],
		"rayo": ["Un rayo que no falla.", "Electricidad pura."],
		"escudo": ["Cuatro segundos de invulnerabilidad.", "Que le disparen ahora…"],
		"x2": ["Cada golpe vale doble.", "Modo bestia activado."],
	}
	var o: Array = opts[kind]
	return o[vrng.randi() % o.size()]

func _narrate(bb: String) -> void:
	log_label.append_text(bb + "\n\n")
	var lines := log_label.get_paragraph_count()
	if lines > 22:
		log_label.remove_paragraph(0)
		log_label.remove_paragraph(0)

func _show_power(txt: String, col: Color) -> void:
	power.text = txt
	power.add_theme_color_override("font_color", col * 1.6)
	power.modulate = Color(1, 1, 1, 1)
	power.scale = Vector2(2.6, 2.6)
	power.rotation = vrng.randf_range(-0.12, 0.12)
	var tw := create_tween()
	tw.tween_property(power, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.parallel().tween_property(power, "rotation", 0.0, 0.35)
	tw.tween_interval(0.7)
	tw.tween_property(power, "modulate:a", 0.0, 0.3)

# ---------------------------------------------------------------- partículas
func _make_dot() -> Texture2D:
	var g := Gradient.new()
	g.offsets = PackedFloat32Array([0.0, 1.0])
	g.colors = PackedColorArray([Color(1, 1, 1, 1), Color(1, 1, 1, 0)])
	var gt := GradientTexture2D.new()
	gt.gradient = g
	gt.fill = GradientTexture2D.FILL_RADIAL
	gt.fill_from = Vector2(0.5, 0.5)
	gt.fill_to = Vector2(1.0, 0.5)
	gt.width = 64
	gt.height = 64
	return gt

## gpu=true usa GPUParticles2D (explosiones grandes); false usa CPUParticles2D (impactos chicos).
func _burst(pos: Vector2, col: Color, amount: int, gpu: bool) -> void:
	var p: Node2D
	if gpu:
		var g := GPUParticles2D.new()
		var m := ParticleProcessMaterial.new()
		m.direction = Vector3(1, 0, 0)
		m.spread = 180.0
		m.initial_velocity_min = 120.0
		m.initial_velocity_max = 620.0
		m.gravity = Vector3.ZERO
		m.damping_min = 200.0
		m.damping_max = 400.0
		m.scale_min = 0.12
		m.scale_max = 0.45
		var ramp := Gradient.new()
		ramp.offsets = PackedFloat32Array([0.0, 1.0])
		ramp.colors = PackedColorArray([col, Color(col.r, col.g, col.b, 0)])
		var rt := GradientTexture1D.new()
		rt.gradient = ramp
		m.color_ramp = rt
		g.process_material = m
		g.amount = amount
		g.lifetime = 0.9
		g.one_shot = true
		g.explosiveness = 1.0
		g.fixed_fps = 60
		g.texture = dot_tex
		g.emitting = true
		p = g
	else:
		var c := CPUParticles2D.new()
		c.amount = amount
		c.lifetime = 0.45
		c.one_shot = true
		c.explosiveness = 1.0
		c.spread = 180.0
		c.initial_velocity_min = 80.0
		c.initial_velocity_max = 380.0
		c.gravity = Vector2.ZERO
		c.damping_min = 300.0
		c.damping_max = 500.0
		c.scale_amount_min = 0.15
		c.scale_amount_max = 0.45
		c.texture = dot_tex
		c.color = col * 2.0
		var ramp := Gradient.new()
		ramp.offsets = PackedFloat32Array([0.0, 1.0])
		ramp.colors = PackedColorArray([Color(1, 1, 1, 1), Color(1, 1, 1, 0)])
		c.color_ramp = ramp
		c.fixed_fps = 60
		c.emitting = true
		p = c
	p.position = pos
	fx.add_child(p)
	get_tree().create_timer(1.2).timeout.connect(p.queue_free)

func _beam_sparks(a: Vector2, b: Vector2) -> void:
	for k in 6:
		_burst(a.lerp(b, (k + 0.5) / 6.0), POWER_NAMES["rayo"][1] * 1.4, 8, true)

# ---------------------------------------------------------------- dibujo
func _draw() -> void:
	var C: Vector2 = Sim.C
	var R: float = Sim.R
	# fondo: halo + rejilla
	for k in 8:
		draw_circle(C, R + 160 - k * 18, Color(0.25, 0.12, 0.45, 0.035))
	draw_circle(C, R, Color(0.05, 0.045, 0.09))
	for x in range(-int(R), int(R) + 1, 47):
		var h := sqrt(max(0.0, R * R - x * x))
		draw_line(C + Vector2(x, -h), C + Vector2(x, h), Color(0.4, 0.3, 0.8, 0.10), 1.0)
		draw_line(C + Vector2(-h, x), C + Vector2(h, x), Color(0.4, 0.3, 0.8, 0.10), 1.0)
	var pulse := 0.6 + 0.4 * sin(sim.t * 4.0)
	draw_arc(C, R, 0, TAU, 160, Color(0.6, 0.4, 1.0) * (1.5 + pulse + flash * 2.0), 6.0, true)
	draw_arc(C, R + 12, 0, TAU, 160, Color(0.6, 0.4, 1.0, 0.35), 2.0, true)
	# recogibles
	for p in sim.pickups:
		var pc: Color = POWER_NAMES[p["kind"]][1]
		var bob := sin(sim.t * 6.0 + p["pos"].x) * 4.0
		var pp: Vector2 = p["pos"] + Vector2(0, bob)
		draw_circle(pp, 26, Color(pc.r, pc.g, pc.b, 0.18))
		_draw_poly_star(pp, 18, 8, 6 if p["kind"] != "escudo" else 3, sim.t * 2.0, pc * 1.8)
		draw_string(font_title, pp + Vector2(-10, 9), {"plasma": "P", "rayo": "R", "escudo": "E", "x2": "×2"}[p["kind"]], HORIZONTAL_ALIGNMENT_CENTER, 20, 22, Color(0.05, 0.05, 0.1))
	# sierras
	for s in sim.saws:
		if not s.has("pos"):
			continue
		var sp: Vector2 = s["pos"]
		var teeth := PackedVector2Array()
		for k in 24:
			var a: float = sim.t * 14.0 + k * TAU / 24.0
			teeth.append(sp + Vector2.from_angle(a) * (s["r"] if k % 2 == 0 else s["r"] * 0.72))
		draw_colored_polygon(teeth, Color(0.85, 0.85, 0.9))
		draw_polyline(teeth + PackedVector2Array([teeth[0]]), Color(1.6, 0.4, 0.3), 2.0, true)
		draw_circle(sp, 7, Color(0.2, 0.2, 0.25))
	# estelas y balas
	for b in sim.bullets:
		var bc: Color = Sim.COLORS[b["owner"]] if b["kind"] == "bala" else POWER_NAMES["plasma"][1]
		var tail: Vector2 = b["pos"] - b["vel"].normalized() * (26.0 if b["kind"] == "bala" else 18.0)
		draw_line(tail, b["pos"], bc * 1.4, 4.0, true)
		draw_circle(b["pos"], 5.0 if b["kind"] == "bala" else 7.0, bc * 3.0)
	# rayos
	for bm in beams:
		var k: float = bm["life"] / 0.22
		var pts := PackedVector2Array()
		var segs := 12
		for i in segs + 1:
			var q: Vector2 = bm["from"].lerp(bm["to"], float(i) / segs)
			if i > 0 and i < segs:
				q += (bm["to"] - bm["from"]).orthogonal().normalized() * vrng.randf_range(-18, 18)
			pts.append(q)
		draw_polyline(pts, bm["col"] * (1.0 + 2.5 * k), 10.0 * k + 2.0, true)
		draw_polyline(pts, Color(1, 1, 1) * 3.0 * k, 3.0, true)
	# combatientes
	for f in sim.fighters:
		if not f["alive"]:
			draw_circle(f["pos"], f["r"] * 0.7, Color(0.15, 0.15, 0.18))
			draw_arc(f["pos"], f["r"] * 0.7, 0, TAU, 32, Sim.COLORS[f["id"]] * Color(1, 1, 1, 0.35), 2.0, true)
			continue
		var col: Color = Sim.COLORS[f["id"]]
		var pos: Vector2 = f["pos"]
		var r: float = f["r"]
		draw_circle(pos, r * 1.6, Color(col.r, col.g, col.b, 0.10))
		draw_circle(pos, r, col.darkened(0.55))
		draw_circle(pos - Vector2(r, r) * 0.25, r * 0.55, col.lightened(0.15))
		var rim := col * (1.8 if f["hurt"] <= 0.0 else 4.0)
		if f["mult"] > 0.0:
			rim = Color(1.0, 0.55, 0.15) * (2.5 + sin(sim.t * 20.0))
		draw_arc(pos, r, 0, TAU, 48, rim, 4.0, true)
		# arco de vida
		draw_arc(pos, r + 9, -PI / 2, -PI / 2 + TAU * f["hp"] / 100.0, 48, col * 2.2, 4.0, true)
		# cañón según arma
		var tgt = sim._nearest_enemy(f)
		if tgt != null:
			var dir: Vector2 = (tgt["pos"] - pos).normalized()
			var wcol: Color = Color(0.9, 0.9, 1.0) if f["weapon"] == "pistola" else POWER_NAMES[f["weapon"]][1] * 2.0
			draw_line(pos + dir * r * 0.5, pos + dir * (r + 16), wcol, 9.0 if f["weapon"] != "pistola" else 6.0, true)
		if f["shield"] > 0.0:
			_draw_poly_star(pos, r + 20, r + 20, 6, sim.t * 1.5, Color(0.6, 1.0, 0.85) * 1.6, false)
		draw_string(font_title, pos + Vector2(-60, -r - 22), Sim.NAMES[f["id"]], HORIZONTAL_ALIGNMENT_CENTER, 120, 20, Color(1, 1, 1, 0.9))

func _draw_poly_star(c: Vector2, r1: float, r2: float, n: int, rot: float, col: Color, filled := true) -> void:
	var pts := PackedVector2Array()
	var m := n * 2 if r1 != r2 else n
	for k in m:
		var rr := r1 if (k % 2 == 0 or r1 == r2) else r2
		pts.append(c + Vector2.from_angle(rot + k * TAU / m) * rr)
	if filled:
		draw_colored_polygon(pts, col)
	else:
		pts.append(pts[0])
		draw_polyline(pts, col, 3.0, true)

class HpBar extends Control:
	var idx := 0
	var name_txt := ""
	var col := Color.WHITE
	var font: Font
	var hp := 100.0
	var shown := 100.0
	var alive := true
	var shield := false
	var mult := false
	func _draw() -> void:
		shown = lerpf(shown, hp, 0.12)
		var w := size.x
		draw_string(font, Vector2(0, 30), name_txt, HORIZONTAL_ALIGNMENT_LEFT, 170, 26, col if alive else Color(0.4, 0.4, 0.45))
		var x0 := 180.0
		var bw := w - x0 - 70.0
		draw_rect(Rect2(x0, 10, bw, 26), Color(0.12, 0.12, 0.18))
		draw_rect(Rect2(x0, 10, bw * shown / 100.0, 26), Color(1, 1, 1, 0.5))
		draw_rect(Rect2(x0, 10, bw * hp / 100.0, 26), col if alive else Color(0.3, 0.3, 0.3))
		var tag := "K.O." if not alive else ("ESC" if shield else ("×2" if mult else str(int(ceil(hp)))))
		draw_string(font, Vector2(w - 62, 32), tag, HORIZONTAL_ALIGNMENT_RIGHT, 60, 24, Color(1, 1, 1, 0.9))
