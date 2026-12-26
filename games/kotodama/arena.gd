extends Node2D

@onready var player = $Player
@onready var kotodama = $Kotodama

var battle_time: float = 0.0
var initial_enemies: int = 0
var enemies_defeated: int = 0
const EnemyScript = preload("res://enemy.gd")
var battle_finished: bool = false

const Dungeon = preload("res://dungeon.gd")
var dungeon
var in_combat: bool = false
var active_room: String = ""
var cleared_rooms: Dictionary = {}
var encounters: Dictionary = {}

var boss_layer: CanvasLayer
var boss_container: VBoxContainer
var boss_label: Label
var boss_bar: ProgressBar

const USE_MIRROR_BOSS: bool = true
const USE_KALEIDOSCOPE_BOSS: bool = true

const MirrorBoss = preload("res://mirror_boss.gd")
const KaleidoscopeBoss = preload("res://kaleidoscope_boss.gd")

func _enter_tree():
	if USE_KALEIDOSCOPE_BOSS:
		var guardian = get_node("Guardian")
		guardian.set_script(KaleidoscopeBoss)
		guardian.max_hp = 10000.0
		guardian.speed = 85.0
		guardian.body_size = 80.0
		guardian.contact_damage = 25.0
		guardian.knockback_resistance = 1.0
		guardian.body_color = Color("#C49AFF")
		guardian.enemy_type = "boss"

	elif USE_MIRROR_BOSS:
		var guardian = get_node("Guardian")
		guardian.set_script(MirrorBoss)
		guardian.max_hp = 3500.0
		guardian.speed = 90.0
		guardian.body_size = 80.0
		guardian.contact_damage = 25.0
		guardian.knockback_resistance = 1.0
		guardian.body_color = Color("#70CFFF")
		guardian.enemy_type = "boss"

func _ready():
	dungeon = Dungeon.new()
	add_child(dungeon)
	initial_enemies = get_tree().get_nodes_in_group("enemies").size()

	for enemy in get_tree().get_nodes_in_group("enemies"):
		var room: String = dungeon.room_at(enemy.global_position)

		if not encounters.has(room):
			encounters[room] = []

		encounters[room].append(enemy)
		enemy.set_encounter_active(false)

	create_boss_hud()

func _process(delta):
	update_boss_hud()
	if battle_finished:
		return

	battle_time += delta

	if player.hp <= 0:
		end_battle(false)
	else:
		update_encounter()

		var boss = get_node_or_null("Guardian")

		if not is_instance_valid(boss) or boss.hp <= 0:
			end_battle(true)

func end_battle(victory: bool):
	battle_finished = true
	kotodama.finish_combo()
	show_results(victory)
	get_tree().paused = true

