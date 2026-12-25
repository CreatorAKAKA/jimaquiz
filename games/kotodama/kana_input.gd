extends RefCounted
class_name KanaInput

static var kana_map: Dictionary = {}

static func convert(text: String) -> String:
	if kana_map.is_empty():
		var file = FileAccess.open("res://kana_map.json", FileAccess.READ)
		if file == null:
			push_error("Could not load kana_map.json")
			return text
		kana_map = JSON.parse_string(file.get_as_text())

	var result: String = ""
	var i: int = 0
	text = text.to_lower()

	while i < text.length():
		var tree: Dictionary = kana_map
		var j: int = i
		var matched: String = ""
		var matched_end: int = i

		while j < text.length() and tree.has(text[j]):
			tree = tree[text[j]]
			j += 1

			if tree.has(""):
				matched = tree[""]
				matched_end = j

		# Preserve unfinished syllables in IME mode.
		if j == text.length() and tree.size() > int(tree.has("")):
			result += text.substr(i)
			break

		if matched_end > i:
			result += matched
			i = matched_end
		else:
			result += text[i]
			i += 1

	return result
