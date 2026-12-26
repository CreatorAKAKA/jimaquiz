extends Node2D

var player: CharacterBody2D

const SPELL_DATA = {
	"fireball": {
		"name": "Fireball",
		"cost": 5.0,
		"cooldown": 0.0
	},
	"freeze": {
		"name": "Freeze",
		"cost": 25.0,
		"cooldown": 0.0
	},
	"barrier": {
		"name": "Barrier",
		"cost": 15.0,
		"cooldown": 0.0
	},
	"heal": {
		"name": "Heal",
		"cost": 20.0,
		"cooldown": 0.0
	},

	"magic_shot": {
		"name": "Magic Shot",
		"cost": 1.0,
		"cooldown": 0.0
	},
	"auto_melee": {
		"name": "Orbit Blade",
		"cost": 1.0,
		"cooldown": 0.0
	},
	"teleport": {
		"name": "Teleport",
		"cost": 25.0,
		"cooldown": 0.0
	}
}

var slots: Array[String] = [
	"fireball", "freeze", "barrier", "heal", "teleport", "magic_shot", "auto_melee"
]

var cooldowns: Dictionary = {}
var quick_slot: int = 0
var shift_pending: bool = false
var frost_effect: float = 0.0
var charging_fireball: bool = false
var charge_time: float = 0.0

var charge_key: int = 0

const MagicShot = preload("res://magic_shot.gd")
var magic_shot_active: bool = false
var magic_shot_key: int = 0
var magic_shot_timer: float = 0.0

var orbit_count: int = 0
var auto_melee_active: bool = false
var auto_melee_timer: float = 0.0
const AUTO_MELEE_INTERVAL: float = 2.0

const MAX_CHARGE_TIME: float = 0.8
var teleport_pending: bool = false
var barrier_pending: bool = false
const BARRIER_RANGE: float = 90.0
const Barrier = preload("res://barrier.gd")

const FREEZE_RADIUS: float = 200.0
const FREEZE_DURATION: float = 3.0


func _process(delta):
	update_magic_shot(delta)
	update_auto_melee(delta)

	# Passive MP recovery.
	if player.hp > 0 and player.mp < 50.0:
		player.mp = minf(
			50.0,
			player.mp + delta / Engine.time_scale
		)

	if charging_fireball:
		if not (
			Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)
			if charge_key == -1
			else Input.is_physical_key_pressed(charge_key)
		):
			cancel_fireball_charge()
		else:
			charge_time = minf(
				MAX_CHARGE_TIME, charge_time + delta
			)
	queue_redraw()
	for spell in cooldowns.keys():
		cooldowns[spell] = maxf(
			0.0, cooldowns[spell] - delta
		)

	if frost_effect > 0.0:
		frost_effect = maxf(0.0, frost_effect - delta)
		queue_redraw()

func cast_slot(index: int):
	if player.hp <= 0:
		return

	if index < 0 or index >= slots.size():
		return

	var spell: String = slots[index]

	if spell == "auto_melee":
		toggle_auto_melee()
		return

	if not SPELL_DATA.has(spell):
		return

	var data: Dictionary = SPELL_DATA[spell]

	if cooldowns.get(spell, 0.0) > 0.0:
		return

	if player.mp < data["cost"]:
		return

	cancel_targeting()
	match spell:
		"fireball":
			player.cast_fireball()

		"freeze":
			player.mp -= data["cost"]
			player.combat_stats.use("freeze", data["cost"])
			cast_freeze()

		"barrier":
			barrier_pending = true
			execute_barrier()
			return

		"heal":
			if player.hp >= player.max_hp:
				return
			player.mp -= data["cost"]
			player.combat_stats.use("heal", data["cost"])
			var before: float = player.hp
			player.hp = minf(player.max_hp, player.hp + 20.0)
			player.combat_stats.healing += player.hp - before
			print("HEAL! HP: ", player.hp)

		"teleport":
			teleport_pending = true
			print("Teleport ready: click destination")
			return

	cooldowns[spell] = data["cooldown"]

func cast_freeze():
	var frozen: int = 0

	for enemy in get_tree().get_nodes_in_group("enemies"):
		if enemy.hp <= 0 or not enemy.encounter_active:
			continue

		if player.global_position.distance_to(
			enemy.global_position
		) <= FREEZE_RADIUS:
			enemy.apply_freeze(FREEZE_DURATION)
			frozen += 1

	frost_effect = 0.5
	queue_redraw()

	player.combat_stats.frozen_enemies += frozen
	print("FREEZE! Enemies frozen: ", frozen)