func show_results(victory: bool):
	var layer = CanvasLayer.new()
	layer.layer = 100
	layer.process_mode = Node.PROCESS_MODE_ALWAYS
	add_child(layer)

	var background = ColorRect.new()
	layer.add_child(background)
	background.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	background.color = Color(0.05, 0.06, 0.09, 0.96)

	var margin = MarginContainer.new()
	background.add_child(margin)
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	for side in ["left", "right", "top", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, 30)

	var content = VBoxContainer.new()
	margin.add_child(content)
	content.add_theme_constant_override("separation", 10)

	var heading = Label.new()
	heading.text = "VICTORY!" if victory else "DEFEAT"
	heading.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	heading.add_theme_font_size_override("font_size", 36)
	heading.modulate = Color.GOLD if victory else Color.SALMON
	content.add_child(heading)

	var correct: int = 0
	var skipped: int = 0
	var total_time: float = 0.0

	for result in kotodama.recall_results:
		if result["success"]:
			correct += 1
			total_time += result["elapsed"]
		else:
			skipped += 1

	var attempts: int = correct + skipped
	var accuracy: float = 0.0
	var average: float = 0.0

	if attempts > 0:
		accuracy = 100.0 * correct / attempts

	if correct > 0:
		average = total_time / correct

	var defeated: int = enemies_defeated

	var stats = Label.new()
	stats.text = (
		"Time: %.1fs    |    HP: %.1f / %.0f\n"
		+ "Enemies defeated: %d / %d    |    Highest combo: x%d\n"
		+ "Correct: %d    |    Skipped: %d    |    Accuracy: %.1f%%\n"
		+ "MP generated: %.0f    |    Average recall: %.2fs\n"
		+ "Unused flashcards: %d"
	) % [
		battle_time, player.hp, player.max_hp,
		defeated, initial_enemies, kotodama.highest_combo,
		correct, skipped, accuracy,
		kotodama.total_mp_generated, average,
		kotodama.word_queue.size()
	]

	stats.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	stats.add_theme_font_size_override("font_size", 18)
	content.add_child(stats)

	content.add_child(HSeparator.new())

	var review_heading = Label.new()
	review_heading.text = "Combat & Vocabulary Review"
	review_heading.add_theme_font_size_override("font_size", 22)
	content.add_child(review_heading)

	var scroll = ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	content.add_child(scroll)

	var results = VBoxContainer.new()
	results.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(results)

	add_combat_statistics(results)

	for result in kotodama.recall_results:
		var entry = Label.new()
		entry.text = "%s  (%s)    |    %.2fs    |    %s" % [
			result["word"],
			result["reading"],
			result["elapsed"],
			result["rating"]
		]

		if not result["success"]:
			entry.modulate = Color.SALMON
		elif result["rating"] == "Easy":
			entry.modulate = Color.PALE_GREEN
		else:
			entry.modulate = Color.LIGHT_SKY_BLUE

		results.add_child(entry)

	var restart = Button.new()
	restart.text = "Play Again"
	restart.custom_minimum_size = Vector2(0, 45)
	restart.pressed.connect(restart_battle)
	content.add_child(restart)

func restart_battle():
	get_tree().paused = false
	get_tree().reload_current_scene()


func update_encounter():
	if in_combat:
		for enemy in encounters[active_room]:
			if is_instance_valid(enemy) and enemy.hp > 0:
				return

		print("ROOM CLEARED: ", active_room)
		cleared_rooms[active_room] = true
		in_combat = false
		active_room = ""
		dungeon.unlock_doors()

		for bullet in get_tree().get_nodes_in_group("enemy_bullets"):
			bullet.queue_free()

		player.spells.stop_toggle_spells()
		kotodama.on_combat_ended()
		return

	var room: String = dungeon.room_at(player.global_position)

	if not encounters.has(room) or cleared_rooms.has(room):
		return

	var bounds = Rect2(dungeon.ROOMS[room]).grow(-35.0)

	if not bounds.has_point(player.global_position):
		return

	active_room = room
	in_combat = true
	dungeon.lock_doors(room)

	for enemy in encounters[room]:
		if is_instance_valid(enemy):
			enemy.set_encounter_active(true)

	print("COMBAT STARTED: ", room)


func spawn_enemy(kind: String, origin: Vector2):
	if not in_combat:
		return null

	var size: float = 14.0 if kind == "mini" else 16.0
	var spawn_position: Vector2 = origin
	var found: bool = false

	var shape = RectangleShape2D.new()
	shape.size = Vector2(size, size)

	var query = PhysicsShapeQueryParameters2D.new()
	query.shape = shape
	query.collision_mask = 14

	for distance in [40.0, 65.0, 90.0, 120.0]:
		for i in range(12):
			var angle: float = i * TAU / 12.0
			var candidate: Vector2 = origin + Vector2.from_angle(angle) * distance

			if dungeon.room_at(candidate) != active_room:
				continue

			if not dungeon.is_walkable(candidate):
				continue

			if candidate.distance_to(player.global_position) < 35.0:
				continue

			query.transform = Transform2D(0.0, candidate)

			if not get_world_2d().direct_space_state.intersect_shape(query, 1).is_empty():
				continue

			var occupied: bool = false

			for existing in get_tree().get_nodes_in_group("enemies"):
				if existing.hp <= 0 or not existing.encounter_active:
					continue

				if candidate.distance_to(existing.global_position) < (size + existing.body_size) / 2.0 + 5.0:
					occupied = true
					break

			if occupied:
				continue

			found = true
			spawn_position = candidate
			break

		if found:
			break

	if not found:
		return null

	var enemy = CharacterBody2D.new()
	enemy.set_script(EnemyScript)
	enemy.enemy_type = kind
	enemy.body_size = size
	enemy.max_hp = 40.0 if kind == "mini" else 50.0
	enemy.speed = 200.0 if kind == "mini" else 120.0
	enemy.contact_damage = 5.0
	enemy.body_color = Color("#f3a6d2") if kind == "mini" else Color("#c96969")

	var collider = CollisionShape2D.new()
	collider.name = "CollisionShape2D"
	collider.shape = shape
	enemy.add_child(collider)

	enemy.position = spawn_position
	add_child(enemy)

	enemy.set_encounter_active(true)
	encounters[active_room].append(enemy)

	initial_enemies += 1

	print("SPAWNED: ", kind)

	return enemy


