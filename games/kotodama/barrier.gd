extends StaticBody2D

var lifetime: float = 2.0

func _ready():
	add_to_group("barriers")
	call_deferred("refresh_navigation")
	collision_layer = 4
	collision_mask = 0

	var collider = CollisionShape2D.new()
	var rectangle = RectangleShape2D.new()
	rectangle.size = Vector2(160, 18)
	collider.shape = rectangle
	add_child(collider)

func _physics_process(delta):
	lifetime -= delta

	if lifetime <= 0.0:
		remove_from_group("barriers")
		refresh_navigation()
		queue_free()
		return

	queue_redraw()

func _draw():
	var opacity: float = minf(1.0, lifetime * 4.0)

	draw_rect(
		Rect2(-80, -9, 160, 18),
		Color(0.75, 0.55, 0.3, opacity)
	)

	draw_rect(
		Rect2(-80, -9, 160, 18),
		Color(1.0, 0.85, 0.5, opacity),
		false,
		2.0
	)

	for x in range(-60, 80, 20):
		draw_line(
			Vector2(x, -9),
			Vector2(x, 9),
			Color(0.4, 0.3, 0.2, opacity),
			2.0
		)


func refresh_navigation():
	var arena = get_parent()

	if is_instance_valid(arena) and is_instance_valid(arena.dungeon):
		arena.dungeon.invalidate_navigation()
