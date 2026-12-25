extends CanvasLayer

@onready var player = $"../Player"

var combat_label: Label
var recall_status: Label
var boss_indicator: Node2D
var melee_label: Label
var dash_label: Label
var hp_bar: ProgressBar
var mp_bar: ProgressBar
var hp_label: Label
var mp_label: Label
var spell_labels: Array[Label] = []
var hotbar: HBoxContainer
var spell_panels: Array[PanelContainer] = []
var spell_styles: Array[StyleBoxFlat] = []

func _ready():

	boss_indicator = preload("res://boss_indicator.gd").new()
	add_child(boss_indicator)
	process_mode = Node.PROCESS_MODE_ALWAYS

	hp_bar = create_bar(Vector2(20, 20), Color.CRIMSON)
	mp_bar = create_bar(Vector2(20, 50), Color.DODGER_BLUE)

	hp_label = create_label(hp_bar)
	mp_label = create_label(mp_bar)
	create_hotbar()

	combat_label = Label.new()
	combat_label.position = Vector2(20, 110)
	combat_label.add_theme_font_size_override("font_size", 18)
	combat_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(combat_label)

	melee_label = Label.new()
	melee_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(melee_label)

	dash_label = Label.new()
	dash_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(dash_label)

	recall_status = Label.new()
	recall_status.mouse_filter = Control.MOUSE_FILTER_IGNORE
	recall_status.add_theme_font_size_override("font_size", 18)
	add_child(recall_status)

func create_bar(pos: Vector2, color: Color) -> ProgressBar:
	var bar = ProgressBar.new()
	bar.position = pos
	bar.size = Vector2(250, 24)
	bar.show_percentage = false
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE

	var fill = StyleBoxFlat.new()
	fill.bg_color = color
	bar.add_theme_stylebox_override("fill", fill)

	add_child(bar)
	return bar

func create_label(bar: ProgressBar) -> Label:
	var label = Label.new()
	bar.add_child(label)
	label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.add_theme_font_size_override("font_size", 16)
	label.add_theme_constant_override("outline_size", 4)
	label.add_theme_color_override("font_outline_color", Color.BLACK)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label

func _process(_delta):
	hp_bar.max_value = player.max_hp
	hp_bar.value = player.hp
	mp_bar.max_value = player.max_mp
	mp_bar.value = player.mp

	hp_label.text = "HP %.1f / %.0f" % [player.hp, player.max_hp]
	mp_label.text = "MP %.0f / %.0f" % [player.mp, player.max_mp]
	update_hotbar()
	update_basic_abilities()
	update_recall_status()

	var arena = player.get_parent()

	if arena.in_combat:
		combat_label.text = "COMBAT | Combos enabled"
		combat_label.modulate = Color.SALMON
	else:
		combat_label.text = "Exploration | 5s recall limit"
		combat_label.modulate = Color.PALE_GREEN

func create_hotbar():
	hotbar = HBoxContainer.new()
	add_child(hotbar)
	hotbar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hotbar.add_theme_constant_override("separation", 5)

	for i in range(7):
		var slot = PanelContainer.new()
		slot.custom_minimum_size = Vector2(85, 70)
		slot.mouse_filter = Control.MOUSE_FILTER_IGNORE

		var style = StyleBoxFlat.new()
		style.bg_color = Color(0.12, 0.15, 0.2, 0.35)
		style.set_corner_radius_all(6)
		style.set_border_width_all(1)
		style.border_color = Color(0.4, 0.45, 0.55)
		slot.add_theme_stylebox_override("panel", style)

		hotbar.add_child(slot)
		spell_panels.append(slot)
		spell_styles.append(style)

		var label = Label.new()
		label.add_theme_font_size_override("font_size", 12)
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		label.mouse_filter = Control.MOUSE_FILTER_IGNORE
		slot.add_child(label)
		spell_labels.append(label)

