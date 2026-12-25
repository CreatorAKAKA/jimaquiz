extends Node2D

const TILE: int = 50
const WALL_LAYER: int = 8

const ROOMS = {
	"Entrance": Rect2i(1150, 2250, 900, 750),
	"Combat I": Rect2i(900, 900, 1350, 1050),
	"Treasure": Rect2i(0, 1050, 600, 750),
	"Combat II": Rect2i(2550, 900, 900, 1050),
	"Boss": Rect2i(1000, -300, 1200, 900)
}

const CORRIDORS = [
	Rect2i(1450, 1950, 300, 300),
	Rect2i(600, 1300, 300, 300),
	Rect2i(2250, 1300, 300, 300),
	Rect2i(1450, 600, 300, 300)
]

const PILLARS = [
	Rect2(1200, 1125, 120, 120),
	Rect2(1875, 1650, 120, 120),
	Rect2(2775, 1200, 120, 120),
	Rect2(3150, 1650, 120, 120)
]

var floor_tiles: Dictionary = {}
var wall_tiles: Dictionary = {}

func _ready():
	z_index = -10

	for room in ROOMS.values():
		add_floor(room)

	for corridor in CORRIDORS:
		add_floor(corridor)

	build_walls()

	for pillar in PILLARS:
		create_wall(pillar)

	queue_redraw()

func add_floor(rect: Rect2i):
	for x in range(rect.position.x, rect.end.x, TILE):
		for y in range(rect.position.y, rect.end.y, TILE):
			floor_tiles[Vector2i(x, y)] = true

func build_walls():
	for tile in floor_tiles.keys():
		for offset in [
			Vector2i(TILE, 0),
			Vector2i(-TILE, 0),
			Vector2i(0, TILE),
			Vector2i(0, -TILE),
			Vector2i(TILE, TILE),
			Vector2i(-TILE, TILE),
			Vector2i(TILE, -TILE),
			Vector2i(-TILE, -TILE)
		]:
			var neighbor: Vector2i = tile + offset

			if not floor_tiles.has(neighbor):
				wall_tiles[neighbor] = true

	for tile in wall_tiles.keys():
		create_wall(
			Rect2(Vector2(tile), Vector2(TILE, TILE))
		)

func create_wall(rect: Rect2):
	var wall = StaticBody2D.new()
	wall.collision_layer = WALL_LAYER
	wall.collision_mask = 0
	wall.position = rect.get_center()

	var collider = CollisionShape2D.new()
	var shape = RectangleShape2D.new()
	shape.size = rect.size
	collider.shape = shape

	wall.add_child(collider)
	add_child(wall)

func is_walkable(point: Vector2) -> bool:
	for offset in [
		Vector2.ZERO,
		Vector2(-11, -11),
		Vector2(11, -11),
		Vector2(-11, 11),
		Vector2(11, 11)
	]:
		var p: Vector2 = point + offset
		var tile = Vector2i(
			floori(p.x / TILE) * TILE,
			floori(p.y / TILE) * TILE
		)

		if not floor_tiles.has(tile):
			return false

		for pillar in PILLARS:
			if pillar.has_point(p):
				return false

	return true

func _draw():
	for tile in floor_tiles.keys():
		var rect = Rect2(Vector2(tile), Vector2(TILE, TILE))
		draw_rect(rect, Color("#343b44"))
		draw_rect(rect, Color("#3c444e"), false, 1.0)

	for tile in wall_tiles.keys():
		var rect = Rect2(Vector2(tile), Vector2(TILE, TILE))
		draw_rect(rect, Color("#687481"))
		draw_rect(rect, Color("#7e8995"), false, 2.0)

	for pillar in PILLARS:
		draw_rect(pillar, Color("#84909d"))
		draw_rect(pillar, Color("#a0aab4"), false, 3.0)

	for room_name in ROOMS:
		var room: Rect2i = ROOMS[room_name]
		draw_string(
			ThemeDB.fallback_font,
			Vector2(room.position) + Vector2(20, 35),
			room_name,
			HORIZONTAL_ALIGNMENT_LEFT,
			-1,
			22,
			Color("#aab4c0")
		)