func _draw():
	draw_orbit_blade()
	draw_charge_preview()
	draw_target_preview()
	if frost_effect <= 0.0:
		return

	var progress: float = 1.0 - frost_effect / 0.5
	var radius: float = maxf(1.0, FREEZE_RADIUS * progress)
	var color = Color(0.5, 0.85, 1.0, frost_effect / 0.5)

	draw_circle(
		Vector2.ZERO,
		radius,
		Color(0.4, 0.8, 1.0, 0.08)
	)

	draw_arc(
		Vector2.ZERO,
		radius,
		0.0,
		TAU,
		64,
		color,
		4.0,
		true
	)

func cast_barrier() -> bool:
	var aim: Vector2 = player.global_position.direction_to(
		player.get_global_mouse_position()
	)

	if aim == Vector2.ZERO:
		return false

	var wall = Barrier.new()
	player.get_parent().add_child(wall)
	wall.global_position = to_global(barrier_target())
	wall.rotation = aim.angle() + PI / 2.0
	print("BARRIER!")
	return true

func cast_slow():
	for enemy in get_tree().get_nodes_in_group("enemies"):
		if enemy.hp > 0 and enemy.encounter_active:
			enemy.apply_slow(5.0)

	print("SLOW!")

func execute_teleport():
	if not teleport_pending:
		return

	teleport_pending = false

	if player.mp < 25.0 or player.hp <= 0:
		return

	var target: Vector2 = teleport_target()

	var arena = player.get_parent()

	if arena.in_combat:
		if arena.dungeon.room_at(target) != arena.active_room:
			return

	if not player.get_parent().dungeon.is_walkable(target):
		return

	var query = PhysicsRayQueryParameters2D.create(
		player.global_position, target, 8
	)

	if not get_world_2d().direct_space_state.intersect_ray(query).is_empty():
		return

	player.cancel_auto_move()
	player.velocity = Vector2.ZERO
	player.global_position = target
	player.mp -= 25.0
	player.combat_stats.use("teleport", 25.0)

	print("TELEPORT!")

func cancel_targeting():
	teleport_pending = false
	barrier_pending = false
	queue_redraw()

func execute_barrier():
	if not barrier_pending:
		return

	if player.mp < 15.0 or player.hp <= 0:
		cancel_targeting()
		return

	if cast_barrier():
		player.mp -= 15.0
		player.combat_stats.use("barrier", 15.0)
		cancel_targeting()

func teleport_target() -> Vector2:
	return player.get_global_mouse_position()

func barrier_target() -> Vector2:
	return get_local_mouse_position().normalized() * BARRIER_RANGE

func draw_target_preview():
	if barrier_pending:
		var target: Vector2 = barrier_target()
		var angle: float = target.angle() + PI / 2.0

		draw_arc(
			Vector2.ZERO,
			BARRIER_RANGE,
			0.0,
			TAU,
			96,
			Color(1.0, 1.0, 1.0, 0.2),
			1.5,
			true
		)

		draw_set_transform(target, angle)

		draw_rect(
			Rect2(-80, -9, 160, 18),
			Color(0.75, 0.55, 0.3, 0.35)
		)

		draw_rect(
			Rect2(-80, -9, 160, 18),
			Color(1.0, 0.85, 0.5, 0.8),
			false,
			2.0
		)

		draw_set_transform(Vector2.ZERO)

	elif teleport_pending:
		var target: Vector2 = to_local(teleport_target())

		draw_dashed_line(
			Vector2.ZERO,
			target,
			Color(0.69, 0.52, 0.96, 0.3),
			1.5,
			8.0
		)

		draw_rect(
			Rect2(target - Vector2(10, 10), Vector2(20, 20)),
			Color(0.69, 0.52, 0.96, 0.35)
		)

		draw_rect(
			Rect2(target - Vector2(10, 10), Vector2(20, 20)),
			Color(0.69, 0.52, 0.96, 0.8),
			false,
			2.0
		)

		draw_arc(
			target,
			22.0,
			0.0,
			TAU,
			48,
			Color(0.69, 0.52, 0.96, 0.5),
			1.5,
			true
		)

func start_fireball_charge(key: int):
	if charging_fireball:
		return

	if player.mp < 5.0 or player.hp <= 0:
		return

	cancel_targeting()
	charging_fireball = true
	charge_time = 0.0
	charge_key = key

func get_charge_ratio() -> float:
	var affordable: float = clampf(
		(player.mp - 5.0) / 20.0, 0.0, 1.0
	)
	return minf(charge_time / MAX_CHARGE_TIME, affordable)

