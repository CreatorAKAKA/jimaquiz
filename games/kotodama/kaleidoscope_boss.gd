extends "res://boss.gd"


func behavior_direction(delta: float) -> Vector2:
	boss_clock += delta

	var ratio: float = hp / max_hp
	boss_phase = 3 if ratio <= 0.3 else (2 if ratio <= 0.7 else 1)

	attack_timer -= delta

	var toward: Vector2 = global_position.direction_to(
		player.global_position
	)

	var distance: float = global_position.distance_to(
		player.global_position
	)

	if attack_timer <= 0.0:
		pattern_index += 1

		match boss_phase:
			1:
				if pattern_index % 2 == 0:
					radial_burst(24, 280.0)
				else:
					aimed_spread(11, 0.16, 340.0)

				attack_timer = 1.8

			2:
				if pattern_index % 2 == 0:
					launch_ring(toward)
					aimed_spread(7, 0.18, 300.0)
				else:
					launch_triangle(toward)
					radial_burst(16, 250.0)

				attack_timer = 1.7

			3:
				match pattern_index % 3:
					0:
						launch_ring(toward.rotated(-0.3))
						launch_triangle(toward.rotated(0.3))
					1:
						launch_triangle(toward)
						radial_burst(28, 290.0)
					2:
						launch_ring(toward)
						aimed_spread(13, 0.14, 360.0)

				attack_timer = 1.25

	queue_redraw()

	if distance > 320.0:
		return toward

	if distance < 220.0:
		return -toward

	return toward.rotated(PI / 2.0)


func spawn_boss_bullet(
	angle: float,
	bullet_speed: float,
	amount: float
):
	var bullet = EnemyBullet.new()

	bullet.direction = Vector2.from_angle(angle)
	bullet.speed = bullet_speed
	bullet.damage = amount
	bullet.lifetime = 9.0
	bullet.radius = 6.0
	bullet.wall_bounces = 1

	get_parent().add_child(bullet)

	bullet.global_position = global_position + (
		bullet.direction * (body_size / 2.0 + 8.0)
	)


func _draw():
	var color: Color = get_status_color()

	draw_circle(
		Vector2.ZERO,
		58.0,
		Color(color.r, color.g, color.b, 0.12)
	)

	for i in range(6):
		var angle: float = boss_clock * 0.8 + TAU * i / 6.0

		var points = PackedVector2Array([
			Vector2.ZERO,
			Vector2.from_angle(angle - 0.3) * 42.0,
			Vector2.from_angle(angle) * 54.0,
			Vector2.from_angle(angle + 0.3) * 42.0
		])

		var tint: Color = Color.from_hsv(
			fmod(float(i) / 6.0 + boss_clock * 0.08, 1.0),
			0.45,
			1.0
		)

		draw_colored_polygon(points, tint)

	draw_circle(Vector2.ZERO, 17.0, color)
	draw_circle(Vector2.ZERO, 8.0, Color.WHITE)

	draw_arc(
		Vector2.ZERO, 56.0,
		0.0, TAU, 64,
		Color(0.8, 0.7, 1.0, 0.65),
		2.0, true
	)


func launch_ring(heading: Vector2):
	var center: Vector2 = global_position + heading * 110.0
	var angle_offset: float = randf() * TAU
	var spin: float = 2.0 if randf() < 0.5 else -2.0

	for i in range(32):
		var angle: float = angle_offset + TAU * i / 40.0
		var offset: Vector2 = Vector2.from_angle(angle) * 110.0

		spawn_formation_bullet(
			center,
			offset,
			heading * 290.0,
			spin,
			Color("#70CFFF")
		)


func launch_triangle(heading: Vector2):
	var center: Vector2 = global_position + heading * 110.0
	var angle: float = heading.angle()
	var spin: float = 2.5 if randf() < 0.5 else -2.5

	for side in range(3):
		var a: Vector2 = Vector2.from_angle(
			angle + TAU * side / 3.0
		) * 110.0

		var b: Vector2 = Vector2.from_angle(
			angle + TAU * (side + 1) / 3.0
		) * 110.0

		for i in range(12):
			var offset: Vector2 = a.lerp(b, float(i) / 12.0)

			spawn_formation_bullet(
				center,
				offset,
				heading * 320.0,
				spin,
				Color("#F5A0D0")
			)


func spawn_formation_bullet(
	center: Vector2,
	offset: Vector2,
	travel: Vector2,
	spin: float,
	tint: Color
):
	var origin: Vector2 = center + offset

	if not get_parent().dungeon.is_walkable(origin):
		return

	var bullet = EnemyBullet.new()

	bullet.formation_active = true
	bullet.formation_center = center
	bullet.formation_velocity = travel
	bullet.formation_offset = offset
	bullet.formation_rotation = spin
	bullet.formation_tint = tint

	var tangent: Vector2 = Vector2(
		-offset.y, offset.x
	) * spin

	var initial_velocity: Vector2 = travel + tangent

	bullet.direction = initial_velocity.normalized()
	bullet.speed = initial_velocity.length()
	bullet.damage = 10.0
	bullet.radius = 6.0
	bullet.lifetime = 7.0

	get_parent().add_child(bullet)
	bullet.global_position = origin
