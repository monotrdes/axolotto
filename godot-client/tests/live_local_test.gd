extends SceneTree
## Genuine Godot HTTP integration against an isolated persistent development DB.
## It does not claim OAuth, physical Android or PostgreSQL concurrency coverage.
var checks := 0
var api := ApiClient.new()
var auth := AuthSession.new()
var session := CampaignSession.new()
var inventory := CollectionRepository.new()
var summary: Dictionary = {}

func _initialize() -> void:
	_run.call_deferred()

func _check(condition: bool, description: String) -> void:
	checks += 1
	if not condition:
		push_error(description)
		quit(1)
		assert(condition, description)

func _run() -> void:
	var config := ClientConfig.new()
	config.api_base_url = "http://127.0.0.1:8013/api/v1"
	config.web_base_url = "http://127.0.0.1:3000"
	config.allow_local_http = true
	config.auth_mode = "local_development"
	api.configure(config)
	root.add_child(api)
	root.add_child(auth)
	root.add_child(session)
	auth.configure(api, config)
	session.configure(api)
	session.set_suspended(true)
	inventory.configure(api)
	var signed_in := await auth.login_local()
	_check(signed_in.ok and api.has_identity(), "Local login handshake failed")
	var bootstrap := await api.request("/campaign-journey/bootstrap", HTTPClient.METHOD_POST)
	_check(bootstrap.ok and CampaignContract.validate_bootstrap(bootstrap.data).is_empty(), "Real bootstrap invalid")
	var starter: Dictionary = bootstrap.data.starter.duplicate(true)
	var profile := await api.request("/campaign-journey/profile", HTTPClient.METHOD_PATCH, {"nickname": "Prueba nativa aislada", "age_band": "adult_18_plus", "terms_accepted": true, "privacy_accepted": true})
	_check(profile.ok, "Local synthetic profile failed")
	for step in ["egg", "axo", "board", "practice", "complete"]:
		var result := await api.request("/campaign-journey/onboarding", HTTPClient.METHOD_POST, {"step": step, "axo_name": "Compañero de prueba"})
		_check(result.ok, "Onboarding failed: " + step)
	var started := await session.start_session({"level_id": 1, "axolotito_id": int(starter.axo_id), "board_ids": [int(starter.board_id)], "powerups": [], "mode": "campaign"})
	_check(started.ok and session.snapshot.status == "active", "Real session failed to start")
	var body := {"request_id": CampaignSession.new_request_id(), "controller_id": session.controller_id, "action": "mark", "board_id": int(starter.board_id), "cell": 0}
	var first := await api.request("/campaign/sessions/%s/actions" % session.snapshot.id, HTTPClient.METHOD_POST, body)
	_check(first.ok and int(first.data.errors) == 1, "Server did not validate an uncalled mark")
	var repeated := await api.request("/campaign/sessions/%s/actions" % session.snapshot.id, HTTPClient.METHOD_POST, body)
	_check(repeated.ok and repeated.data.errors == first.data.errors, "HTTP retry counted mark twice")
	await session.resume_session(str(session.snapshot.id))
	var paused := await session.action("pause")
	_check(paused.ok and session.snapshot.status == "paused", "Real pause failed")
	var resumed := await session.action("resume")
	_check(resumed.ok and session.snapshot.status == "active", "Real resume failed")
	var finished := await session.action("abandon")
	_check(finished.ok and session.snapshot.status == "finished" and session.snapshot.result == "abandoned", "Server result did not persist")
	await inventory.load()
	_check(inventory.error.is_empty() and inventory.inventory.cards.size() == 54, "Real inventory failed")
	var before_coins := int(inventory.inventory.coins.balance)
	await inventory.buy_pack()
	_check(inventory.error.is_empty() and int(inventory.inventory.coins.balance) == before_coins - int(inventory.inventory.coins.pack_cost), "Free coin pack mutation failed")
	var sealed: Dictionary = {}
	for pack in inventory.inventory.packs:
		if pack.status == "sealed":
			sealed = pack
			break
	_check(not sealed.is_empty(), "No sealed grant after obtaining pack")
	await inventory.open_pack(str(sealed.id))
	_check(inventory.error.is_empty() and inventory.opening.stage == "sealed" and inventory.opening.copies.size() == 5, "Real pack result missing before animation")
	var copies: Array = inventory.opening.copies.duplicate(true)
	var reopened := await api.request("/campaign-journey/packs/%s/open" % sealed.id, HTTPClient.METHOD_POST)
	_check(reopened.ok and reopened.data.copies.size() == copies.size(), "Pack replay failed")
	for index in range(copies.size()):
		_check(reopened.data.copies[index].id == copies[index].id, "Pack replay created another copy")
	inventory.advance_opening()
	_check(inventory.opening.stage == "revealing", "Real opening presentation failed")
	inventory.summarize_opening()
	_check(inventory.opening.stage == "summary", "Opening summary failed")
	var today := TodayView.new()
	root.add_child(today)
	today.configure(api, config.web_base_url)
	var today_result := await today.load_today()
	_check(today_result.ok and TodayView._valid(today.data), "Real activities failed")
	summary = {"checks": checks, "api_base": config.api_base_url, "database": "isolated persistent SQLite", "catalog_cards": 54, "pack_copies": copies.size(), "server_date": today.data.date, "result": session.snapshot.result, "auth": "explicit local development"}
	auth.logout()
	_check(not api.has_identity(), "Local logout did not clear identity")
	var anonymous := await api.request("/campaign")
	_check(not anonymous.ok and anonymous.status == 401, "Anonymous local request authorized")
	var login_again := await auth.login_local()
	_check(login_again.ok, "Explicit local re-login failed")
	var restored := await api.request("/campaign-journey/bootstrap", HTTPClient.METHOD_POST)
	_check(restored.ok and restored.data.starter == starter and restored.data.profile.onboarding_step == "complete", "Database did not retain starter/onboarding")
	summary.checks = checks
	DirAccess.make_dir_recursive_absolute("res://builds")
	var report := FileAccess.open("res://builds/live-local-report.json", FileAccess.WRITE)
	report.store_string(JSON.stringify(summary, "  "))
	report.close()
	print("PASS: %d live local HTTP checks; login, onboarding, session, retry, packs, activities, persisted restoration" % checks)
	today.queue_free()
	inventory.reset()
	session.stop()
	session.queue_free()
	auth.queue_free()
	api.queue_free()
	await process_frame
	quit(0)
