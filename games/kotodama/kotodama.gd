extends CanvasLayer

@onready var player = $"../Player"

var combo: int = 0
var combat_recall: bool = false
var combo_reward: float = 0.0
var awaiting_continue: bool = false
var continue_timer: float = 2.0

const BASE_MP: float = 10.0

var vocabulary: Array[Dictionary] = [
	{"word": "曖昧", "reading": "あいまい"},
	{"word": "影響", "reading": "えいきょう"},
	{"word": "印象", "reading": "いんしょう"},
	{"word": "傾向", "reading": "けいこう"},
	{"word": "環境", "reading": "かんきょう"},
	{"word": "緊張", "reading": "きんちょう"},
	{"word": "慎重", "reading": "しんちょう"},
	{"word": "冷静", "reading": "れいせい"},
	{"word": "素直", "reading": "すなお"},
	{"word": "強引", "reading": "ごういん"},
	{"word": "退屈", "reading": "たいくつ"},
	{"word": "不満", "reading": "ふまん"},
	{"word": "恐怖", "reading": "きょうふ"},
	{"word": "衝撃", "reading": "しょうげき"},
	{"word": "混乱", "reading": "こんらん"},
	{"word": "判断", "reading": "はんだん"},
	{"word": "決断", "reading": "けつだん"},
	{"word": "選択", "reading": "せんたく"},
	{"word": "責任", "reading": "せきにん"},
	{"word": "信頼", "reading": "しんらい"},
	{"word": "対策", "reading": "たいさく"},
	{"word": "解決", "reading": "かいけつ"},
	{"word": "維持", "reading": "いじ"},
	{"word": "改善", "reading": "かいぜん"},
	{"word": "確認", "reading": "かくにん"},
	{"word": "拒否", "reading": "きょひ"},
	{"word": "承認", "reading": "しょうにん"},
	{"word": "挑戦", "reading": "ちょうせん"},
	{"word": "達成", "reading": "たっせい"},
	{"word": "失敗", "reading": "しっぱい"},
	{"word": "耐える", "reading": "たえる"},
	{"word": "焦る", "reading": "あせる"},
	{"word": "悩む", "reading": "なやむ"},
	{"word": "迷う", "reading": "まよう"},
	{"word": "慌てる", "reading": "あわてる"},
	{"word": "恐れる", "reading": "おそれる"},
	{"word": "驚く", "reading": "おどろく"},
	{"word": "疑う", "reading": "うたがう"},
	{"word": "認める", "reading": "みとめる"},
	{"word": "許す", "reading": "ゆるす"},
	{"word": "支える", "reading": "ささえる"},
	{"word": "備える", "reading": "そなえる"},
	{"word": "防ぐ", "reading": "ふせぐ"},
	{"word": "攻める", "reading": "せめる"},
	{"word": "崩れる", "reading": "くずれる"},
	{"word": "壊す", "reading": "こわす"},
	{"word": "逃れる", "reading": "のがれる"},
	{"word": "迫る", "reading": "せまる"},
	{"word": "戻る", "reading": "もどる"},
	{"word": "沈む", "reading": "しずむ"},
	{"word": "浮かぶ", "reading": "うかぶ"},
	{"word": "輝く", "reading": "かがやく"},
	{"word": "響く", "reading": "ひびく"},
	{"word": "導く", "reading": "みちびく"},
	{"word": "見抜く", "reading": "みぬく"},
	{"word": "立ち向かう", "reading": "たちむかう"},
	{"word": "受け止める", "reading": "うけとめる"},
	{"word": "切り替える", "reading": "きりかえる"},
	{"word": "突き進む", "reading": "つきすすむ"},
	{"word": "乗り切る", "reading": "のりきる"}
]

var word_queue: Array[Dictionary] = []
var current_word: Dictionary = {}
var attempted_words: Dictionary = {}
var queue_label: Label
var preview_label: Label

var active: bool = false
var movement_locked: bool = true
var slow_overlay: ColorRect
var slow_visual: float = 0.0
const RECALL_DURATION: float = 20.0
const RECALL_COOLDOWN: float = 20.0
var bullet_time_elapsed: float = 0.0
var recall_cooldown: float = 0.0
var slow_pulse: float = 0.0

var elapsed: float = 0.0
var recall_results: Array[Dictionary] = []
var highest_combo: int = 0
var total_mp_generated: float = 0.0

var panel: Panel
var question: Label
var timer_label: Label
var answer: LineEdit

func continue_combo():
	if not next_word():
		finish_combo()
		return

	awaiting_continue = false
	elapsed = 0.0
	player.damage_reduction = 0.5
	answer.placeholder_text = "Enter reading..."
	answer.grab_focus()

func reward_correct_answer():
	combo += 1
	highest_combo = maxi(highest_combo, combo)

	var earned: float = BASE_MP * mini(combo, 5)
	var new_reward: float = combo_reward + earned

	player.mp = minf(player.max_mp, player.mp + earned)
	combo_reward = new_reward
	total_mp_generated += earned

	print("COMBO x", combo, " | Total reward: ", combo_reward)


