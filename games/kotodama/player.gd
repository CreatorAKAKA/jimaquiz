extends CharacterBody2D

@export var speed: float = 250.0

var auto_moving: bool = false
var move_target: Vector2 = Vector2.ZERO

var max_hp: float = 200.0
var max_mp: float = 1000.0

var hp: float = 200.0
var mp: float = 0.0

var damage_reduction: float = 0.0
var hit_cooldown: float = 0.0

const MELEE_DAMAGE: float = 15.0
const MELEE_RANGE: float = 75.0
const MELEE_HALF_ANGLE: float = PI * 5.0 / 12.0
const MELEE_COOLDOWN: float = 0.15
var melee_cooldown: float = 0.0

const MELEE_KNOCKBACK: float = 35.0

const DASH_COOLDOWN: float = 0.0
const DASH_DURATION: float = 0.15
const DASH_SPEED: float = 1000.0

var dash_remaining: float = 0.0
var dash_time: float = 0.0
var dash_direction: Vector2 = Vector2.ZERO

var slash_effect: float = 0.0
var slash_side: float = -1.0
var slash_direction: Vector2 = Vector2.RIGHT
var facing_angle: float = 0.0
var dash_trail: Array[Dictionary] = []

var dash_key_held: bool = false
var temporal_echoes: Array[Dictionary] = []
var echo_timer: float = 0.0

const SpellSystem = preload("res://spells.gd")
var spells
var combat_stats = preload("res://combat_stats.gd").new()

func _ready():
	position = Vector2(1600, 750)
	collision_mask = 8

	var camera = Camera2D.new()
	camera.position_smoothing_enabled = true
	camera.position_smoothing_speed = 8.0
	add_child(camera)
	camera.make_current()
	spells = SpellSystem.new()
	add_child(spells)
	spells.player = self

var emergency_invincibility: float = 0.0
var recall_ready_pulse: float = 0.0


const RECALL_PULSE_RADIUS: float = 100.0
const RECALL_PULSE_DURATION: float = 0.2

var recall_pulse_remaining: float = 0.0


func _physics_process(delta):
	if recall_pulse_remaining > 0.0:
		recall_pulse_remaining = maxf(
			0.0,
			recall_pulse_remaining - delta / Engine.time_scale
		)
		queue_redraw()

	if recall_ready_pulse > 0.0:
		recall_ready_pulse = maxf(
			0.0, recall_ready_pulse - delta / Engine.time_scale
		)
		queue_redraw()

	if emergency_invincibility > 0.0:
		emergency_invincibility = maxf(
			0.0,
			emergency_invincibility - delta / Engine.time_scale
		)
		queue_redraw()

	var aim_offset: Vector2 = get_combat_aim()

	if aim_offset.length_squared() > 0.01:
		facing_angle = aim_offset.angle()


	update_temporal_echoes(delta / Engine.time_scale)
	dash_remaining = maxf(0.0, dash_remaining - delta)
	slash_effect = maxf(0.0, slash_effect - delta)
	melee_cooldown = maxf(0.0, melee_cooldown - delta)

	var dash_pressed = Input.is_physical_key_pressed(KEY_SHIFT)

	if hp > 0 and dash_pressed and not dash_key_held:
		start_dash()

	dash_key_held = dash_pressed

	if dash_time > 0.0:
		update_dash(delta)
		return

	dash_trail.clear()
	queue_redraw()

	hit_cooldown = maxf(0.0, hit_cooldown - delta)

	var direction: Vector2 = Vector2.ZERO
	var recalling: bool = $"../Kotodama".active
	var locked: bool = not recalling

	cancel_auto_move()

	if not locked:
		var tactical_map = $"../Kotodama".get_node_or_null("TacticalMap")

		if is_instance_valid(tactical_map):
			direction = tactical_map.get_movement_direction(delta)

	else:
		var typing: bool = $"../Kotodama".active

		if Input.is_physical_key_pressed(KEY_UP):
			direction.y -= 1
		if Input.is_physical_key_pressed(KEY_DOWN):
			direction.y += 1
		if Input.is_physical_key_pressed(KEY_LEFT):
			direction.x -= 1
		if Input.is_physical_key_pressed(KEY_RIGHT):
			direction.x += 1

		if not typing:
			if Input.is_physical_key_pressed(KEY_W):
				direction.y -= 1
			if Input.is_physical_key_pressed(KEY_S):
				direction.y += 1
			if Input.is_physical_key_pressed(KEY_A):
				direction.x -= 1
			if Input.is_physical_key_pressed(KEY_D):
				direction.x += 1

	velocity = direction.normalized() * speed
	move_and_slide()


