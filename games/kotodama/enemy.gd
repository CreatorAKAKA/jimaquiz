extends CharacterBody2D

@export var max_hp: float = 100.0
@export var body_size: float = 20.0
@export var contact_damage: float = 10.0
@export var knockback_resistance: float = 0.0
@export var body_color: Color = Color.RED

var hp: float = 100.0
var encounter_active: bool = false
var knockback_velocity: Vector2 = Vector2.ZERO
const KNOCKBACK_DECAY: float = 8.0
var freeze_remaining: float = 0.0
var slow_remaining: float = 0.0
var avoidance_side: float = 1.0
var navigation_path: PackedVector2Array = PackedVector2Array()
var path_index: int = 0
var repath_remaining: float = 0.0
var known_navigation_revision: int = -1

@export var speed: float = 100.0
@export var enemy_type: String = "grunt"

const EnemyBullet = preload("res://enemy_bullet.gd")

var attack_timer: float = 0.0
var windup: float = 0.0
var charge_remaining: float = 0.0
var attack_direction: Vector2 = Vector2.ZERO
var summons: Array = []

@onready var player = $"../Player"

func _ready():
	hp = max_hp
	attack_timer = randf_range(1.0, 2.0)

	if enemy_type == "summoner":
		attack_timer = 8.0

	var collider = RectangleShape2D.new()
	collider.size = Vector2(body_size, body_size)
	$CollisionShape2D.shape = collider
	add_to_group("enemies")
	collision_mask = 14
	avoidance_side = 1.0 if randf() > 0.5 else -1.0

func _physics_process(delta):
	if not encounter_active:
		return
	if hp <= 0:
		return

	if slow_remaining > 0.0:
		slow_remaining = maxf(0.0, slow_remaining - delta)
		queue_redraw()

	if freeze_remaining > 0.0:
		freeze_remaining = maxf(0.0, freeze_remaining - delta)
		velocity = knockback_velocity
		move_and_slide()
		decay_knockback(delta)
		queue_redraw()
		return
	var direction: Vector2 = behavior_direction(delta)

	if charge_remaining <= 0.0:
		direction = avoid_obstacles(direction)

	var multiplier: float = 0.5 if slow_remaining > 0.0 else 1.0
	var move_speed: float = 500.0 if charge_remaining > 0.0 else speed
	velocity = direction * move_speed * multiplier + knockback_velocity
	move_and_slide()
	decay_knockback(delta)

	if global_position.distance_to(player.global_position) <= body_size / 2.0 + 10.0:
		player.take_damage(contact_damage)

func _draw():
	draw_rect(
		Rect2(-body_size / 2.0, -body_size / 2.0, body_size, body_size),
		get_status_color()
	)
	draw_health_bar()
	draw_attack_warning()


func draw_health_bar():
	var width: float = maxf(30.0, body_size + 10.0)
	var y: float = -body_size / 2.0 - 12.0

	draw_rect(
		Rect2(-width / 2.0, y, width, 4),
		Color.DARK_RED
	)
	draw_rect(
		Rect2(-width / 2.0, y, width * hp / max_hp, 4),
		Color.LIME_GREEN
	)

func take_damage(amount: float):
	if not encounter_active:
		return
	if hp <= 0:
		return
	hp = maxf(0.0, hp - amount)
	queue_redraw()
	print("Enemy HP: ", hp)

	if hp <= 0:
		print("ENEMY DEFEATED!")

		var arena = get_parent()
		arena.enemies_defeated += 1

		if enemy_type == "splitter":
			arena.spawn_enemy("mini", global_position)
			arena.spawn_enemy("mini", global_position)

		queue_free()

func apply_freeze(duration: float):
	if not encounter_active:
		return
	freeze_remaining = maxf(freeze_remaining, duration)
	queue_redraw()

func apply_slow(duration: float):
	if not encounter_active:
		return
	slow_remaining = maxf(slow_remaining, duration)
	queue_redraw()

func get_status_color() -> Color:
	if freeze_remaining > 0.0:
		return Color.LIGHT_SKY_BLUE

	if slow_remaining > 0.0:
		return Color.MEDIUM_PURPLE

	return body_color

func avoid_obstacles(direction: Vector2) -> Vector2:
	if not test_move(global_transform, direction * 35.0):
		return direction

	for angle in [30.0, 60.0, 90.0, 120.0]:
		for side in [avoidance_side, -avoidance_side]:
			var candidate: Vector2 = direction.rotated(
				deg_to_rad(angle * side)
			)

			if not test_move(global_transform, candidate * 35.0):
				avoidance_side = side
				return candidate

	return Vector2.ZERO

func apply_knockback(direction: Vector2, distance: float):
	if not encounter_active:
		return
	knockback_velocity += (
		direction.normalized() * distance * KNOCKBACK_DECAY * (1.0 - knockback_resistance)
	)

func decay_knockback(delta: float):
	knockback_velocity *= exp(-KNOCKBACK_DECAY * delta)

	if knockback_velocity.length() < 1.0:
		knockback_velocity = Vector2.ZERO


