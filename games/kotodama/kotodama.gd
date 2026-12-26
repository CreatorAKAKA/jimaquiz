extends CanvasLayer

@onready var player = $"../Player"

var combo: int = 0
var combat_recall: bool = false
var combo_reward: float = 0.0
var awaiting_continue: bool = false
var continue_timer: float = 2.0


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
	{"word": "乗り切る", "reading": "のりきる"},
	{"word": "憧れる", "reading": "あこがれる"},
	{"word": "諦める", "reading": "あきらめる"},
	{"word": "飽きる", "reading": "あきる"},
	{"word": "呆れる", "reading": "あきれる"},
	{"word": "預ける", "reading": "あずける"},
	{"word": "扱う", "reading": "あつかう"},
	{"word": "暴れる", "reading": "あばれる"},
	{"word": "余る", "reading": "あまる"},
	{"word": "争う", "reading": "あらそう"},
	{"word": "改める", "reading": "あらためる"},
	{"word": "表す", "reading": "あらわす"},
	{"word": "現れる", "reading": "あらわれる"},
	{"word": "慌ただしい", "reading": "あわただしい"},
	{"word": "生き生き", "reading": "いきいき"},
	{"word": "勇ましい", "reading": "いさましい"},
	{"word": "抱く", "reading": "いだく"},
	{"word": "至る", "reading": "いたる"},
	{"word": "痛む", "reading": "いたむ"},
	{"word": "嫌がる", "reading": "いやがる"},
	{"word": "祝う", "reading": "いわう"},
	{"word": "浮かべる", "reading": "うかべる"},
	{"word": "失う", "reading": "うしなう"},
	{"word": "疑わしい", "reading": "うたがわしい"},
	{"word": "訴える", "reading": "うったえる"},
	{"word": "奪う", "reading": "うばう"},
	{"word": "敬う", "reading": "うやまう"},
	{"word": "裏切る", "reading": "うらぎる"},
	{"word": "羨ましい", "reading": "うらやましい"},
	{"word": "得る", "reading": "える"},
	{"word": "追い越す", "reading": "おいこす"},
	{"word": "応じる", "reading": "おうじる"},
	{"word": "覆う", "reading": "おおう"},
	{"word": "補う", "reading": "おぎなう"},
	{"word": "怠る", "reading": "おこたる"},
	{"word": "抑える", "reading": "おさえる"},
	{"word": "収める", "reading": "おさめる"},
	{"word": "恐ろしい", "reading": "おそろしい"},
	{"word": "劣る", "reading": "おとる"},
	{"word": "覚悟", "reading": "かくご"},
	{"word": "確実", "reading": "かくじつ"},
	{"word": "拡大", "reading": "かくだい"},
	{"word": "確保", "reading": "かくほ"},
	{"word": "過剰", "reading": "かじょう"},
	{"word": "活躍", "reading": "かつやく"},
	{"word": "兼ねる", "reading": "かねる"},
	{"word": "我慢", "reading": "がまん"},
	{"word": "勘違い", "reading": "かんちがい"},
	{"word": "感激", "reading": "かんげき"},
	{"word": "感謝", "reading": "かんしゃ"},
	{"word": "観察", "reading": "かんさつ"},
	{"word": "貴重", "reading": "きちょう"},
	{"word": "期待", "reading": "きたい"},
	{"word": "疑問", "reading": "ぎもん"},
	{"word": "逆転", "reading": "ぎゃくてん"},
	{"word": "吸収", "reading": "きゅうしゅう"},
	{"word": "急激", "reading": "きゅうげき"},
	{"word": "共通", "reading": "きょうつう"},
	{"word": "強調", "reading": "きょうちょう"},
	{"word": "協力", "reading": "きょうりょく"},
	{"word": "許可", "reading": "きょか"},
	{"word": "苦情", "reading": "くじょう"},
	{"word": "工夫", "reading": "くふう"},
	{"word": "悔しい", "reading": "くやしい"},
	{"word": "繰り返す", "reading": "くりかえす"},
	{"word": "加える", "reading": "くわえる"},
	{"word": "詳しい", "reading": "くわしい"},
	{"word": "傑作", "reading": "けっさく"},
	{"word": "欠点", "reading": "けってん"},
	{"word": "限界", "reading": "げんかい"},
	{"word": "現象", "reading": "げんしょう"},
	{"word": "検討", "reading": "けんとう"},
	{"word": "謙虚", "reading": "けんきょ"},
	{"word": "交換", "reading": "こうかん"},
	{"word": "貢献", "reading": "こうけん"},
	{"word": "構成", "reading": "こうせい"},
	{"word": "行動", "reading": "こうどう"},
	{"word": "候補", "reading": "こうほ"},
	{"word": "効率", "reading": "こうりつ"},
	{"word": "誤解", "reading": "ごかい"},
	{"word": "克服", "reading": "こくふく"},
	{"word": "試みる", "reading": "こころみる"},
	{"word": "異なる", "reading": "ことなる"},
	{"word": "断る", "reading": "ことわる"},
	{"word": "困難", "reading": "こんなん"},
	{"word": "災害", "reading": "さいがい"},
	{"word": "採用", "reading": "さいよう"},
	{"word": "削除", "reading": "さくじょ"},
	{"word": "避ける", "reading": "さける"},
	{"word": "支障", "reading": "ししょう"},
	{"word": "指摘", "reading": "してき"},
	{"word": "実施", "reading": "じっし"},
	{"word": "実績", "reading": "じっせき"},
	{"word": "重大", "reading": "じゅうだい"},
	{"word": "縮小", "reading": "しゅくしょう"},
	{"word": "順調", "reading": "じゅんちょう"},
	{"word": "承知", "reading": "しょうち"},
	{"word": "消費", "reading": "しょうひ"},
	{"word": "省略", "reading": "しょうりゃく"},
	{"word": "推測", "reading": "すいそく"},
	{"word": "促す", "reading": "うながす"}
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
const RECALL_DURATION: float = 30.0
const RECALL_COOLDOWN: float = 30.0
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