func take_damage(amount: float):
	if emergency_invincibility > 0.0:
		return

	if hit_cooldown > 0 or hp <= 0 or dash_time > 0.0:
		return

	var previous_hp: float = hp
	hp = maxf(0.0, hp - amount * (1.0 - damage_reduction))

	if $"../Kotodama".active:
		combat_stats.recall_damage += previous_hp - hp
	else:
		combat_stats.normal_damage += previous_hp - hp
	hit_cooldown = 1.0

	print("HP: %.1f/%.1f" % [hp, max_hp])

	if hp <= 0:
		print("GAME OVER")

func _draw():
	if recall_pulse_remaining > 0.0:
		var progress: float = 1.0 - (
			recall_pulse_remaining / RECALL_PULSE_DURATION
		)

		var bubble_radius: float = lerpf(
			20.0, RECALL_PULSE_RADIUS, sqrt(progress)
		)

		var opacity: float = 1.0 - progress

		draw_circle(
			Vector2.ZERO,
			bubble_radius,
			Color(0.2, 0.85, 1.0, opacity * 0.12)
		)

		draw_arc(
			Vector2.ZERO,
			bubble_radius,
			0.0,
			TAU,
			64,
			Color(0.4, 0.95, 1.0, opacity * 0.9),
			3.0,
			true
		)

	if recall_ready_pulse > 0.0:
		var progress: float = 1.0 - recall_ready_pulse / 0.8

		for i in range(2):
			draw_arc(
				Vector2.ZERO,
				25.0 + progress * 100.0 + i * 12.0,
				0.0,
				TAU,
				64,
				Color(0.2, 1.0, 0.85, 1.0 - progress),
				3.0,
				true
			)


	for echo in temporal_echoes:
		var pos: Vector2 = to_local(echo["position"])
		var opacity: float = echo["life"] / 0.6

		draw_player_triangle(
			pos,
			echo["angle"],
			Color(0.0, 0.9, 1.0, opacity * 0.4)
		)

	for i in range(dash_trail.size()):
		var local: Vector2 = to_local(dash_trail[i]["position"])
		var opacity: float = float(i + 1) / 18.0

		draw_player_triangle(
			local,
			dash_trail[i]["angle"],
			Color(0.3, 0.9, 1.0, opacity)
		)

	if slash_effect > 0.0 and emergency_invincibility <= 0.0:
		draw_melee_slash()

	draw_player_triangle(
		Vector2.ZERO,
		facing_angle,
		Color("#F16B7C") if emergency_invincibility > 0.0 else Color.CYAN
	)

	if emergency_invincibility > 0.0:
		draw_arc(
			Vector2.ZERO,
			23.0,
			0.0,
			TAU,
			48,
			Color("#F16B7C"),
			2.0,
			true
		)
	
	
	
func set_move_target(target: Vector2):
	move_target = target
	auto_moving = true

func cancel_auto_move():
	auto_moving = false	
	


const Fireball = preload("res://fireball.gd")

func cast_fireball(charge: float = 0.0):
	charge = clampf(charge, 0.0, 1.0)
	var cost: float = roundf(lerpf(5.0, 25.0, charge))

	if mp < cost or hp <= 0:
		return

	var aim = global_position.direction_to(
		get_global_mouse_position()
	)

	if aim == Vector2.ZERO:
		return

	mp -= cost
	combat_stats.use("fireball", cost)

	var fireball = Fireball.new()
	fireball.direction = aim
	fireball.damage = roundf(lerpf(25.0, 125.0, charge))
	fireball.radius = lerpf(10.0, 40.0, charge)
	fireball.hit_radius = fireball.radius + 10.0
	fireball.penetrating = charge >= 0.99
	fireball.knockback = lerpf(20.0, 150.0, charge)
	get_parent().add_child(fireball)
	fireball.global_position = global_position


