class_name CampaignContract
extends RefCounted
## Runtime boundary for public free-campaign DTOs. Server remains authoritative.

const PRIVATE_KEYS = ["deck", "enemy_rolls", "controller_id", "request_payload", "state_json", "access_token", "refresh_token", "email", "phone", "wallet_address"]
const STATUSES = ["active", "paused", "phase", "enemy_buenas", "finished"]

static func _privacy(value: Variant, errors: Array[String]) -> void:
	if value is Dictionary:
		for key in value:
			if key in PRIVATE_KEYS:
				errors.append("Private field: " + str(key))
			_privacy(value[key], errors)
	elif value is Array:
		for child in value:
			_privacy(child, errors)

static func _required(data: Dictionary, keys: Array, errors: Array[String]) -> void:
	for key in keys:
		if not data.has(key):
			errors.append("Missing field: " + str(key))

static func _integer(value: Variant) -> bool:
	return (value is int or value is float) and is_finite(float(value)) and float(value) == floor(float(value))

static func _ids(value: Variant, count: int, errors: Array[String]) -> void:
	if not value is Array:
		errors.append("Expected card ID array")
		return
	if count >= 0 and value.size() != count:
		errors.append("Wrong card count")
	var unique: Dictionary = {}
	for id in value:
		if not _integer(id) or float(id) <= 0 or unique.has(id):
			errors.append("Invalid or duplicate card ID")
		unique[id] = true

static func _boards(value: Variant, errors: Array[String], live: bool) -> void:
	if not value is Array or value.is_empty():
		errors.append("Expected nonempty boards")
		return
	for board in value:
		if not board is Dictionary:
			errors.append("Invalid board")
			continue
		_required(board, ["id", "name", "card_ids"], errors)
		if not _integer(board.get("id")) or float(board.get("id", 0)) == 0:
			errors.append("Invalid board ID")
		_ids(board.get("card_ids"), 16, errors)
		if live:
			var marks: Variant = board.get("marked_indices")
			if not marks is Array:
				errors.append("Missing marks")
			else:
				var seen: Dictionary = {}
				for cell in marks:
					if not _integer(cell) or float(cell) < 0 or float(cell) >= 16 or seen.has(cell):
						errors.append("Invalid mark index")
					seen[cell] = true

static func validate_bootstrap(data: Variant) -> Array[String]:
	var errors: Array[String] = []
	if not data is Dictionary:
		return ["Bootstrap must be an object"]
	_privacy(data, errors)
	_required(data, ["starter", "profile", "catalog", "boards", "axolotitos", "campaign", "active_session_id"], errors)
	var catalog: Variant = data.get("catalog")
	if not catalog is Array or catalog.size() != 54:
		errors.append("Expected 54 canonical cards")
	else:
		var numbers: Dictionary = {}
		var ids: Dictionary = {}
		for card in catalog:
			if not card is Dictionary:
				errors.append("Invalid catalog card")
				continue
			var number: Variant = card.get("number")
			var id: Variant = card.get("id")
			if not _integer(number) or float(number) < 1 or float(number) > 54 or numbers.has(number):
				errors.append("Invalid canonical number")
			if not _integer(id) or float(id) <= 0 or ids.has(id):
				errors.append("Invalid catalog ID")
			numbers[number] = true
			ids[id] = true
	_boards(data.get("boards"), errors, false)
	for key in ["starter", "profile", "campaign"]:
		if not data.get(key) is Dictionary:
			errors.append("Expected object: " + key)
	if data.get("starter") is Dictionary:
		for key in ["axo_id", "board_id"]:
			if not _integer(data.starter.get(key)) or float(data.starter.get(key, 0)) <= 0:
				errors.append("Invalid starter ID")
	if data.get("profile") is Dictionary:
		_required(data.profile, ["nickname", "age_band", "onboarding_step"], errors)
	if not data.get("axolotitos") is Array or data.axolotitos.is_empty():
		errors.append("Expected companions")
	var active: Variant = data.get("active_session_id")
	if active != null and (not active is String or str(active).is_empty()):
		errors.append("Invalid active session ID")
	return errors

static func validate_session(data: Variant) -> Array[String]:
	var errors: Array[String] = []
	if not data is Dictionary:
		return ["Session must be an object"]
	_privacy(data, errors)
	_required(data, ["id", "status", "can_control", "server_time", "current_card_id", "drawn_card_ids", "player_boards", "level", "result", "deadline", "turns"], errors)
	if not data.get("id") is String or str(data.get("id", "")).is_empty():
		errors.append("Invalid session ID")
	if not data.get("status") in STATUSES:
		errors.append("Unknown session status")
	if not data.get("can_control") is bool:
		errors.append("Invalid control permission")
	if not data.get("server_time") is int and not data.get("server_time") is float:
		errors.append("Invalid server time")
	if not data.get("level") is Dictionary:
		errors.append("Invalid level")
	else:
		_required(data.level, ["id", "title", "phases"], errors)
		if not _integer(data.level.get("id")):
			errors.append("Invalid level ID")
	_ids(data.get("drawn_card_ids"), -1, errors)
	var drawn: Variant = data.get("drawn_card_ids")
	if drawn is Array:
		if data.get("turns") != drawn.size():
			errors.append("Turn count mismatch")
		var current: Variant = data.get("current_card_id")
		if (drawn.is_empty() and current != null) or (not drawn.is_empty() and current != drawn.back()):
			errors.append("Current card mismatch")
	_boards(data.get("player_boards"), errors, true)
	if data.get("status") == "finished" and not data.get("result") in ["victory", "defeat", "abandoned"]:
		errors.append("Invalid final result")
	return errors
