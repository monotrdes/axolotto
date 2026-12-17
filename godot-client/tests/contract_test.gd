extends SceneTree
## Run: godot --headless --path godot-client --script res://tests/contract_test.gd
const Contract = preload("res://scripts/models/campaign_contract.gd")

func _initialize() -> void:
	var failures: Array[String] = []
	var directory := DirAccess.open("res://tests/fixtures")
	if directory == null:
		push_error("Fixtures directory missing")
		quit(1)
		return
	var count := 0
	for name in directory.get_files():
		if not name.ends_with(".json") or not (name == "bootstrap.json" or name.begins_with("session_")):
			continue
		count += 1
		var data: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/" + name))
		var errors: Array[String]
		if name == "bootstrap.json":
			errors = Contract.validate_bootstrap(data)
		else:
			errors = Contract.validate_session(data)
		if not errors.is_empty():
			failures.append(name + ": " + str(errors))
	if count < 10:
		failures.append("Expected ten service fixtures")
	var session: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/session_drawn.json"))
	var private := session.duplicate(true)
	private["player_boards"][0]["deck"] = [1]
	if Contract.validate_session(private).is_empty():
		failures.append("Accepted recursive private deck")
	var wrong_card := session.duplicate(true)
	wrong_card["current_card_id"] = -1
	if Contract.validate_session(wrong_card).is_empty():
		failures.append("Accepted inconsistent current card")
	var wrong_board := session.duplicate(true)
	wrong_board["player_boards"][0]["card_ids"].pop_back()
	if Contract.validate_session(wrong_board).is_empty():
		failures.append("Accepted a 15-cell board")
	var wrong_marks := session.duplicate(true)
	wrong_marks["player_boards"][0]["marked_indices"] = [16]
	if Contract.validate_session(wrong_marks).is_empty():
		failures.append("Accepted mark outside board")
	for failure in failures:
		push_error(failure)
	print("Campaign contract: %d fixtures, %d failures" % [count, failures.size()])
	quit(0 if failures.is_empty() else 1)