func set_encounter_active(enabled: bool):
	encounter_active = enabled
	visible = enabled
	collision_layer = 2 if enabled else 0
	collision_mask = 14 if enabled else 0


func navigation_direction(delta: float) -> Vector2:
	var dungeon = get_parent().dungeon

	var direct = player.global_position - global_position

	# Use direct pursuit when terrain does not obstruct the route.
	var query = PhysicsRayQueryParameters2D.create(
		global_position,
		player.global_position,
		12
	)

	var terrain_clear: bool = get_world_2d().direct_space_state.intersect_ray(query).is_empty()

	if terrain_clear and not test_move(global_transform, direct):
		repath_remaining = 0.0
		return direct.normalized()

	repath_remaining -= delta

	if repath_remaining <= 0.0 or known_navigation_revision != dungeon.navigation_revision:
		navigation_path = dungeon.find_enemy_path(
			global_position,
			player.global_position,
			body_size
		)

		path_index = 0
		repath_remaining = randf_range(0.25, 0.4)
		known_navigation_revision = dungeon.navigation_revision

	while path_index < navigation_path.size():
		var waypoint = navigation_path[path_index]

		if global_position.distance_to(waypoint) > 8.0:
			return global_position.direction_to(waypoint)

		path_index += 1

	if terrain_clear:
		return direct.normalized()

	return Vector2.ZERO


func has_line_of_sight() -> bool:
	var query = PhysicsRayQueryParameters2D.create(
		global_position,
		player.global_position,
		12
	)

	return get_world_2d().direct_space_state.intersect_ray(query).is_empty()


func behavior_direction(delta: float) -> Vector2:
	attack_timer = maxf(0.0, attack_timer - delta)

	var distance: float = global_position.distance_to(player.global_position)
	var toward: Vector2 = global_position.direction_to(player.global_position)

	match enemy_type:
		"shooter":
			return shooter_behavior(delta, distance, toward)

		"charger":
			return charger_behavior(delta, distance, toward)

		"summoner":
			return summoner_behavior(distance, toward)

	return navigation_direction(delta)


func shooter_behavior(delta: float, distance: float, toward: Vector2) -> Vector2:
	if windup > 0.0:
		windup = maxf(0.0, windup - delta)
		queue_redraw()

		if windup <= 0.0:
			if has_line_of_sight():
				fire_enemy_bullet()

			attack_timer = 1.5

		return Vector2.ZERO

	if attack_timer <= 0.0 and distance <= 500.0 and has_line_of_sight():
		windup = 0.5
		attack_direction = toward
		queue_redraw()
		return Vector2.ZERO

	if distance < 250.0:
		return -toward

	if distance > 350.0 or not has_line_of_sight():
		return navigation_direction(delta)

	return Vector2.ZERO


func fire_enemy_bullet():
	var bullet = EnemyBullet.new()
	bullet.direction = global_position.direction_to(player.global_position)

	get_parent().add_child(bullet)
	bullet.global_position = global_position


func charger_behavior(delta: float, distance: float, toward: Vector2) -> Vector2:
	if charge_remaining > 0.0:
		charge_remaining = maxf(0.0, charge_remaining - delta)
		queue_redraw()

		if test_move(global_transform, attack_direction * 10.0):
			charge_remaining = 0.0
			attack_timer = 3.0
			return Vector2.ZERO

		if charge_remaining <= 0.0:
			attack_timer = 3.0
			return Vector2.ZERO

		return attack_direction

	if windup > 0.0:
		windup = maxf(0.0, windup - delta)
		queue_redraw()

		if windup <= 0.0:
			charge_remaining = 0.7
			return attack_direction

		return Vector2.ZERO

	if attack_timer <= 0.0 and distance <= 450.0 and has_line_of_sight():
		windup = 0.8
		attack_direction = toward
		queue_redraw()
		return Vector2.ZERO

	return navigation_direction(delta)


func summoner_behavior(distance: float, toward: Vector2) -> Vector2:
	if attack_timer <= 0.0:
		var living: Array = []

		for summon in summons:
			if is_instance_valid(summon) and summon.hp > 0:
				living.append(summon)

		summons = living

		if summons.size() < 3:
			var child = get_parent().spawn_enemy(
				"summon",
				global_position
			)

			if is_instance_valid(child):
				summons.append(child)

		attack_timer = 8.0

	if distance < 220.0:
		return -toward

	if distance > 450.0:
		return navigation_direction(get_physics_process_delta_time())

	return Vector2.ZERO


func draw_attack_warning():
	if windup > 0.0:
		var pulse: float = 0.5 + 0.5 * sin(Time.get_ticks_msec() / 45.0)

		draw_rect(
			Rect2(-body_size / 2.0, -body_size / 2.0, body_size, body_size),
			Color(1.0, 1.0, 0.5, pulse)
		)

		if enemy_type == "charger":
			draw_line(
				Vector2.ZERO,
				attack_direction * 350.0,
				Color(1.0, 0.3, 0.2, 0.65),
				4.0
			)

	if charge_remaining > 0.0:
		draw_line(
			Vector2.ZERO,
			-attack_direction * 45.0,
			Color.PALE_GREEN,
			body_size * 0.6
		)
