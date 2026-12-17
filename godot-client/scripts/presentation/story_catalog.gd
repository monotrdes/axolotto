class_name StoryCatalog
extends RefCounted
var data: Dictionary = {}

func _init() -> void:
	if FileAccess.file_exists("res://data/story.json"):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/story.json"))
		if parsed is Dictionary and parsed.get("schema_version") == 1:
			data = parsed

func episode(level: Dictionary) -> Dictionary:
	var id := int(level.get("id", 0))
	if id < 1 or id > 12 or not data.get("episodes") is Array:
		return {}
	var result: Dictionary = data.episodes[id - 1].duplicate(true)
	result.id = str(level.get("episode_id", result.id))
	var opponent_id := str(level.get("opponent_id", result.guardian_id))
	if data.get("guardians", {}).has(opponent_id):
		result.guardian_id = opponent_id
		result.guardian = data.guardians[opponent_id].duplicate(true)
	return result

func portrait(guardian_id: String, mood: String = "friendly", pixels: int = 130) -> TextureRect:
	var rect := TextureRect.new()
	rect.custom_minimum_size = Vector2(pixels, pixels)
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if not data.get("guardians", {}).has(guardian_id):
		return rect
	var path := "res://assets/characters/%s-expressions.webp" % guardian_id
	if not ResourceLoader.exists(path):
		return rect
	var sheet: Texture2D = load(path)
	var frame: int = int({"friendly": 0, "focused": 1, "alarmed": 2}.get(mood, 0))
	var tile_width := sheet.get_width() / 3.0
	var atlas := AtlasTexture.new()
	atlas.atlas = sheet
	atlas.region = Rect2(tile_width * int(frame), 0, tile_width, sheet.get_height())
	rect.texture = atlas
	return rect
