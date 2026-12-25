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

	if not get_world_2d().direct_space_state.intersect_ray(query).is_empty():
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