func _ready():

	var overlay_layer = CanvasLayer.new()
	overlay_layer.layer = 0
	add_child(overlay_layer)

	slow_overlay = ColorRect.new()
	slow_overlay.color = Color(0.02, 0.04, 0.12, 0.0)
	slow_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay_layer.add_child(slow_overlay)
	slow_overlay.set_anchors_and_offsets_preset(
		Control.PRESET_FULL_RECT
	)

	panel = Panel.new()
	panel.position = Vector2(350, 100)
	panel.size = Vector2(400, 150)
	add_child(panel)
	
	queue_label = Label.new()
	queue_label.position = Vector2(20, 85)
	add_child(queue_label)

	preview_label = Label.new()
	preview_label.position = Vector2(20, 145)
	preview_label.add_theme_font_size_override("font_size", 24)
	preview_label.add_theme_color_override(
		"font_color", Color.LIGHT_SKY_BLUE
	)
	preview_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(preview_label)
	prepare_queue()
	update_queue_label()

	question = Label.new()
	question.text = "打ちのめす"
	question.position = Vector2(20, 15)
	question.add_theme_font_size_override("font_size", 28)
	panel.add_child(question)

	timer_label = Label.new()
	timer_label.position = Vector2(320, 20)
	panel.add_child(timer_label)

	answer = LineEdit.new()
	answer.caret_blink = false
	answer.position = Vector2(20, 80)
	answer.size = Vector2(360, 40)
	answer.placeholder_text = "Enter reading..."
	answer.text_changed.connect(check_answer)
	panel.add_child(answer)

	panel.hide()

func _input(event):

	if event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_LEFT and not event.pressed:
			player.spells.release_fireball(-1)
			return

	if event is InputEventMouseButton and event.pressed:
		if active and panel.get_global_rect().has_point(event.position):
			return

		if $"../HUD".handle_hotbar_click(event.position, event.button_index == MOUSE_BUTTON_RIGHT):
			get_viewport().set_input_as_handled()
			return

		if event.button_index == MOUSE_BUTTON_RIGHT:
			player.cancel_auto_move()
			player.velocity = Vector2.ZERO
			get_viewport().set_input_as_handled()
			return

		if event.button_index == MOUSE_BUTTON_LEFT:
			if player.spells.barrier_pending:
				player.spells.execute_barrier()
			elif player.spells.teleport_pending:
				player.spells.execute_teleport()
			else:
				var slot: int = player.spells.quick_slot
				if player.spells.slots[slot] == "fireball":
					player.spells.start_fireball_charge(-1)
				elif player.spells.slots[slot] == "magic_shot":
					player.spells.start_magic_shot(-1)
				else:
					player.spells.cast_slot(slot)

			get_viewport().set_input_as_handled()
			return

	if event is InputEventKey:
		if event.physical_keycode == KEY_META or event.keycode == KEY_META:
			if event.pressed and not event.echo:
				player.perform_melee()
			get_viewport().set_input_as_handled()
			return

		var keys = [KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6, KEY_7]
		var slot: int = keys.find(event.physical_keycode)

		if slot >= 0:
			if player.spells.slots[slot] == "fireball":
				if event.pressed and not event.echo:
					player.spells.start_fireball_charge(event.physical_keycode)
				elif not event.pressed:
					player.spells.release_fireball(event.physical_keycode)
			elif player.spells.slots[slot] == "magic_shot":
				if event.pressed and not event.echo:
					player.spells.start_magic_shot(event.physical_keycode)
			elif event.pressed and not event.echo:
				player.spells.cast_slot(slot)
			get_viewport().set_input_as_handled()
			return
		if active and event.physical_keycode in [
			KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT
		]:
			get_viewport().set_input_as_handled()
			return

		if event.pressed and not event.echo:
			if event.physical_keycode == KEY_SPACE and not active:
				get_viewport().set_input_as_handled()
				activate()
				return
				
		if awaiting_continue and event.pressed:
			if event.keycode == KEY_SPACE and not event.echo:
				continue_combo()
			elif event.keycode == KEY_ESCAPE:
				finish_combo()

			get_viewport().set_input_as_handled()
			return

		if active and event.pressed:
			if event.physical_keycode == KEY_SPACE:
				if not event.echo:
					finish(false)
				get_viewport().set_input_as_handled()
				return

			if event.keycode == KEY_ESCAPE:
				get_viewport().set_input_as_handled()
				return

			if event.keycode == KEY_BACKSPACE:
				answer.text = answer.text.substr(
					0, maxi(0, answer.text.length() - 1)
				)
				check_answer(answer.text)

			elif event.unicode >= 32:
				answer.text += String.chr(event.unicode)
				check_answer(answer.text)

			answer.caret_column = answer.text.length()
			get_viewport().set_input_as_handled()
			return

func activate():
	if active or recall_cooldown > 0.0 or player.hp <= 0:
		return

	if not next_word():
		return
	combo = 0
	combo_reward = 0.0
	awaiting_continue = false
	active = true
	bullet_time_elapsed = 0.0
	Engine.time_scale = 0.5
	elapsed = 0.0
	combat_recall = get_parent().in_combat
	player.damage_reduction = 0.5
	answer.clear()
	panel.show()
	answer.grab_focus.call_deferred()

