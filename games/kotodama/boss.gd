extends "res://enemy.gd"

var boss_phase: int = 1
var pattern_index: int = 0
var spiral_remaining: float = 0.0
var spiral_timer: float = 0.0
var spiral_angle: float = 0.0
var boss_clock: float = 0.0
var charging_attack: bool = false


func behavior_direction(delta: float) -> Vector2:
	boss_clock += delta

	var ratio: float = hp / max_hp
	var new_phase: int = 1

	if ratio <= 0.3:
		new_phase = 3
	elif ratio <= 0.7:
		new_phase = 2

	if new_phase != boss_phase:
		boss_phase = new_phase
		attack_timer = 0.5
		print("BOSS PHASE ", boss_phase)

	attack_timer = maxf(0.0, attack_timer - delta)

	var toward: Vector2 = global_position.direction_to(
		player.global_position
	)

	var distance: float = global_position.distance_to(
		player.global_position
	)

	queue_redraw()

	# Rotating bullet spiral
	if spiral_remaining > 0.0:
		spiral_remaining -= delta
		spiral_timer -= delta

		if spiral_timer <= 0.0:
			var arms: int = 4 if boss_phase == 3 else 3

			for i in range(arms):
				var angle: float = spiral_angle + TAU * i / arms
				spawn_boss_bullet(angle, 240.0, 8.0)

			spiral_angle += 0.23
			spiral_timer = 0.075 if boss_phase == 3 else 0.12

	# Active charge
	if charge_remaining > 0.0:
		charge_remaining = maxf(0.0, charge_remaining - delta)

		if test_move(global_transform, attack_direction * 12.0):
			charge_remaining = 0.0
			return Vector2.ZERO

		if charge_remaining <= 0.0:
			return Vector2.ZERO

		return attack_direction

	# Charge warning
	if windup > 0.0:
		windup = maxf(0.0, windup - delta)

		if windup <= 0.0:
			charge_remaining = 0.85
			charging_attack = false
			return attack_direction

		return Vector2.ZERO

	# Choose next attack
	if attack_timer <= 0.0:
		pattern_index += 1

		match boss_phase:
			1:
				if pattern_index % 2 == 0:
					radial_burst(24, 230.0)
				else:
					aimed_spread(7, 0.14, 350.0)

				attack_timer = 1.8

			2:
				match pattern_index % 3:
					0:
						start_spiral(2.0)
					1:
						radial_burst(32, 270.0)
					2:
						begin_charge(toward)

				attack_timer = 2.4

			3:
				match pattern_index % 3:
					0:
						start_spiral(2.8)
						radial_burst(24, 250.0)
					1:
						radial_burst(40, 300.0)
						aimed_spread(9, 0.12, 380.0)
					2:
						begin_charge(toward)
						radial_burst(24, 280.0)

				attack_timer = 1.6

	if windup > 0.0:
		return Vector2.ZERO

	# Keep moving between attacks
	if distance > 260.0:
		return toward

	if distance < 160.0:
		return -toward

	return toward.rotated(PI / 2.0)


func spawn_boss_bullet(angle: float, bullet_speed: float, amount: float):
	var bullet = EnemyBullet.new()

	bullet.direction = Vector2.from_angle(angle)
	bullet.speed = bullet_speed
	bullet.damage = amount
	bullet.lifetime = 6.0
	bullet.radius = 6.0

	get_parent().add_child(bullet)

	bullet.global_position = global_position + (
		bullet.direction * (body_size / 2.0 + 8.0)
	)


func radial_burst(count: int, bullet_speed: float):
	var offset: float = randf() * TAU

	for i in range(count):
		var angle: float = offset + TAU * i / count
		spawn_boss_bullet(angle, bullet_speed, 10.0)


func aimed_spread(count: int, spacing: float, bullet_speed: float):
	var aim: float = global_position.direction_to(
		player.global_position
	).angle()

	for i in range(count):
		var angle: float = aim + (i - (count - 1) / 2.0) * spacing
		spawn_boss_bullet(angle, bullet_speed, 12.0)


func start_spiral(duration: float):
	spiral_remaining = duration
	spiral_timer = 0.0


func begin_charge(toward: Vector2):
	windup = 0.75
	attack_direction = toward
	charging_attack = true


func _draw():
	var color: Color = get_status_color()
	var half: float = body_size / 2.0

	draw_circle(
		Vector2.ZERO,
		half + 15.0,
		Color(color.r, color.g, color.b, 0.15)
	)

	draw_rect(
		Rect2(-half, -half, body_size, body_size),
		color
	)

	draw_rect(
		Rect2(-half, -half, body_size, body_size),
		Color.WHITE,
		false,
		3.0
	)

	var diamond = PackedVector2Array([
		Vector2(0, -half * 0.7),
		Vector2(half * 0.7, 0),
		Vector2(0, half * 0.7),
		Vector2(-half * 0.7, 0)
	])

	draw_colored_polygon(diamond, Color.LAVENDER)

	for i in range(boss_phase):
		draw_circle(
			Vector2((i - (boss_phase - 1) / 2.0) * 14.0, -half - 18.0),
			5.0,
			Color.GOLD
		)

	if windup > 0.0:
		draw_line(
			Vector2.ZERO,
			attack_direction * 500.0,
			Color(1.0, 0.2, 0.15, 0.5),
			body_size
		)

	if charge_remaining > 0.0:
		draw_line(
			Vector2.ZERO,
			-attack_direction * 100.0,
			Color(0.8, 0.4, 1.0, 0.5),
			body_size
		)
