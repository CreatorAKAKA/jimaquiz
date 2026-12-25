extends Node2D

func _process(_delta):
	queue_redraw()


func _draw():
	var boss = get_parent().get_parent().get_node_or_null("Guardian")

	if not is_instance_valid(boss):
		return

	if boss.hp <= 0 or not boss.encounter_active:
		return

	var screen: Vector2 = get_viewport_rect().size
	var target: Vector2 = boss.get_global_transform_with_canvas().origin

	if Rect2(Vector2.ZERO, screen).has_point(target):
		return

	var center: Vector2 = screen / 2.0
	var direction: Vector2 = (target - center).normalized()

	var bounds: Vector2 = center - Vector2(45, 65)

	var tx: float = bounds.x / maxf(absf(direction.x), 0.001)
	var ty: float = bounds.y / maxf(absf(direction.y), 0.001)

	var pos: Vector2 = center + direction * minf(tx, ty)

	var side: Vector2 = direction.orthogonal()

	var points = PackedVector2Array([
		pos + direction * 16.0,
		pos - direction * 10.0 + side * 10.0,
		pos - direction * 5.0,
		pos - direction * 10.0 - side * 10.0
	])

	var pulse: float = 0.8 + 0.2 * sin(
		Time.get_ticks_msec() / 250.0
	)

	draw_colored_polygon(
		points,
		Color(1.0, 0.3, 0.4, pulse)
	)

	draw_string(
		ThemeDB.fallback_font,
		pos + Vector2(-19, 29),
		"BOSS",
		HORIZONTAL_ALIGNMENT_LEFT,
		-1,
		12,
		Color.SALMON
	)
