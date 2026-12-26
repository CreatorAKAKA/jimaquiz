extends "res://fireball.gd"


func _draw():
	var tint: Color = Color("#50FFB0")

	if stat_key == "emergency":
		tint = Color("#F16B7C")
	elif stat_key == "recall_pulse":
		tint = Color("#39DFFF")

	draw_circle(
		Vector2.ZERO,
		radius + 4.0,
		Color(tint.r, tint.g, tint.b, 0.35)
	)

	draw_circle(
		Vector2.ZERO,
		radius,
		tint
	)

	draw_circle(
		Vector2.ZERO,
		radius * 0.5,
		Color.WHITE
	)
