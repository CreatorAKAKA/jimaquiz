extends Control

var recall
var expanded: bool = false
var drawing: bool = false
var route: PackedVector2Array = PackedVector2Array()
var draft_route: PackedVector2Array = PackedVector2Array()
var invalid_segment: bool = false
var bounds: Rect2 = Rect2(1000, -300, 1200, 900)
var map_scale: float = 1.0
var map_origin: Vector2 = Vector2.ZERO

const SMALL_WIDTH: float = 180.0
const LARGE_WIDTH: float = 480.0
const MARGIN: float = 12.0
const HEADER: float = 30.0

func _ready():
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	hide()


func _process(_delta):
	if not recall.active:
		hide()
		expanded = false
		drawing = false
		route.clear()
		draft_route.clear()
		return

	show()

	var arena = recall.get_parent()
	var dungeon = arena.dungeon

	if dungeon == null:
		return

	var room: String = dungeon.room_at(
		recall.player.global_position
	)

	if dungeon.ROOMS.has(room):
		bounds = Rect2(dungeon.ROOMS[room])
	else:
		bounds = Rect2(0, -300, 3450, 3300)

	var screen: Vector2 = get_viewport_rect().size
	var mouse: Vector2 = get_viewport().get_mouse_position()

	expanded = (
		drawing or recall.bullet_time_elapsed < 5.0
		or get_global_rect().has_point(mouse)
	)

	var target_width: float = LARGE_WIDTH if expanded else SMALL_WIDTH
	target_width = minf(target_width, screen.x * 0.42)

	map_scale = (target_width - MARGIN * 2.0) / bounds.size.x

	size = Vector2(
		target_width,
		bounds.size.y * map_scale + HEADER + MARGIN
	)

	position = Vector2(screen.x - size.x - 20.0, 20.0)
	map_origin = Vector2(MARGIN, HEADER)

	queue_redraw()


func map_point(world: Vector2) -> Vector2:
	return map_origin + (world - bounds.position) * map_scale


func map_rect(rect: Rect2) -> Rect2:
	return Rect2(
		map_point(rect.position),
		rect.size * map_scale
	)


func _draw():
	if not is_instance_valid(recall):
		return

	var dungeon = recall.get_parent().dungeon

	if dungeon == null:
		return

	draw_rect(Rect2(Vector2.ZERO, size), Color("#101923"))
	draw_rect(Rect2(Vector2.ZERO, size), Color("#39C5BB"), false, 2.0)

	draw_string(
		ThemeDB.fallback_font,
		Vector2(12, 20),
		"TACTICAL MAP",
		HORIZONTAL_ALIGNMENT_LEFT,
		-1,
		14,
		Color.CYAN
	)

	for room in dungeon.ROOMS.values():
		var rect: Rect2 = Rect2(room).intersection(bounds)
		if rect.has_area():
			draw_rect(map_rect(rect), Color("#303e50"))

	for corridor in dungeon.CORRIDORS:
		var rect: Rect2 = Rect2(corridor).intersection(bounds)
		if rect.has_area():
			draw_rect(map_rect(rect), Color("#303e50"))

	for pillar in dungeon.PILLARS:
		var rect: Rect2 = pillar.intersection(bounds)
		if rect.has_area():
			draw_rect(map_rect(rect), Color("#84909d"))

	for door in dungeon.locked_doors:
		if not is_instance_valid(door):
			continue

		var shape = door.get_child(0).shape
		var rect = Rect2(
			door.global_position - shape.size / 2.0,
			shape.size
		).intersection(bounds)

		if rect.has_area():
			draw_rect(map_rect(rect), Color.SALMON)

	for enemy in get_tree().get_nodes_in_group("enemies"):
		if enemy.hp <= 0 or not enemy.encounter_active:
			continue

		if bounds.has_point(enemy.global_position):
			draw_circle(
				map_point(enemy.global_position),
				maxf(3.0, enemy.body_size * map_scale / 2.0),
				Color.SALMON
			)

	for bullet in get_tree().get_nodes_in_group("enemy_bullets"):
		if bounds.has_point(bullet.global_position):
			draw_circle(
				map_point(bullet.global_position),
				maxf(1.5, bullet.radius * map_scale),
				Color.GOLD
			)

	var displayed_route: PackedVector2Array = route

	if not displayed_route.is_empty():
		var points = PackedVector2Array()
		points.append(map_point(recall.player.global_position))

		for point in displayed_route:
			points.append(map_point(point))

		draw_polyline(points, Color.CYAN, 2.5, true)

		draw_circle(
			points[points.size() - 1],
			5.0,
			Color.CYAN,
			false,
			2.0
		)

	if drawing and invalid_segment:
		draw_string(
			ThemeDB.fallback_font,
			Vector2(12, size.y - 4),
			"PATH BLOCKED",
			HORIZONTAL_ALIGNMENT_LEFT,
			-1,
			12,
			Color.SALMON
		)

	var pos: Vector2 = map_point(recall.player.global_position)
	draw_circle(pos, 7.0, Color(0.0, 1.0, 1.0, 0.2))
	draw_circle(pos, 4.0, Color.CYAN)


