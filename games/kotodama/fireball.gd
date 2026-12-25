extends Area2D

var direction: Vector2 = Vector2.RIGHT
var speed: float = 600.0
var damage: float = 25.0
var stat_key: String = "fireball"
var radius: float = 10.0
var hit_radius: float = 20.0
var penetrating: bool = false
var knockback: float = 20.0
var hit_enemies: Dictionary = {}
var lifetime: float = 6.0

func _physics_process(delta):
	var previous: Vector2 = global_position
	var next_position: Vector2 = global_position + direction * speed * delta

	var query = PhysicsRayQueryParameters2D.create(
		previous, next_position, 8
	)

	if not get_world_2d().direct_space_state.intersect_ray(query).is_empty():
		queue_free()
		return

	global_position = next_position

	for enemy in get_tree().get_nodes_in_group("enemies"):
		if enemy.hp <= 0 or not enemy.encounter_active:
			continue

		var enemy_id: int = enemy.get_instance_id()

		if hit_enemies.has(enemy_id):
			continue

		var closest: Vector2 = Geometry2D.get_closest_point_to_segment(
			enemy.global_position,
			previous,
			global_position
		)

		if closest.distance_to(enemy.global_position) <= radius + enemy.body_size / 2.0:
			hit_enemies[enemy_id] = true

			enemy.apply_knockback(direction, knockback)
			var before: float = enemy.hp
			enemy.take_damage(damage)
			get_parent().player.combat_stats.hit(
				stat_key, before - enemy.hp
			)

			if not penetrating:
				queue_free()
				return

	lifetime -= delta

	if lifetime <= 0.0:
		queue_free()

func _draw():
	draw_circle(Vector2.ZERO, radius, Color.ORANGE_RED)
	draw_circle(Vector2.ZERO, radius * 0.6, Color.ORANGE)
	draw_circle(Vector2.ZERO, radius * 0.3, Color.YELLOW)