func perform_melee():
	if emergency_invincibility > 0.0:
		return

	if hp <= 0 or melee_cooldown > 0.0:
		return

	var aim: Vector2 = get_combat_aim().normalized()

	if aim == Vector2.ZERO:
		return

	melee_cooldown = MELEE_COOLDOWN
	combat_stats.use("melee", 0.0)
	slash_direction = aim
	slash_effect = 0.15
	slash_side *= -1.0

	for enemy in get_tree().get_nodes_in_group("enemies"):
		if enemy.hp <= 0 or not enemy.encounter_active:
			continue

		var offset: Vector2 = enemy.global_position - global_position

		if offset.length() > MELEE_RANGE + enemy.body_size / 2.0:
			continue

		if offset.length() > 0.0:
			if absf(aim.angle_to(offset)) > MELEE_HALF_ANGLE:
				continue

		# Prevent attacks through permanent walls and locked doors.
		var query = PhysicsRayQueryParameters2D.create(
			global_position,
			enemy.global_position,
			8
		)

		if not get_world_2d().direct_space_state.intersect_ray(query).is_empty():
			continue

		enemy.apply_knockback(aim, MELEE_KNOCKBACK)
		var before: float = enemy.hp
		enemy.take_damage(MELEE_DAMAGE)
		combat_stats.hit("melee", before - enemy.hp)

	# Reflect hostile projectiles within the slash sector.
	for bullet in get_tree().get_nodes_in_group("enemy_bullets"):
		if bullet.is_queued_for_deletion():
			continue

		var offset: Vector2 = bullet.global_position - global_position

		if offset.length() > MELEE_RANGE + bullet.radius:
			continue

		if offset.length() > 0.0:
			if absf(aim.angle_to(offset)) > MELEE_HALF_ANGLE:
				continue

		var query = PhysicsRayQueryParameters2D.create(
			global_position, bullet.global_position, 8
		)
		if not get_world_2d().direct_space_state.intersect_ray(query).is_empty():
			continue

		combat_stats.block("melee")
		bullet.parry(aim)

	queue_redraw()


func start_dash():
	var free_dash: bool = get_viewport().gui_get_focus_owner() is LineEdit

	if not free_dash and mp < 1.0:
		return

	if hp <= 0:
		return

	var direction: Vector2 = Vector2.ZERO

	if $"../Kotodama".active:
		var tactical_map = $"../Kotodama".get_node_or_null("TacticalMap")

		if not is_instance_valid(tactical_map):
			return

		direction = tactical_map.get_movement_direction(0.0)

	else:
		if Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP):
			direction.y -= 1.0

		if Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN):
			direction.y += 1.0

		if Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT):
			direction.x -= 1.0

		if Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT):
			direction.x += 1.0

		if direction == Vector2.ZERO:
			direction = global_position.direction_to(get_global_mouse_position())

	if direction == Vector2.ZERO:
		return

	cancel_auto_move()

	dash_direction = direction.normalized()
	dash_remaining = DASH_COOLDOWN
	dash_time = DASH_DURATION

	combat_stats.use("dash", 0.0 if free_dash else 1.0)

	if not free_dash:
		mp -= 1.0

	dash_trail.clear()


func update_dash(delta: float):
	dash_trail.append({
		"position": global_position,
		"angle": facing_angle
	})

	if dash_trail.size() > 7:
		dash_trail.pop_front()

	var step: float = minf(delta, dash_time)

	if $"../Kotodama".active:
		var tactical_map = $"../Kotodama".get_node_or_null("TacticalMap")

		if is_instance_valid(tactical_map):
			if not tactical_map.route.is_empty():
				update_route_dash(step)
				dash_time = maxf(0.0, dash_time - step)
				velocity = Vector2.ZERO
				queue_redraw()
				return

	var collision = move_and_collide(
		dash_direction * DASH_SPEED * step
	)

	dash_time = maxf(0.0, dash_time - step)

	if collision:
		dash_time = 0.0

	velocity = Vector2.ZERO
	queue_redraw()


func update_temporal_echoes(delta: float):
	for i in range(temporal_echoes.size() - 1, -1, -1):
		temporal_echoes[i]["life"] -= delta

		if temporal_echoes[i]["life"] <= 0.0:
			temporal_echoes.remove_at(i)

	if Engine.time_scale < 1.0 and hp > 0:
		echo_timer -= delta

		if echo_timer <= 0.0 and velocity.length() > 1.0:
			temporal_echoes.append({
				"position": global_position,
				"angle": facing_angle,
				"life": 0.6
			})

			echo_timer = 0.075
	else:
		echo_timer = 0.0

	queue_redraw()