func world_point(local: Vector2) -> Vector2:
	return bounds.position + (local - map_origin) / map_scale


func handle_map_input(event: InputEvent) -> bool:
	if not recall.active or not visible:
		return false

	if event is InputEventMouseButton:
		if event.button_index != MOUSE_BUTTON_LEFT:
			return get_global_rect().has_point(event.position)

		if event.pressed:
			if not get_global_rect().has_point(event.position):
				return false

			if not expanded:
				return true

			drawing = true
			invalid_segment = false
			route.clear()
			draft_route.clear()
			draft_route.append(recall.player.global_position)
			append_route_point(event.position)
			return true

		elif drawing:
			append_route_point(event.position)
			drawing = false


			draft_route.clear()
			invalid_segment = false
			queue_redraw()
			return true

		return get_global_rect().has_point(event.position)

	if event is InputEventMouseMotion and drawing:
		append_route_point(event.position)
		return true

	return false


func append_route_point(screen_point: Vector2):
	var local: Vector2 = screen_point - position
	var target: Vector2 = world_point(local)

	if not bounds.has_point(target):
		invalid_segment = true
		return

	var start: Vector2 = draft_route[draft_route.size() - 1]

	if start.distance_to(target) < 20.0:
		return

	if not segment_clear(start, target):
		invalid_segment = true
		queue_redraw()
		return

	invalid_segment = false
	draft_route.append(target)
	route.append(target)
	queue_redraw()


func segment_clear(start: Vector2, target: Vector2) -> bool:
	var dungeon = recall.get_parent().dungeon

	var steps: int = maxi(
		1, ceili(start.distance_to(target) / 5.0)
	)

	for i in range(1, steps + 1):
		var point: Vector2 = start.lerp(
			target, float(i) / steps
		)

		if not dungeon.is_walkable(point):
			return false

		for door in dungeon.locked_doors:
			if not is_instance_valid(door):
				continue

			if door.is_queued_for_deletion():
				continue

			var shape = door.get_child(0).shape

			var rect = Rect2(
				door.global_position - shape.size / 2.0,
				shape.size
			).grow(14.0)

			if rect.has_point(point):
				return false

	return true


func get_movement_direction(delta: float) -> Vector2:
	if not recall.active:
		return Vector2.ZERO

	var player_position: Vector2 = recall.player.global_position

	# Follow valid waypoints, even while drawing.
	while not route.is_empty():
		var target: Vector2 = route[0]
		var offset: Vector2 = target - player_position

		if offset.length() <= maxf(5.0, recall.player.speed * delta):
			route.remove_at(0)
			continue

		return offset.normalized()

	if drawing:
		return Vector2.ZERO

	return get_mouse_follow_direction()


func get_mouse_follow_direction() -> Vector2:
	var mouse: Vector2 = get_viewport().get_mouse_position()

	# Do not chase the cursor while interacting with UI.
	if visible and get_global_rect().has_point(mouse):
		return Vector2.ZERO

	if recall.panel.get_global_rect().has_point(mouse):
		return Vector2.ZERO

	var hud = recall.get_parent().get_node_or_null("HUD")

	if is_instance_valid(hud):
		if hud.hotbar.get_global_rect().has_point(mouse):
			return Vector2.ZERO

	var offset: Vector2 = (
		recall.player.get_global_mouse_position()
		- recall.player.global_position
	)

	if offset.length() <= 15.0:
		return Vector2.ZERO

	return offset.normalized()