func release_fireball(key: int):
	if not charging_fireball or key != charge_key:
		return

	var charge: float = get_charge_ratio()

	if charge_time < 0.15:
		charge = 0.0

	cancel_fireball_charge()
	player.cast_fireball(charge)

func cancel_fireball_charge():
	charging_fireball = false
	charge_time = 0.0
	charge_key = 0
	queue_redraw()

func draw_charge_preview():
	if not charging_fireball:
		return

	var charge: float = get_charge_ratio()
	var t: float = Time.get_ticks_msec() / 1000.0
	var radius: float = lerpf(10.0, 40.0, charge)
	var aim: Vector2 = get_local_mouse_position().normalized()
	var center: Vector2 = aim * (radius + 20.0)

	# Increasing instability
	var intensity: float = pow(charge, 1.5)
	var shake: float = intensity * 6.0

	center += Vector2(
		sin(t * 91.0) * shake,
		cos(t * 117.0) * shake
	)

	# Rapid pulsation
	radius *= 1.0 + sin(t * 32.0) * intensity * 0.12

	# Layered glow
	for i in range(4, 0, -1):
		draw_circle(
			center,
			radius + i * 5.0,
			Color(1.0, 0.25, 0.0, 0.035 * charge)
		)

	draw_circle(center, radius, Color.ORANGE_RED)
	draw_circle(center, radius * 0.7, Color.ORANGE)
	draw_circle(center, radius * 0.4, Color.YELLOW)
	draw_circle(center, radius * 0.18, Color.WHITE)

	# Orbiting embers
	for i in range(12):
		var angle: float = i * TAU / 12.0
		angle += t * (3.0 + charge * 12.0)

		var orbit: float = radius + 10.0
		orbit += sin(t * 14.0 + i) * 6.0

		var ember: Vector2 = center + Vector2.from_angle(angle) * orbit

		draw_circle(
			ember,
			(1.0 + charge * 2.5),
			Color(1.0, 0.65, 0.15, charge)
		)

	# Charge indicator
	draw_arc(
		center, radius + 8.0,
		-PI / 2.0, -PI / 2.0 + TAU * charge,
		64, Color.GOLD, 2.0, true
	)

	# Maximum charge: unstable energy ring
	if charge >= 0.99:
		var points = PackedVector2Array()

		for i in range(65):
			var angle: float = i * TAU / 64.0
			var distortion: float = sin(angle * 9.0 + t * 25.0) * 5.0
			points.append(
				center + Vector2.from_angle(angle) *
				(radius + 15.0 + distortion)
			)

		draw_polyline(points, Color.GOLD, 2.0, true)


func start_magic_shot(key: int):
	if magic_shot_active:
		stop_magic_shot(magic_shot_key)
		return

	if player.hp <= 0 or player.mp < 1.0:
		return

	cancel_targeting()

	magic_shot_active = true
	magic_shot_key = key
	magic_shot_timer = 1.0 / 2.4
	fire_magic_shot()


func stop_magic_shot(_key: int):
	magic_shot_active = false
	magic_shot_key = 0


func update_magic_shot(delta: float):
	if not magic_shot_active:
		return

	if player.hp <= 0 or player.mp < 1.0:
		stop_magic_shot(magic_shot_key)
		return

	magic_shot_timer -= delta

	if magic_shot_timer <= 0.0:
		fire_magic_shot()
		magic_shot_timer += 1.0 / 2.4


func fire_magic_shot():
	if player.mp < 1.0 or player.hp <= 0:
		return

	var aim: Vector2 = player.global_position.direction_to(
		player.get_global_mouse_position()
	)

	if aim == Vector2.ZERO:
		return

	player.mp -= 1.0
	player.combat_stats.use("magic_shot", 1.0)

	var shot = MagicShot.new()
	shot.stat_key = "magic_shot"
	shot.direction = aim
	shot.speed = 1200.0
	shot.damage = 7.5
	shot.radius = 6.0
	shot.knockback = 5.0
	shot.lifetime = 3.0

	player.get_parent().add_child(shot)
	shot.global_position = player.global_position


const ORBIT_RADIUS: float = 65.0
const ORBIT_HIT_RADIUS: float = 12.0

var orbit_angle: float = 0.0
var orbit_hits: Dictionary = {}