const ROOM_DOORS = {
	"Combat I": [
		Rect2(1450, 1950, 300, 24),
		Rect2(876, 1300, 24, 300),
		Rect2(2250, 1300, 24, 300),
		Rect2(1450, 876, 300, 24)
	],
	"Combat II": [
		Rect2(2526, 1300, 24, 300)
	],
	"Boss": [
		Rect2(1450, 600, 300, 24)
	]
}

var locked_doors: Array[StaticBody2D] = []

func room_at(point: Vector2) -> String:
	for room_name in ROOMS:
		if Rect2(ROOMS[room_name]).has_point(point):
			return room_name

	return ""

func lock_doors(room: String):
	unlock_doors()

	for rect in ROOM_DOORS.get(room, []):
		var door = StaticBody2D.new()
		door.collision_layer = WALL_LAYER
		door.collision_mask = 0
		door.position = rect.get_center()

		var collider = CollisionShape2D.new()
		var shape = RectangleShape2D.new()
		shape.size = rect.size
		collider.shape = shape
		door.add_child(collider)

		var visual = Polygon2D.new()
		var half: Vector2 = rect.size / 2.0
		visual.polygon = PackedVector2Array([
			Vector2(-half.x, -half.y),
			Vector2(half.x, -half.y),
			Vector2(half.x, half.y),
			Vector2(-half.x, half.y)
		])
		visual.color = Color("#b84b45")
		door.add_child(visual)

		add_child(door)
		locked_doors.append(door)

	invalidate_navigation()

func unlock_doors():
	for door in locked_doors:
		if is_instance_valid(door):
			door.queue_free()

	locked_doors.clear()
	invalidate_navigation()


const NAV_CELL: int = 25
const NAV_REGION = Rect2i(-2, -14, 142, 136)

var navigation_grids: Dictionary = {}
var navigation_revision: int = 0

var dynamic_navigation_cells: Dictionary = {}


func invalidate_navigation():
	navigation_revision += 1

	for clearance in navigation_grids.keys():
		refresh_dynamic_navigation(clearance)


func navigation_cell(point: Vector2) -> Vector2i:
	return Vector2i(
		floori(point.x / NAV_CELL),
		floori(point.y / NAV_CELL)
	)

func navigation_grid(body_size: float) -> AStarGrid2D:
	var clearance: int = ceili(body_size / 2.0) + 3

	if navigation_grids.has(clearance):
		return navigation_grids[clearance]

	var grid = AStarGrid2D.new()
	grid.region = NAV_REGION
	grid.cell_size = Vector2(NAV_CELL, NAV_CELL)
	grid.offset = Vector2(NAV_CELL, NAV_CELL) / 2.0
	grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	grid.update()

	var obstacles: Array[Rect2] = []

	for pillar in PILLARS:
		obstacles.append(pillar)

	for x in range(NAV_REGION.position.x, NAV_REGION.end.x):
		for y in range(NAV_REGION.position.y, NAV_REGION.end.y):
			var cell = Vector2i(x, y)
			var point: Vector2 = grid.get_point_position(cell)

			if not navigation_clear(point, clearance, obstacles):
				grid.set_point_solid(cell, true)

	navigation_grids[clearance] = grid
	dynamic_navigation_cells[clearance] = {}
	refresh_dynamic_navigation(clearance)

	return grid

