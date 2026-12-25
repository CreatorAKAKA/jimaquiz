extends Node2D

var direction: Vector2 = Vector2.RIGHT
var speed: float = 300.0
var damage: float = 8.0
var lifetime: float = 3.0
var radius: float = 6.0

func _ready():
	add_to_group("enemy_bullets")


func _physics_process(delta):
	var arena = get_parent()

	if not arena.in_combat:
		queue_free()
		return

	var previous: Vector2 = global_position
	var next_position: Vector2 = previous + direction * speed * delta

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

	global_position = next_position

	var closest: Vector2 = Geometry2D.get_closest_point_to_segment(
		arena.player.global_position,
		previous,
		next_position
	)

	if closest.distance_to(arena.player.global_position) <= radius + 10.0:
		arena.player.take_damage(damage)
		queue_free()
		return

	lifetime -= delta

	if lifetime <= 0.0:
		queue_free()


func _draw():
	draw_circle(Vector2.ZERO, radius + 3.0, Color(1.0, 0.6, 0.1, 0.3))
	draw_circle(Vector2.ZERO, radius, Color.GOLD)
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