func create_boss_hud():
	boss_layer = CanvasLayer.new()
	boss_layer.layer = 5
	add_child(boss_layer)

	boss_container = VBoxContainer.new()
	boss_container.mouse_filter = Control.MOUSE_FILTER_IGNORE
	boss_layer.add_child(boss_container)

	boss_label = Label.new()
	boss_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	boss_label.add_theme_font_size_override("font_size", 22)
	boss_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	boss_container.add_child(boss_label)

	boss_bar = ProgressBar.new()
	boss_bar.custom_minimum_size = Vector2(500, 22)
	boss_bar.show_percentage = false
	boss_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE

	var fill = StyleBoxFlat.new()
	fill.bg_color = Color(0.8, 0.15, 0.22)
	boss_bar.add_theme_stylebox_override("fill", fill)

	boss_container.add_child(boss_bar)
	boss_container.hide()


func update_boss_hud():
	if not is_instance_valid(boss_container):
		return

	var guardian = get_node_or_null("Guardian")

	if not is_instance_valid(guardian) or active_room != "Boss" or guardian.hp <= 0:
		boss_container.hide()
		return

	boss_container.show()

	var screen = get_viewport().get_visible_rect().size

	boss_container.position = Vector2(
		(screen.x - 500.0) / 2.0,
		20.0
	)

	boss_label.text = ("%s — PHASE %d | %.0f / %.0f") % [
		"万華鏡" if USE_KALEIDOSCOPE_BOSS else ("鏡魔" if USE_MIRROR_BOSS else "門番"),
		guardian.boss_phase,
		guardian.hp,
		guardian.max_hp
	]

	boss_bar.max_value = guardian.max_hp
	boss_bar.value = guardian.hp


func add_combat_statistics(container: VBoxContainer):
	var tracker = player.combat_stats

	var heading = Label.new()
	heading.text = "COMBAT STATISTICS"
	heading.add_theme_font_size_override("font_size", 22)
	heading.modulate = Color.GOLD
	container.add_child(heading)

	var table = GridContainer.new()
	table.columns = 5
	table.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	table.add_theme_constant_override("h_separation", 20)
	table.add_theme_constant_override("v_separation", 6)
	container.add_child(table)

	for title in ["Weapon", "Uses", "MP", "Damage", "Blocked"]:
		var label = Label.new()
		label.text = title
		label.modulate = Color.LIGHT_SKY_BLUE
		table.add_child(label)

	for key in tracker.NAMES:
		var record: Dictionary = tracker.records[key]

		for value in [
			tracker.NAMES[key],
			str(record["uses"]),
			"%.0f" % record["mp"],
			"%.1f" % record["damage"],
			str(record["bullets"])
		]:
			var label = Label.new()
			label.text = value

			if key == "orbit":
				label.modulate = Color.GOLD

			table.add_child(label)

	var details = Label.new()
	details.text = (
		"HP restored: %.1f\n"
		+ "Enemies frozen: %d\n"
		+ "Damage taken (normal): %.1f\n"
		+ "Damage taken (recall): %.1f\n"
		+ "1 blade active: %.1fs\n"
		+ "2 blades active: %.1fs\n"
		+ "3 blades active: %.1fs"
	) % [
		tracker.healing,
		tracker.frozen_enemies,
		tracker.normal_damage,
		tracker.recall_damage,
		tracker.orbit_seconds[1],
		tracker.orbit_seconds[2],
		tracker.orbit_seconds[3]
	]

	container.add_child(details)
	container.add_child(HSeparator.new())

	var review = Label.new()
	review.text = "VOCABULARY REVIEW"
	review.add_theme_font_size_override("font_size", 22)
	container.add_child(review)