func navigation_clear(point: Vector2, clearance: float, obstacles: Array[Rect2]) -> bool:
	var first = navigation_cell(point - Vector2.ONE * clearance)
	var last = navigation_cell(point + Vector2.ONE * clearance)

	for x in range(first.x, last.x + 1):
		for y in range(first.y, last.y + 1):
			var p = Vector2(x, y) * NAV_CELL + Vector2.ONE * NAV_CELL / 2.0
			var tile = Vector2i(
				floori(p.x / TILE) * TILE,
				floori(p.y / TILE) * TILE
			)

			if not floor_tiles.has(tile):
				return false

	for obstacle in obstacles:
		if obstacle.grow(clearance).has_point(point):
			return false

	return true

func refresh_dynamic_navigation(clearance: int):
	var grid: AStarGrid2D = navigation_grids[clearance]
	var previous: Dictionary = dynamic_navigation_cells.get(clearance, {})
	var current: Dictionary = {}

	for door in locked_doors:
		if not is_instance_valid(door) or door.is_queued_for_deletion():
			continue

		var shape = door.get_child(0).shape
		var rect = Rect2(
			door.global_position - shape.size / 2.0,
			shape.size
		).grow(clearance)

		var first = navigation_cell(rect.position)
		var last = navigation_cell(rect.end)

		for x in range(first.x, last.x + 1):
			for y in range(first.y, last.y + 1):
				var cell = Vector2i(x, y)

				if not grid.is_in_boundsv(cell):
					continue

				if rect.has_point(grid.get_point_position(cell)):
					current[cell] = true

	for barrier in get_tree().get_nodes_in_group("barriers"):
		if not barrier.is_queued_for_deletion():
			collect_barrier_cells(grid, barrier, clearance, current)

	var obstacles: Array[Rect2] = []

	for pillar in PILLARS:
		obstacles.append(pillar)

	for cell in previous:
		if current.has(cell):
			continue

		var point: Vector2 = grid.get_point_position(cell)

		grid.set_point_solid(
			cell,
			not navigation_clear(point, clearance, obstacles)
		)

	for cell in current:
		if not previous.has(cell):
			grid.set_point_solid(cell, true)

	dynamic_navigation_cells[clearance] = current


func collect_barrier_cells(
	grid: AStarGrid2D,
	barrier: Node2D,
	clearance: float,
	cells: Dictionary
):
	var margin: float = clearance * 1.414 + NAV_CELL / 2.0
	var reach: float = Vector2(80.0 + margin, 9.0 + margin).length()

	var first = navigation_cell(
		barrier.global_position - Vector2.ONE * reach
	)

	var last = navigation_cell(
		barrier.global_position + Vector2.ONE * reach
	)

	for x in range(first.x, last.x + 1):
		for y in range(first.y, last.y + 1):
			var cell = Vector2i(x, y)

			if not grid.is_in_boundsv(cell):
				continue

			var point: Vector2 = grid.get_point_position(cell)
			var local: Vector2 = barrier.to_local(point)

			if absf(local.x) <= 80.0 + margin and absf(local.y) <= 9.0 + margin:
				cells[cell] = true


func nearest_open_cell(grid: AStarGrid2D, point: Vector2) -> Vector2i:
	var origin = navigation_cell(point)
	var best = Vector2i(-9999, -9999)
	var best_distance: float = INF

	for x in range(origin.x - 4, origin.x + 5):
		for y in range(origin.y - 4, origin.y + 5):
			var cell = Vector2i(x, y)

			if not grid.is_in_boundsv(cell):
				continue

			if grid.is_point_solid(cell):
				continue

			var distance = point.distance_squared_to(grid.get_point_position(cell))

			if distance < best_distance:
				best_distance = distance
				best = cell

	return best

func find_enemy_path(start: Vector2, target: Vector2, body_size: float) -> PackedVector2Array:
	var grid = navigation_grid(body_size)
	var from_cell = nearest_open_cell(grid, start)
	var to_cell = nearest_open_cell(grid, target)

	if not grid.is_in_boundsv(from_cell) or not grid.is_in_boundsv(to_cell):
		return PackedVector2Array()

	return grid.get_point_path(from_cell, to_cell)