var speed_streak: int = 0


func reward_correct_answer():
	player.trigger_recall_pulse()

	combo += 1
	highest_combo = maxi(highest_combo, combo)

	var earned: float = 20.0

	if elapsed < 3.0:
		speed_streak += 1
		earned = 50.0 + float(speed_streak - 1)
	else:
		speed_streak = 0

		if elapsed < 4.0:
			earned = 40.0
		elif elapsed < 5.0:
			earned = 30.0

	var mp_cap: float = player.max_mp if get_parent().in_combat else 500.0
	var actual_earned: float = minf(earned, maxf(0.0, mp_cap - player.mp))

	player.mp += actual_earned
	combo_reward += actual_earned
	total_mp_generated += actual_earned

	print("RECALL: %.2fs | +%.0f MP | COMBO x%d" % [
		elapsed, actual_earned, combo
	])


var recall_panel_style: StyleBoxFlat
var recall_panel_countdown: Label
var recall_panel_progress: ProgressBar
var recall_panel_fill: StyleBoxFlat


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
	panel.size = Vector2(400, 184)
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

	recall_panel_style = StyleBoxFlat.new()
	recall_panel_style.bg_color = Color("#20242C")
	recall_panel_style.set_corner_radius_all(8)
	recall_panel_style.set_border_width_all(2)
	recall_panel_style.border_color = Color("#52616E")
	panel.add_theme_stylebox_override("panel", recall_panel_style)

	recall_panel_countdown = Label.new()
	recall_panel_countdown.position = Vector2(20, 125)
	recall_panel_countdown.size = Vector2(360, 32)
	recall_panel_countdown.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	recall_panel_countdown.add_theme_font_size_override("font_size", 18)
	recall_panel_countdown.mouse_filter = Control.MOUSE_FILTER_IGNORE
	panel.add_child(recall_panel_countdown)

	recall_panel_progress = ProgressBar.new()
	recall_panel_progress.position = Vector2(20, 163)
	recall_panel_progress.size = Vector2(360, 7)
	recall_panel_progress.max_value = 1.0
	recall_panel_progress.step = 0.0
	recall_panel_progress.show_percentage = false
	recall_panel_progress.mouse_filter = Control.MOUSE_FILTER_IGNORE

	var track = StyleBoxFlat.new()
	track.bg_color = Color("#414650")
	track.set_corner_radius_all(3)
	recall_panel_progress.add_theme_stylebox_override("background", track)

	recall_panel_fill = StyleBoxFlat.new()
	recall_panel_fill.set_corner_radius_all(3)
	recall_panel_progress.add_theme_stylebox_override("fill", recall_panel_fill)

	panel.add_child(recall_panel_progress)

	panel.hide()

	var tactical_map = preload("res://recall_map.gd").new()
	tactical_map.name = "TacticalMap"
	tactical_map.recall = self
	add_child(tactical_map)


func _input(event):
	var tactical_map = get_node_or_null("TacticalMap")

	if is_instance_valid(tactical_map):
		if tactical_map.handle_map_input(event):
			get_viewport().set_input_as_handled()
			return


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
				request_recall()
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
				if not event.echo:
					expire_recall()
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

var mp_cap_notice: Label
var mp_cap_notice_timer: float = 0.0


const EMERGENCY_TAP_WINDOW: float = 0.3
const EMERGENCY_HP_MULTIPLIER: float = 0.9
const EMERGENCY_INVINCIBILITY: float = 10.0

var last_emergency_tap: int = -1


func request_recall():
	if recall_cooldown <= 0.0:
		last_emergency_tap = -1
		activate()
		return

	if not get_parent().in_combat:
		last_emergency_tap = -1
		return

	if player.hp <= 0 or word_queue.is_empty():
		last_emergency_tap = -1
		return

	var now: int = Time.get_ticks_msec()

	if last_emergency_tap >= 0:
		if now - last_emergency_tap <= EMERGENCY_TAP_WINDOW * 1000.0:
			last_emergency_tap = -1
			activate(true)
			return

	last_emergency_tap = now