func toggle_auto_melee():
	if player.emergency_invincibility > 0.0:
		return

	var next_count: int = (orbit_count + 1) % 4

	if next_count > orbit_count:
		if player.hp <= 0 or player.mp < 1.0:
			return

		player.mp -= 1.0
		player.combat_stats.use("orbit", 1.0)

		if orbit_count == 0 and auto_melee_timer <= 0.0:
			auto_melee_timer = AUTO_MELEE_INTERVAL
			orbit_hits.clear()

	orbit_count = next_count
	auto_melee_active = orbit_count > 0
	queue_redraw()


func update_auto_melee(delta: float):
	if player.emergency_invincibility > 0.0:
		queue_redraw()
		return

	auto_melee_timer = maxf(
		0.0, auto_melee_timer - delta
	)

	if not auto_melee_active:
		return

	if player.hp <= 0:
		orbit_count = 0
		auto_melee_active = false
		queue_redraw()
		return

	if auto_melee_timer <= 0.0:
		orbit_count = mini(orbit_count, int(player.mp))

		if orbit_count <= 0:
			auto_melee_active = false
			queue_redraw()
			return

		player.mp -= float(orbit_count)
		player.combat_stats.use(
			"orbit", float(orbit_count), orbit_count
		)
		auto_melee_timer = AUTO_MELEE_INTERVAL
		orbit_hits.clear()

	player.combat_stats.orbit_seconds[orbit_count] += delta / Engine.time_scale

	var old_angle: float = orbit_angle
	orbit_angle += TAU * delta / AUTO_MELEE_INTERVAL

	var steps: int = maxi(
		1, ceili((orbit_angle - old_angle) * ORBIT_RADIUS / 6.0)
	)

	for blade in range(orbit_count):
		var offset: float = TAU * blade / orbit_count

		for i in range(1, steps + 1):
			var angle: float = lerpf(
				old_angle, orbit_angle, float(i) / steps
			)
			check_orbit_collision(angle + offset, blade)

	orbit_angle = fposmod(orbit_angle, TAU)
	queue_redraw()


func check_orbit_collision(angle: float, blade: int):
	var center: Vector2 = player.global_position + (
		Vector2.from_angle(angle) * ORBIT_RADIUS
	)

	for bullet in get_tree().get_nodes_in_group("enemy_bullets"):
		if bullet.is_queued_for_deletion():
			continue

		if center.distance_to(bullet.global_position) <= ORBIT_HIT_RADIUS + bullet.radius:
			player.combat_stats.block("orbit")
			bullet.queue_free()

	for enemy in get_tree().get_nodes_in_group("enemies"):
		if enemy.hp <= 0 or not enemy.encounter_active:
			continue

		var id: String = "%d:%d" % [enemy.get_instance_id(), blade]

		if orbit_hits.has(id):
			continue

		if center.distance_to(enemy.global_position) > ORBIT_HIT_RADIUS + enemy.body_size / 2.0:
			continue

		var query = PhysicsRayQueryParameters2D.create(
			player.global_position, enemy.global_position, 8
		)

		if not get_world_2d().direct_space_state.intersect_ray(query).is_empty():
			continue

		orbit_hits[id] = true
		var before: float = enemy.hp
		enemy.take_damage(15.0)
		player.combat_stats.hit("orbit", before - enemy.hp)


func draw_orbit_blade():
	if player.emergency_invincibility > 0.0:
		return

	if not auto_melee_active:
		return

	for blade in range(orbit_count):
		var angle: float = orbit_angle + TAU * blade / orbit_count
		draw_single_orbit(angle)


func draw_single_orbit(angle: float):
	var center: Vector2 = Vector2.from_angle(angle) * ORBIT_RADIUS

	for i in range(16):
		var trail_angle: float = angle - i * 0.055
		var pos: Vector2 = Vector2.from_angle(trail_angle) * ORBIT_RADIUS
		var strength: float = 1.0 - float(i) / 16.0

		draw_circle(
			pos, 8.0 * strength,
			Color(1.0, 0.75, 0.15, strength * 0.25)
		)

	draw_circle(center, 19.0, Color(1.0, 0.8, 0.1, 0.08))
	draw_circle(center, 15.0, Color(1.0, 0.8, 0.1, 0.18))
	draw_circle(center, 12.0, Color.GOLD)
	draw_circle(center, 7.0, Color.LIGHT_YELLOW)
	draw_circle(center, 3.0, Color.WHITE)


func stop_toggle_spells():
	stop_magic_shot(magic_shot_key)

	orbit_count = 0
	auto_melee_active = false
	auto_melee_timer = 0.0
	orbit_hits.clear()

	queue_redraw()
