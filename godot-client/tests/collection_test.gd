extends SceneTree
const Repository = preload("res://scripts/collection/collection_repository.gd")
const View = preload("res://scripts/collection/collection_view.gd")
class FakeApi extends RefCounted:
	var responses: Array = []
	var calls: Array = []
	var reset_callback: Callable
	func request(path: String, method := HTTPClient.METHOD_GET, body: Dictionary = {}) -> Dictionary:
		calls.append({"path": path, "method": method, "body": body.duplicate(true)})
		if reset_callback.is_valid():
			reset_callback.call(); reset_callback = Callable()
		return responses.pop_front()

var failures: Array[String] = []
func check(value: bool, message: String) -> void:
	if not value:
		failures.append(message)
func fixture(name: String) -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/" + name + ".json"))
func success(data: Dictionary) -> Dictionary:
	return {"ok": true, "status": 200, "data": data}
func _initialize() -> void:
	call_deferred("run")
func run() -> void:
	var api := FakeApi.new()
	var repo := Repository.new()
	repo.configure(api)
	api.responses = [success(fixture("collection_sealed"))]
	await repo.load()
	var pack_id := str(repo.inventory.packs[0].id)
	api.responses = [{"ok": false, "status": 0, "error": "interrupted"}]
	await repo.open_pack(pack_id)
	check(not repo.pending.is_empty(), "Ambiguous open must remain recoverable")
	api.responses = [success(fixture("collection_sealed"))]
	await repo.load()
	check(repo.error.is_empty() and not repo.pending.is_empty(), "Inventory refresh preserves pending recovery")
	var recovery_view := View.new()
	root.add_child(recovery_view); recovery_view.configure(repo)
	var retry_visible := false
	for child in recovery_view.get_children():
		if child is Button and child.text == "Recuperar solicitud pendiente":
			retry_visible = not child.disabled
	check(retry_visible, "Recovery remains visible after navigation reload clears error")
	recovery_view.queue_free()
	api.responses = [success(fixture("pack_opened")), success(fixture("collection_after_open"))]
	await repo.retry_pending()
	check(repo.opening.stage == "sealed" and repo.opening.index == -1, "Results start concealed")
	check(api.calls[1].path == api.calls[3].path, "Open retry uses identical grant")
	repo.advance_opening()
	check(repo.opening.stage == "revealing" and repo.opening.index == 0, "First reveal")
	for index in range(repo.opening.copies.size()):
		repo.advance_opening()
	check(repo.opening.stage == "summary", "Reveal ends at summary")
	repo.close_opening()
	var count := api.calls.size()
	await repo.open_pack(pack_id)
	check(api.calls.size() == count, "Repeated opened grant deduped")
	var view := View.new()
	root.add_child(view); view.configure(repo)
	view.size.x = 320; view._resize_grids()
	for grid in view.find_children("CardGrid", "GridContainer", true, false):
		check(grid.columns == 1, "Narrow album presents one readable card column")
	view.toggle_details(1)
	check(view.expanded_cards.has(1), "Copy serial details can be expanded")
	view.toggle_details(1)
	check(not view.expanded_cards.has(1), "Copy serial details can be collapsed")
	view.set_filter("owned")
	for card in view.visible_cards():
		check(card.total > 0, "Owned filter")
	view.set_filter("new")
	for card in view.visible_cards():
		check(not card.discovered, "Undiscovered filter")
	repo.inventory.coins.balance = repo.inventory.coins.pack_cost
	api.responses = [{"ok": false, "status": 0, "error": "interrupted"}]
	await repo.buy_pack()
	var request_id := str(repo.pending.request_id)
	api.responses = [success(fixture("pack_obtained")), success(fixture("collection_after_coin"))]
	await repo.retry_pending()
	check(api.calls[-2].body.request_id == request_id, "Buy retry must preserve request id")
	check(repo.pending.is_empty(), "Confirmed buy cleared")
	api.responses = [{"ok": false, "status": 401, "error": "expired"}]
	var auth := [false]
	repo.authentication_required.connect(func(): auth[0] = true)
	await repo.load()
	check(auth[0], "401 recovery signal")
	api.responses = [success(fixture("collection_after_coin"))]
	api.reset_callback = repo.reset
	await repo.load()
	check(repo.inventory.is_empty() and repo.pending.is_empty(), "Account reset rejects stale response")
	view.queue_free()
	if failures.is_empty():
		print("Collection tests passed: recovery, stable IDs, reveal, filters, account isolation")
	else:
		for failure in failures:
			push_error(failure)
	quit(0 if failures.is_empty() else 1)