func draw_melee_slash():
	var progress: float = clampf(
		1.0 - slash_effect / 0.15, 0.0, 1.0
	)
	var eased: float = smoothstep(0.0, 1.0, progress)
	var opacity: float = pow(1.0 - progress, 0.5)

	var angle: float = slash_direction.angle()
	angle += lerpf(-MELEE_HALF_ANGLE, MELEE_HALF_ANGLE, eased) * slash_side

	var sweep: float = 1.65
	var points = PackedVector2Array()

	for i in range(33):
		var t: float = float(i) / 32.0
		var theta: float = angle - t * sweep * slash_side
		var outer: float = MELEE_RANGE - 12.0 * t
		points.append(Vector2.from_angle(theta) * outer)

	for i in range(32, -1, -1):
		var t: float = float(i) / 32.0
		var theta: float = angle - t * sweep * slash_side
		var outer: float = MELEE_RANGE - 12.0 * t
		var thickness: float = 30.0 * sin(PI * t)
		points.append(
			Vector2.from_angle(theta) * (outer - thickness)
		)

	draw_colored_polygon(
		points,
		Color(0.85, 0.95, 1.0, opacity * 0.95)
	)

	draw_arc(
		Vector2.ZERO,
		MELEE_RANGE - 2.0,
		angle - 0.35,
		angle + 0.35,
		16,
		Color(1.0, 1.0, 1.0, opacity),
		5.0,
		true
	)


func draw_player_triangle(
	center: Vector2,
	angle: float,
	tint: Color
):
	var points = PackedVector2Array([
		center + Vector2(14, 0).rotated(angle),
		center + Vector2(-8, -10).rotated(angle),
		center + Vector2(-8, 10).rotated(angle)
	])

	draw_colored_polygon(points, tint)


func update_route_dash(step: float):
	var tactical_map = $"../Kotodama".get_node_or_null("TacticalMap")

	if not is_instance_valid(tactical_map):
		dash_time = 0.0
		return


	var remaining: float = DASH_SPEED * step

	while remaining > 0.01 and not tactical_map.route.is_empty():
		var target: Vector2 = tactical_map.route[0]
		var offset: Vector2 = target - global_position
		var distance: float = offset.length()

		if distance <= 0.5:
			tactical_map.route.remove_at(0)
			continue

		var travel: float = minf(remaining, distance)
		dash_direction = offset.normalized()

		var collision = move_and_collide(dash_direction * travel)

		if collision:
			dash_time = 0.0
			return

		remaining -= travel

		if travel >= distance - 0.01:
			tactical_map.route.remove_at(0)

	if tactical_map.route.is_empty():
		dash_time = 0.0


func get_combat_aim() -> Vector2:
	if $"../Kotodama".active:
		var nearest_enemy = null
		var nearest_distance: float = INF

		for enemy in get_tree().get_nodes_in_group("enemies"):
			if enemy.hp <= 0 or not enemy.encounter_active:
				continue

			if enemy.is_queued_for_deletion():
				continue

			var offset: Vector2 = enemy.global_position - global_position

			if enemy.enemy_type == "boss":
				return offset

			var distance: float = offset.length_squared()

			if distance < nearest_distance:
				nearest_distance = distance
				nearest_enemy = enemy

		if is_instance_valid(nearest_enemy):
			return nearest_enemy.global_position - global_position

	return get_global_mouse_position() - global_position


func trigger_recall_pulse():
	if hp <= 0:
		return

	recall_pulse_remaining = RECALL_PULSE_DURATION
	queue_redraw()

	if not get_parent().in_combat:
		return

	for bullet in get_tree().get_nodes_in_group("enemy_bullets"):
		if bullet.is_queued_for_deletion():
			continue

		if global_position.distance_to(bullet.global_position) > RECALL_PULSE_RADIUS + bullet.radius:
			continue

		var query = PhysicsRayQueryParameters2D.create(
			global_position,
			bullet.global_position,
			8
		)

		if not get_world_2d().direct_space_state.intersect_ray(query).is_empty():
			continue

		bullet.emergency_reflect(
			bullet.global_position,
			"recall_pulse"
		)

		bullet.queue_free()
