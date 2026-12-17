extends SceneTree
const Repository = preload("res://scripts/workshop/workshop_repository.gd")
const View = preload("res://scripts/workshop/workshop_view.gd")
class FakeApi extends RefCounted:
	var responses: Array = []
	var calls: Array = []
	var reset_callback: Callable
	func request(path: String, method := HTTPClient.METHOD_GET, body: Dictionary = {}) -> Dictionary:
		calls.append({"path": path, "method": method, "body": body.duplicate(true)})
		if reset_callback.is_valid(): reset_callback.call(); reset_callback = Callable()
		return responses.pop_front()
var failures: Array[String] = []
func check(value: bool, message: String) -> void:
	if not value: failures.append(message)
func fixture(name: String) -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/" + name + ".json"))
func ok(data: Dictionary) -> Dictionary:
	return {"ok": true, "status": 200, "data": data}
func _initialize() -> void:
	call_deferred("run")
func run() -> void:
	var api := FakeApi.new(); var repo := Repository.new(); repo.configure(api)
	api.responses = [ok(fixture("workshop_ready"))]; await repo.load()
	var ids: Array = []; var seen: Dictionary = {}
	for copy in repo.available_copies():
		if not seen.has(copy.number) and ids.size() < 16:
			ids.append(copy.id); seen[copy.number] = true
	check(ids.size() == 16, "Real fixture provides 16 distinct identities")
	var count := api.calls.size()
	await repo.create_board("Tabla", [ids[0]])
	check(api.calls.size() == count, "Incomplete selection cannot reach network")
	var repeated := ids.duplicate(); repeated[15] = ids[0]
	await repo.create_board("Tabla", repeated)
	check(api.calls.size() == count, "Duplicate copies cannot reach network")
	api.responses = [{"ok": false, "status": 0, "error": "timeout"}]
	await repo.create_board("Tabla", ids)
	var request_id := str(repo.pending.request_id)
	check(not repo.pending.is_empty(), "Timeout retains exact creation request")
	var created := fixture("workshop_created")
	var after := fixture("workshop_after_create")
	for board in after.boards:
		if board.id == created.id: board.origin = "request:" + request_id
	api.responses = [ok(after)]
	await repo.retry_pending()
	check(repo.pending.is_empty(), "Lost create response reconciles committed origin")
	check(api.calls.back().method == HTTPClient.METHOD_GET, "Reconciliation avoids duplicate write")
	var id := str(created.id)
	api.responses = [ok(fixture("workshop_loadout")), ok(after)]
	await repo.set_loadout([id], 1)
	check(api.calls[-2].method == HTTPClient.METHOD_PUT and api.calls[-2].body.board_ids == [id], "Equipment sends asset UUIDs with PUT")
	check(api.calls[-2].body.has("request_id"), "Loadout request includes required request_id")
	api.responses = [ok(fixture("workshop_stats"))]; await repo.load_stats(id)
	check(repo.stats.has("confidence"), "Stats preserve server confidence")
	api.responses = [{"ok": false, "status": 0, "error": "timeout"}]; await repo.dismantle_board(id)
	api.responses = [ok(fixture("workshop_redismantled")), ok(fixture("workshop_after_dismantle"))]
	await repo.retry_pending()
	check(api.calls[-3].path == api.calls[-2].path, "Dismantle retry retains resource UUID")
	check(repo.pending.is_empty(), "Idempotent archived response clears pending")
	var view := View.new(); root.add_child(view); view.configure(repo, Callable(), 2)
	view.selected_copies = ids.duplicate(); repo.reset()
	check(view.selected_copies.is_empty(), "Account reset clears view selection")
	api.responses = [ok(after)]; api.reset_callback = repo.reset; await repo.load()
	check(repo.inventory.is_empty(), "Stale response cannot cross accounts")
	api.responses = [ok(fixture("workshop_ready"))]; await repo.load()
	api.responses = [{"ok": false, "status": 0, "error": "timeout"}]; await repo.create_board("Tabla", ids)
	var original: Dictionary = api.calls.back().body.duplicate(true)
	api.responses = [ok(fixture("workshop_ready")), {"ok": false, "status": 0, "error": "timeout"}]
	await repo.retry_pending()
	check(api.calls.back().body == original, "Uncommitted create retries exact request id and payload")
	var auth_count := [0]
	repo.authentication_required.connect(func(): auth_count[0] += 1)
	api.responses = [ok(fixture("workshop_ready")), {"ok": false, "status": 401, "error": "expired"}]
	await repo.retry_pending()
	check(auth_count[0] == 1, "Unauthorized response requests authentication")
	repo.reset(); repo.inventory = after.duplicate(true)
	view.configure(repo)
	count = api.calls.size()
	view.confirm_dismantle(id)
	var dialog: ConfirmationDialog
	for child in view.get_children():
		if child is ConfirmationDialog: dialog = child
	check(dialog != null and api.calls.size() == count, "Dismantle opens confirmation before any POST")
	if dialog != null: dialog.canceled.emit()
	check(api.calls.size() == count, "Cancel keeps table without network mutation")
	await process_frame
	view.confirm_dismantle(id)
	for child in view.get_children():
		if child is ConfirmationDialog: dialog = child
	api.responses = [ok(fixture("workshop_dismantled")), ok(fixture("workshop_after_dismantle"))]
	if dialog != null: dialog.confirmed.emit()
	check(api.calls.size() == count + 2, "Confirm dispatches one dismantle and one refresh")
	view.configure(repo, Callable(), 2, true)
	count = api.calls.size(); view.confirm_dismantle(id)
	check(api.calls.size() == count, "Readonly workshop cannot request dismantle")
	view.configure(repo, Callable(), 2, false)
	repo.inventory = fixture("workshop_ready"); view.render()
	view.size.x = 320; view._resize_grids()
	for grid in view.find_children("CopyGrid", "GridContainer", true, false):
		check(grid.columns == 1, "Narrow workshop presents one readable card column")
	view.selected_copies = ids.duplicate(); view.board_name = "   "; view.render()
	for button in view.find_children("*", "Button", true, false):
		if button.text == "Crear tabla con estas 16 cartas": check(button.disabled, "Blank table name disables create")
	view.configure(repo, Callable(), 2, true)
	view.toggle_copy(repo.available_copies()[0])
	check(view.selected_copies.is_empty(), "Readonly preview cannot select cards through direct actions")
	view.configure(repo, Callable(), 2, false)
	view.selected_copies = [ids[0]]; view.board_name = "Mi borrador"
	var saved_draft := view.export_draft()
	var restored := View.new(); restored.import_draft(saved_draft)
	root.add_child(restored); restored.configure(repo, Callable(), 2)
	check(restored.board_name == "Mi borrador" and restored.selected_copies == [ids[0]], "Navigation restores board name and ordered selection draft")
	check(restored.find_children("*", "ScrollContainer", true, false).is_empty(), "Workshop uses only its parent scroll")
	restored.queue_free()
	var parent_scroll := ScrollContainer.new(); parent_scroll.size = Vector2(320, 300)
	root.add_child(parent_scroll); root.remove_child(view); parent_scroll.add_child(view)
	for frame in range(4): await process_frame
	parent_scroll.scroll_vertical = 600
	var previous_position := parent_scroll.scroll_vertical
	view.toggle_copy(repo.available_copies()[1])
	for frame in range(4): await process_frame
	check(previous_position > 0 and parent_scroll.scroll_vertical == previous_position, "Selecting another card preserves parent scroll position")
	view.queue_free(); parent_scroll.queue_free()
	await process_frame
	if failures.is_empty(): print("Workshop tests passed"); quit(0)
	else:
		for failure in failures: push_error(failure)
		quit(1)