func update_hotbar():
	if not is_instance_valid(player.spells):
		return

	var screen = get_viewport().get_visible_rect().size

	hotbar.position = Vector2(
		(screen.x - hotbar.size.x) / 2.0,
		screen.y - hotbar.size.y - 20.0
	)

	for i in range(7):
		var spell: String = player.spells.slots[i]
		var label: Label = spell_labels[i]
		var selected: bool = i == player.spells.quick_slot
		var style: StyleBoxFlat = spell_styles[i]

		var colors = {
			"fireball": Color(1.0, 0.45, 0.2),
			"freeze": Color(0.4, 0.8, 1.0),
			"barrier": Color(0.85, 0.65, 0.3),
			"heal": Color(1.0, 0.45, 0.7),
			"teleport": Color("#B084F5"),
			"magic_shot": Color("#39C5BB"),
			"auto_melee": Color.GOLD
		}

		var tint: Color = colors.get(spell, Color.GRAY)
		style.bg_color = Color(tint.r, tint.g, tint.b, 0.12)


		style.border_color = Color.GOLD if selected else Color(tint.r, tint.g, tint.b, 0.45)
		style.set_border_width_all(2 if selected else 1)

		if spell.is_empty():
			label.text = "%d\nEmpty" % (i + 1)
			label.modulate = Color.GRAY
			continue

		var data: Dictionary = player.spells.SPELL_DATA[spell]
		var remaining: float = player.spells.cooldowns.get(spell, 0.0)

		label.text = "%d\n%s\n%.0f MP" % [
			i + 1, data["name"], data["cost"]
		]

		if spell == "auto_melee" and player.spells.auto_melee_active:
			var count: int = player.spells.orbit_count
			label.text = "%d\nOrbit Blade\n%d MP / 2s\nACTIVE x%d" % [
				i + 1, count, count
			]
			label.modulate = Color.GOLD
			style.border_color = Color.GOLD
			style.set_border_width_all(2)
			continue

		if spell == "magic_shot" and player.spells.magic_shot_active:
			label.text += "\nACTIVE"
			label.modulate = Color("#39C5BB")
			style.border_color = Color("#39C5BB")
			style.set_border_width_all(2)
			continue

		if spell == "fireball" and player.spells.charging_fireball:
			var charge: float = player.spells.get_charge_ratio()
			label.text = "%d\nFireball\n%.0f MP\n%d%% charged" % [
				i + 1, roundf(lerpf(5.0, 25.0, charge)), int(charge * 100)
			]
			label.modulate = Color.GOLD
			continue

		if (spell == "teleport" and player.spells.teleport_pending) or (spell == "barrier" and player.spells.barrier_pending):
			label.text += "\nClick to cast"
			label.modulate = Color.GOLD
			continue

		if remaining > 0.0:
			label.text += "\n%.1fs" % remaining
			label.modulate = Color.GRAY
		elif player.mp < data["cost"]:
			label.modulate = Color.SALMON
		else:
			label.modulate = tint

func handle_hotbar_click(pos: Vector2, right_clicked: bool) -> bool:
	for i in range(spell_panels.size()):
		if spell_panels[i].get_global_rect().has_point(pos):
			if right_clicked:

				if player.spells.charge_key == KEY_META:
					player.spells.cancel_fireball_charge()
				player.spells.quick_slot = i
				player.spells.shift_pending = false
			return true

	return false


func update_basic_abilities():
	var screen = get_viewport().get_visible_rect().size

	melee_label.position = Vector2(20, screen.y - 85)
	dash_label.position = Vector2(20, screen.y - 55)

	melee_label.text = "[CMD] Slash | Unlimited"
	melee_label.modulate = Color.GOLD

	if get_viewport().gui_get_focus_owner() is LineEdit:
		dash_label.text = "[Shift] Dash | FREE"
		dash_label.modulate = Color.CYAN
	else:
		dash_label.text = "[Shift] Dash | 1 MP"
		dash_label.modulate = Color.WHITE if player.mp >= 1.0 else Color.GRAY


func update_recall_status():
	var recall = $"../Kotodama"
	var screen = get_viewport().get_visible_rect().size

	recall_status.position = Vector2(
		0, hotbar.position.y - 35.0
	)
	recall_status.size.x = screen.x
	recall_status.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

	if recall.active:
		var remaining: float = maxf(
			0.0, recall.RECALL_DURATION - recall.bullet_time_elapsed
		)
		recall_status.text = "[SPACE] Recall | %.1fs left" % remaining
		recall_status.modulate = Color.CYAN if remaining > 5.0 else Color.SALMON
	elif recall.recall_cooldown > 0.0:
		recall_status.text = "[SPACE] Cooldown | %.1fs" % recall.recall_cooldown
		recall_status.modulate = Color.GRAY
	elif recall.word_queue.is_empty():
		recall_status.text = "[SPACE] Queue exhausted"
		recall_status.modulate = Color.GRAY
	else:
		recall_status.text = "[SPACE] Recall | READY"
		recall_status.modulate = Color.PALE_GREEN