func _process(delta):

	# Keep recall timers independent of game speed.
	delta /= Engine.time_scale

	if active:
		bullet_time_elapsed += delta

		if bullet_time_elapsed >= RECALL_DURATION:
			expire_recall()
	else:
		recall_cooldown = maxf(0.0, recall_cooldown - delta)

	slow_visual = move_toward(
		slow_visual,
		clampf((1.0 - Engine.time_scale) / 0.5, 0.0, 1.0) if active else 0.0,
		delta * 4.0
	)

	slow_pulse += delta * TAU / 2.0

	var pulse: float = 0.5 + 0.5 * sin(slow_pulse)
	var darkness: float = lerpf(0.08, 0.45, pulse)

	slow_overlay.color.a = darkness * slow_visual
	if not active:
		return

	if not answer.has_focus():
		answer.grab_focus()
		
	if awaiting_continue:
		continue_timer = maxf(0.0, continue_timer - delta)
		timer_label.text = "%.1f" % continue_timer

		if continue_timer <= 0.0:
			continue_combo()
		return

	elapsed += delta

	if current_word.is_empty():
		timer_label.text = ""
		return

	if not get_parent().in_combat:
		var remaining: float = maxf(0.0, 5.0 - elapsed)
		timer_label.text = "%.1fs" % remaining
		timer_label.modulate = Color.SALMON if remaining <= 2.0 else Color.WHITE

		if remaining <= 0.0:
			finish(false)
			return
	else:
		timer_label.text = "%.1fs" % elapsed
		timer_label.modulate = Color.WHITE

	player.damage_reduction = 0.5


func check_answer(value: String):
	if not active or awaiting_continue or current_word.is_empty():
		return

	var cleaned: String = ""

	for character in value.to_lower():
		var code: int = character.unicode_at(0)

		if (code >= 97 and code <= 122) \
			or (code >= 0x3041 and code <= 0x3096) \
			or character == "-" \
			or character == "'" \
			or character == "ー":
			cleaned += character

	var converted: String = KanaInput.convert(cleaned)

	if answer.text != converted:
		answer.text = converted
		answer.caret_column = converted.length()

	if converted == current_word["reading"]:
		finish(true)

func finish_combo():
	if active:
		recall_cooldown = RECALL_COOLDOWN

	Engine.time_scale = 1.0
	combat_recall = false
	active = false
	awaiting_continue = false
	player.damage_reduction = 0.0
	answer.placeholder_text = "Enter reading..."
	answer.release_focus()
	panel.hide()

func record_recall(success: bool):
	var rating: String = "Skipped"

	if success:
		if elapsed <= 5.0:
			rating = "Easy"
		elif elapsed <= 10.0:
			rating = "Good"
		else:
			rating = "Hard"

	recall_results.append({
		"word": current_word["word"],
		"reading": current_word["reading"],
		"success": success,
		"elapsed": elapsed,
		"rating": rating
	})

	print(recall_results.back())

func finish(success):
	if not active or awaiting_continue or current_word.is_empty():
		return

	var word: String = current_word["word"]

	if attempted_words.has(word):
		push_warning("Duplicate attempt blocked: " + word)
		finish_combo()
		return

	attempted_words[word] = true
	record_recall(success)
	update_queue_label()
	player.damage_reduction = 0.5

	if success:
		reward_correct_answer()
	else:
		player.hp = maxf(0.0, player.hp - player.max_hp * 0.05)
		combo = 0

	if player.hp <= 0:
		finish_combo()
		return

	if next_word():
		elapsed = 0.0
		awaiting_continue = false
		answer.placeholder_text = "Enter reading..."
		answer.grab_focus()
	else:
		current_word = {}
		question.text = "QUEUE EXHAUSTED"
		answer.clear()
		answer.placeholder_text = "Recall ending soon..."
		timer_label.text = ""


func prepare_queue():
	word_queue = vocabulary.duplicate(true)
	word_queue.shuffle()

func next_word():
	if word_queue.is_empty():
		return false

	current_word = word_queue.pop_back()
	print("DRAW: ", current_word["word"],
		" | Remaining: ", word_queue.size())
	update_queue_label()
	question.text = current_word["word"]
	answer.clear()
	return true

func update_queue_label():
	queue_label.text = "Cards remaining: %d / %d" % [
		word_queue.size(), vocabulary.size()
	]

	if word_queue.is_empty():
		preview_label.text = "Queue exhausted"
	else:
		preview_label.text = "Next: " + str(word_queue.back()["word"])


func on_combat_ended():
	player.damage_reduction = 0.5 if active else 0.0

	if awaiting_continue:
		finish_combo()


func _exit_tree():
	Engine.time_scale = 1.0


func expire_recall():
	if not awaiting_continue and not current_word.is_empty():
		if not attempted_words.has(current_word["word"]):
			word_queue.push_front(current_word)
			update_queue_label()

	finish_combo()
	current_word = {}
