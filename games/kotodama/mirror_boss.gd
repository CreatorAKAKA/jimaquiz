extends "res://boss.gd"

var mirror_timer: float = 0.0
var mirror_angle: float = 0.0
var wall_index: int = 0

func behavior_direction(delta: float) -> Vector2:
	boss_clock += delta
	var ratio: float = hp / max_hp
	boss_phase = 3 if ratio <= 0.3 else (2 if ratio <= 0.7 else 1)

	attack_timer -= delta
	mirror_timer -= delta

	var toward: Vector2 = global_position.direction_to(player.global_position)
	var distance: float = global_position.distance_to(player.global_position)

	if mirror_timer <= 0.0:
		mirror_angle += 0.27
		var arms: int = 4 if boss_phase == 3 else 2

		for i in range(arms):
			spawn_boss_bullet(
				mirror_angle + TAU * i / arms,
				230.0, 8.0
			)

		mirror_timer = 0.12 if boss_phase == 3 else 0.22

	if attack_timer <= 0.0:
		pattern_index += 1

		match boss_phase:
			1:
				aimed_spread(9, 0.16, 320.0)
				attack_timer = 2.0
			2:
				mirror_wall()
				attack_timer = 1.8
			3:
				mirror_wall()
				aimed_spread(11, 0.14, 350.0)
				attack_timer = 1.3

	queue_redraw()

	if distance > 300.0:
		return toward
	if distance < 200.0:
		return -toward

	return toward.rotated(PI / 2.0)


func mirror_wall():
	wall_index += 1
	var side: int = wall_index % 4
	var horizontal: bool = side < 2
	var gap: int = randi_range(3, 11)

	for i in range(15):
		if absi(i - gap) <= 1:
			continue

		var origin: Vector2
		var heading: Vector2

		if horizontal:
			origin = Vector2(
				1025.0 if side == 0 else 2175.0,
				-260.0 + i * 58.0
			)
			heading = Vector2.RIGHT if side == 0 else Vector2.LEFT
		else:
			origin = Vector2(
				1040.0 + i * 80.0,
				-275.0 if side == 2 else 575.0
			)
			heading = Vector2.DOWN if side == 2 else Vector2.UP

		var bullet = EnemyBullet.new()
		bullet.direction = heading
		bullet.speed = 220.0
		bullet.damage = 12.0
		bullet.lifetime = 7.0
		bullet.radius = 7.0
		get_parent().add_child(bullet)
		bullet.global_position = origin
