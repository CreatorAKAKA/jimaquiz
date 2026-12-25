extends "res://fireball.gd"


func _draw():
	draw_circle(
		Vector2.ZERO,
		radius + 4.0,
		Color(0.2, 1.0, 0.65, 0.25)
	)

	draw_circle(
		Vector2.ZERO,
		radius,
		Color("#50FFB0")
	)

	draw_circle(
		Vector2.ZERO,
		radius * 0.5,
		Color.WHITE
	)