func activate(emergency: bool = false):
	if active or player.hp <= 0:
		return

	if not get_parent().in_combat and player.mp >= 500.0:
		show_mp_cap_notice()
		return

	if emergency:
		if not get_parent().in_combat or recall_cooldown <= 0.0:
			return

		if player.max_hp * EMERGENCY_HP_MULTIPLIER < 1.0:
			return

	elif recall_cooldown > 0.0:
		return

	if not next_word():
		return

	if emergency:
		player.max_hp *= EMERGENCY_HP_MULTIPLIER
		player.hp = minf(player.hp, player.max_hp)
		player.emergency_invincibility = EMERGENCY_INVINCIBILITY
		recall_cooldown = 0.0

		print("EMERGENCY RECALL | Max HP: %.1f" % player.max_hp)

	last_emergency_tap = -1
	combo = 0
	speed_streak = 0
	combo_reward = 0.0
	awaiting_continue = false
	active = true
	bullet_time_elapsed = 0.0
	Engine.time_scale = 0.5
	elapsed = 0.0
	combat_recall = get_parent().in_combat
	player.damage_reduction = 0.5
	answer.clear()
	update_recall_panel_warning()
	panel.show()
	answer.grab_focus.call_deferred()


func _process(delta):

	# Keep recall timers independent of game speed.
	delta /= Engine.time_scale

	if mp_cap_notice_timer > 0.0:
		mp_cap_notice_timer = maxf(0.0, mp_cap_notice_timer - delta)

		if is_instance_valid(mp_cap_notice):
			mp_cap_notice.modulate.a = minf(1.0, mp_cap_notice_timer * 2.0)

			if mp_cap_notice_timer <= 0.0:
				mp_cap_notice.hide()


	if active:
		bullet_time_elapsed += delta
		update_recall_panel_warning()

		if bullet_time_elapsed >= RECALL_DURATION:
			expire_recall()
	else:
		var previous_cooldown: float = recall_cooldown
		recall_cooldown = maxf(0.0, recall_cooldown - delta)

		if previous_cooldown > 0.0 and recall_cooldown <= 0.0:
			if not word_queue.is_empty() and player.hp > 0:
				player.recall_ready_pulse = 0.8
				player.queue_redraw()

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
	speed_streak = 0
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

		if not get_parent().in_combat and player.mp >= 500.0:
			current_word = {}
			finish_combo()
			show_mp_cap_notice()
			return
	else:
		combo = 0
		speed_streak = 0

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


func show_mp_cap_notice():
	if not is_instance_valid(mp_cap_notice):
		var notice_layer = CanvasLayer.new()
		notice_layer.layer = 20
		add_child(notice_layer)

		mp_cap_notice = Label.new()
		notice_layer.add_child(mp_cap_notice)

		mp_cap_notice.mouse_filter = Control.MOUSE_FILTER_IGNORE
		mp_cap_notice.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		mp_cap_notice.vertical_alignment = VERTICAL_ALIGNMENT_CENTER

		mp_cap_notice.add_theme_font_size_override("font_size", 20)
		mp_cap_notice.add_theme_color_override(
			"font_color", Color("#E7BD65")
		)

		var style = StyleBoxFlat.new()
		style.bg_color = Color("#29251D")
		style.border_color = Color("#E7BD65")
		style.set_border_width_all(1)
		style.set_corner_radius_all(8)

		mp_cap_notice.add_theme_stylebox_override("normal", style)

	mp_cap_notice.text = "MP CAP REACHED — 500 / 500\nEnter combat to generate more MP."
	mp_cap_notice.size = Vector2(460, 76)
	mp_cap_notice.position = Vector2(
		(get_viewport().get_visible_rect().size.x - 460.0) / 2.0,
		80.0
	)

	mp_cap_notice.modulate.a = 1.0
	mp_cap_notice_timer = 3.0
	mp_cap_notice.show()


func update_recall_panel_warning():
	var remaining: float = maxf(
		0.0, RECALL_DURATION - bullet_time_elapsed
	)

	recall_panel_progress.value = remaining / RECALL_DURATION

	var tint: Color = Color("#39C5BB")
	var border_width: int = 2
	var font_size: int = 18

	recall_panel_style.bg_color = Color("#20242C")
	recall_panel_countdown.text = "Recall | %.1fs remaining" % remaining

	if remaining <= 5.0:
		tint = Color("#FFC857")
		border_width = 3
		font_size = 20
		recall_panel_countdown.text = "RECALL ENDING | %.1fs" % remaining

	if remaining <= 3.0:
		tint = Color("#FF526D")
		border_width = 5
		font_size = 24
		recall_panel_style.bg_color = Color("#38232C")
		recall_panel_countdown.text = "RECALL ENDING! %.1fs" % remaining

	if remaining <= 1.0:
		tint = Color("#FF8090")
		border_width = 7
		font_size = 26
		recall_panel_style.bg_color = Color("#542630")
		recall_panel_countdown.text = "ENDING NOW! %.1fs" % remaining

	recall_panel_style.border_color = tint
	recall_panel_style.set_border_width_all(border_width)
	recall_panel_fill.bg_color = tint
	recall_panel_countdown.modulate = tint
	recall_panel_countdown.add_theme_font_size_override(
		"font_size", font_size
	)
