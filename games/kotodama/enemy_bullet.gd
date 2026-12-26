extends Node2D

var direction: Vector2 = Vector2.RIGHT
var speed: float = 300.0
var damage: float = 8.0
var lifetime: float = 3.0
var radius: float = 6.0

var wall_bounces: int = 0
var ricocheted: bool = false

var formation_active: bool = false
var formation_center: Vector2 = Vector2.ZERO
var formation_velocity: Vector2 = Vector2.ZERO
var formation_offset: Vector2 = Vector2.ZERO
var formation_rotation: float = 0.0
var formation_tint: Color = Color.SKY_BLUE

func _ready():
	add_to_group("enemy_bullets")


func _physics_process(delta):
	var arena = get_parent()

	if not arena.in_combat:
		queue_free()
		return

	var previous: Vector2 = global_position
	var next_position: Vector2 = previous + direction * speed * delta

	if formation_active:
		formation_center += formation_velocity * delta
		formation_offset = formation_offset.rotated(
			formation_rotation * delta
		)

		next_position = formation_center + formation_offset

		var motion: Vector2 = next_position - previous

		if motion.length_squared() > 0.000001:
			direction = motion.normalized()
			speed = motion.length() / delta

	var query = PhysicsRayQueryParameters2D.create(
		previous,
		next_position,
		12
	)

	var collision = get_world_2d().direct_space_state.intersect_ray(query)

	if not collision.is_empty():
		if collision["collider"].is_in_group("barriers"):
			arena.player.combat_stats.block("barrier")
			reflect_projectile(collision)
			queue_free()
			return

		if wall_bounces > 0:
			var normal: Vector2 = collision["normal"]

			if normal.length_squared() > 0.0:
				wall_bounces -= 1
				ricocheted = true
				direction = direction.bounce(normal).normalized()

				global_position = collision["position"] + (
					normal * (radius + 1.0)
				)

				lifetime -= delta
				queue_redraw()

				if lifetime <= 0.0:
					queue_free()

				return

		queue_free()
		return

	global_position = next_position

	var closest: Vector2 = Geometry2D.get_closest_point_to_segment(
		arena.player.global_position,
		previous,
		next_position
	)

	if closest.distance_to(arena.player.global_position) <= radius + 10.0:
		if arena.player.emergency_invincibility > 0.0:
			emergency_reflect(closest)
			queue_free()
			return

		arena.player.take_damage(damage)
		queue_free()
		return

	lifetime -= delta

	if lifetime <= 0.0:
		queue_free()


func _draw():
	var tint: Color = Color.GOLD

	if ricocheted:
		tint = Color("#EF8CBA")
	elif wall_bounces > 0:
		tint = Color("#C49AFF")
	elif formation_active:
		tint = formation_tint

	draw_circle(
		Vector2.ZERO,
		radius + 3.0,
		Color(tint.r, tint.g, tint.b, 0.3)
	)
	draw_circle(Vector2.ZERO, radius, tint)
	draw_circle(Vector2.ZERO, radius * 0.5, Color.WHITE)


const ReflectedBullet = preload("res://reflected_bullet.gd")


func reflect_projectile(collision: Dictionary):
	var normal: Vector2 = collision["normal"]
	var reflected_direction: Vector2 = direction.bounce(normal).normalized()

	var bullet = ReflectedBullet.new()

	bullet.direction = reflected_direction
	bullet.speed = speed
	bullet.damage = damage
	bullet.radius = radius
	bullet.hit_radius = radius
	bullet.lifetime = lifetime
	bullet.knockback = 0.0
	bullet.stat_key = "barrier"
	bullet.penetrating = false

	get_parent().add_child(bullet)

	bullet.global_position = collision["position"] + (
		normal * (radius + 2.0)
	)


func parry(aim: Vector2):
	if is_queued_for_deletion():
		return

	var bullet = ReflectedBullet.new()
	bullet.direction = aim.normalized()
	bullet.speed = speed
	bullet.damage = damage
	bullet.radius = radius
	bullet.hit_radius = radius
	bullet.lifetime = lifetime
	bullet.knockback = 0.0
	bullet.stat_key = "melee"
	bullet.penetrating = false

	get_parent().add_child(bullet)
	bullet.global_position = global_position
	queue_free()


func emergency_reflect(origin: Vector2, reflection_type: String = "emergency"):
	if is_queued_for_deletion():
		return

	var arena = get_parent()

	var empowered: bool = (
		reflection_type == "emergency"
		or arena.player.emergency_invincibility > 0.0
	)

	var reflected_direction: Vector2 = -direction

	if empowered:
		var target = null
		var nearest_distance: float = INF

		for enemy in get_tree().get_nodes_in_group("enemies"):
			if enemy.hp <= 0 or not enemy.encounter_active:
				continue

			if enemy.is_queued_for_deletion():
				continue

			if enemy.enemy_type == "boss":
				target = enemy
				break

			var distance: float = origin.distance_squared_to(
				enemy.global_position
			)

			if distance < nearest_distance:
				nearest_distance = distance
				target = enemy

		if is_instance_valid(target):
			var offset: Vector2 = target.global_position - origin

			if offset.length_squared() > 0.000001:
				reflected_direction = offset.normalized()

	else:
		# Reflect outward from the Recall Pulse.
		var offset: Vector2 = origin - arena.player.global_position

		if offset.length_squared() > 0.000001:
			reflected_direction = offset.normalized()

	arena.player.combat_stats.block(reflection_type)

	var bullet = ReflectedBullet.new()
	bullet.direction = reflected_direction
	bullet.speed = maxf(900.0, speed * 3.0) if empowered else speed
	bullet.damage = damage
	bullet.radius = radius
	bullet.hit_radius = radius
	bullet.lifetime = lifetime
	bullet.knockback = 0.0
	bullet.stat_key = reflection_type
	bullet.penetrating = false

	arena.add_child(bullet)
	bullet.global_position = origin

	arena.player.combat_stats.use(reflection_type, 0.0)
