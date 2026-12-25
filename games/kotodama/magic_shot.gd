extends "res://fireball.gd"

const MIKU_COLOR = Color("#39C5BB")

const HOMING_SPEED: float = 12.0

var target: Node2D


func find_target() -> Node2D:
	var nearest: Node2D = null
	var distance: float = INF

	for enemy in get_tree().get_nodes_in_group("enemies"):
		if enemy.hp <= 0 or not enemy.encounter_active:
			continue

		if enemy.enemy_type == "boss":
			return enemy

		var d: float = global_position.distance_to(
			enemy.global_position
		)

		if d < distance:
			distance = d
			nearest = enemy

	return nearest


func _physics_process(delta):
	if not is_instance_valid(target):
		target = find_target()
	elif target.get("hp") <= 0 or not target.get("encounter_active"):
		target = find_target()

	if is_instance_valid(target):
		var desired: Vector2 = global_position.direction_to(
			target.global_position
		)

		direction = direction.rotated(
			clampf(
				direction.angle_to(desired),
				-HOMING_SPEED * delta,
				HOMING_SPEED * delta
			)
		).normalized()

	queue_redraw()
	super._physics_process(delta)


func _draw():
	var tail: Vector2 = -direction * 25.0

	draw_line(
		tail, Vector2.ZERO,
		Color(0.224, 0.773, 0.733, 0.15),
		12.0, true
	)

	draw_line(
		tail * 0.65, Vector2.ZERO,
		MIKU_COLOR, 4.0, true
	)

	draw_circle(
		Vector2.ZERO, radius * 2.0,
		Color(0.224, 0.773, 0.733, 0.15)
	)

	draw_circle(Vector2.ZERO, radius, MIKU_COLOR)
	draw_circle(Vector2.ZERO, radius * 0.45, Color("#D5FFF5"))
