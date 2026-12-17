extends SceneTree
var checks := 0

class FakeApi extends ApiClient:
	var calls: Array = []
	var replies: Array = []
	func request(path: String, method: int = HTTPClient.METHOD_GET, body: Dictionary = {}) -> Dictionary:
		calls.append({"path": path, "method": method, "body": body.duplicate(true)})
		return replies.pop_front()

func _initialize() -> void:
	_run.call_deferred()

func _check(value: bool, description: String) -> void:
	checks += 1
	if not value:
		push_error(description)
		quit(1)

func _run() -> void:
	var bootstrap: Dictionary = _fixture("bootstrap")
	var setup := GameSetupView.new()
	root.add_child(setup)
	setup.configure(bootstrap, {"id": 1, "available_powerups": ["breath", "flash"]})
	_check(not setup.play_button.disabled, "Starter equipment cannot begin")
	for id in setup.selected_boards.duplicate():
		setup.select_board(id, false)
	_check(setup.play_button.disabled, "Empty equipment can begin")
	setup.select_board(int(bootstrap.boards[0].id), true)
	_check(not setup.play_button.disabled, "Selecting valid board did not enable play")
	setup.aid.select(1)
	setup._update_aid_description()
	_check(setup.options().powerups == ["breath"] and setup.aid_description.text.contains("dos segundos"), "Friendly aid changed server identifier or incorrect explanation")
	setup.queue_free()
	var catalog := {}
	for card in bootstrap.catalog:
		catalog[int(card.id)] = card
	var practice := PracticeView.new()
	root.add_child(practice)
	practice.configure(bootstrap.boards[0], catalog, func(_id: int, minimum: Vector2):
		var image := TextureRect.new()
		image.custom_minimum_size = minimum
		return image
	)
	var completions := [0]
	practice.completed.connect(func(): completions[0] += 1)
	practice.mark(1)
	_check(practice.index == 0 and practice.marks.is_empty(), "Wrong practice mark advanced tutorial")
	practice.mark(0)
	practice.call_buenas()
	_check(completions[0] == 0, "Incomplete practice figure could claim Buenas")
	practice.mark(1)
	practice.mark(2)
	practice.mark(3)
	_check(completions[0] == 0 and not practice.buenas_button.disabled, "Practice completed before explicit Buenas")
	practice.call_buenas()
	practice.call_buenas()
	_check(practice.marks.size() == 4 and completions[0] == 1, "Practice completion not exactly once")
	_check(practice.buttons[0].disabled, "Confirmed practice mark remained enabled")
	practice.queue_free()
	var fixture := _fixture("today_initial")
	_check(TodayView._valid(fixture), "Real Today fixture rejected")
	_check(not TodayView._valid({"date": "now"}), "Incomplete Today accepted")
	var api := FakeApi.new()
	root.add_child(api)
	var today := TodayView.new()
	root.add_child(today)
	today.configure(api, "https://example.org")
	api.replies.append({"ok": true, "status": 200, "data": fixture, "error": ""})
	await today.load_today()
	_check(today.data.date == fixture.date, "Client replaced server Mexico calendar date")
	api.replies.append(ApiClient.failure(0, "lost after POST"))
	api.replies.append({"ok": true, "status": 200, "data": fixture, "error": ""})
	await today.mutate("/campaign-journey/recover-streak")
	_check(api.calls.size() == 3, "Ambiguous mutation retried instead of reconciled")
	_check(api.calls[1].method == HTTPClient.METHOD_POST and api.calls[2].method == HTTPClient.METHOD_GET, "Expected POST then safe status read")
	var auth_events := [0]
	today.authentication_required.connect(func(): auth_events[0] += 1)
	api.replies.append(ApiClient.failure(401, "expired"))
	await today.load_today()
	_check(auth_events[0] == 1, "No access-recovery event")
	today.queue_free()
	var readonly := TodayView.new()
	root.add_child(readonly)
	readonly.configure(api, "https://example.org", fixture)
	var previous_calls := api.calls.size()
	await readonly.mutate("/campaign-journey/referrals", {"code": "test"})
	_check(api.calls.size() == previous_calls, "Read-only Today submitted mutation")
	readonly.invitation_draft = "saved-code"
	readonly._render()
	var draft_preserved := false
	for child in readonly.get_children():
		if child is LineEdit:
			draft_preserved = child.text == "saved-code"
	_check(draft_preserved, "Invitation input lost across rendering")
	var reviewed := fixture.duplicate(true)
	reviewed.referrals.applied = true
	reviewed.referrals.eligibility = "pending_review"
	readonly.data = reviewed
	readonly._render()
	var translated := false
	for child in readonly.get_children():
		if child is Label and child.text.contains("En revisión"):
			translated = true
	_check(translated, "Invitation technical state displayed without translation")
	readonly.queue_free()
	api.queue_free()
	await process_frame
	print("PASS: %d Today/practice checks; server calendar, no automatic POST retry, read-only preview" % checks)
	quit(0)

func _fixture(fixture_name: String) -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/" + fixture_name + ".json"))
