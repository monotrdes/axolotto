extends SceneTree
## Real HTTP, actual server clock; marks only publicly revealed cards.
## Random outcomes can exhaust bounded attempts: that is not a passing test.
var api := ApiClient.new()
var auth := AuthSession.new()
var session := CampaignSession.new()
var checks := 0

func _initialize() -> void:
	_run.call_deferred()

func _check(value: bool, message: String) -> void:
	checks += 1
	if not value:
		push_error(message)
		quit(1)
		assert(value, message)

func _run() -> void:
	var config := ClientConfig.new()
	config.api_base_url = "http://127.0.0.1:8013/api/v1"
	config.allow_local_http = true
	config.auth_mode = "local_development"
	api.configure(config)
	root.add_child(api)
	root.add_child(auth)
	root.add_child(session)
	auth.configure(api, config)
	session.configure(api)
	session.set_suspended(true)
	var login := await auth.login_local()
	_check(login.ok, "Dedicated local login failed")
	var boot := await api.request("/campaign-journey/bootstrap", HTTPClient.METHOD_POST)
	_check(boot.ok, "Bootstrap failed")
	var starter: Dictionary = boot.data.starter
	var profile := await api.request("/campaign-journey/profile", HTTPClient.METHOD_PATCH, {"nickname": "Prueba victoria", "age_band": "adult_18_plus", "terms_accepted": true, "privacy_accepted": true})
	_check(profile.ok, "Profile failed")
	for step in ["egg", "axo", "board", "practice", "complete"]:
		var onboarding := await api.request("/campaign-journey/onboarding", HTTPClient.METHOD_POST, {"step": step, "axo_name": "Compañero de prueba"})
		_check(onboarding.ok, "Onboarding failed")
	for attempt in range(3):
		print("PROGRESS: actual-clock first-level attempt %d/3" % (attempt + 1))
		var started := await session.start_session({"level_id": 1, "axolotito_id": int(starter.axo_id), "board_ids": [int(starter.board_id)], "powerups": [], "mode": "campaign"})
		_check(started.ok, "Start failed")
		var initial := await api.request("/campaign-journey/collection-v2")
		_check(initial.ok, "Initial inventory failed")
		var before_balance := int(initial.data.coins.balance)
		var started_at := Time.get_ticks_msec()
		var reported_turn := -1
		while session.snapshot.status != "finished":
			_check(Time.get_ticks_msec() - started_at < 360000, "Attempt exceeded six-minute bound")
			var fetched := await session.resume_session(str(session.snapshot.id))
			_check(fetched.ok, "Polling failed")
			if session.snapshot.status == "finished":
				break
			if int(session.snapshot.turns) != reported_turn:
				reported_turn = int(session.snapshot.turns)
				print("PROGRESS: attempt %d turn %d status %s" % [attempt + 1, reported_turn, session.snapshot.status])
			if session.snapshot.status == "phase":
				var continued := await session.action("continue")
				_check(continued.ok, "Phase continuation failed")
			var board: Dictionary = session.snapshot.player_boards[0]
			for cell in range(board.card_ids.size()):
				if session.snapshot.status != "active" or session.snapshot.claim_ready:
					break
				if board.card_ids[cell] in session.snapshot.drawn_card_ids and cell not in board.marked_indices:
					var marked := await session.action("mark", {"board_id": int(board.id), "cell": cell})
					_check(marked.ok and int(session.snapshot.errors) == 0, "Public revealed mark rejected")
					board = session.snapshot.player_boards[0]
			if session.snapshot.claim_ready:
				var claim_body := {"request_id": CampaignSession.new_request_id(), "controller_id": session.controller_id, "action": "claim"}
				var path := "/campaign/sessions/%s/actions" % session.snapshot.id
				var claim := await api.request(path, HTTPClient.METHOD_POST, claim_body)
				_check(claim.ok and claim.data.result == "victory", "Ready claim did not produce victory")
				var repeated := await api.request(path, HTTPClient.METHOD_POST, claim_body)
				_check(repeated.ok and repeated.data.rewards == claim.data.rewards, "Claim retry changed rewards")
				var after := await api.request("/campaign-journey/collection-v2")
				_check(after.ok and int(after.data.coins.balance) == before_balance + 40, "Victory/retry coin delta not exactly40")
				var growth_count := 0
				for reward in claim.data.rewards:
					if reward.type == "axo_growth":
						growth_count += 1
				_check(growth_count == 1, "First clear growth missing or duplicated")
				var campaign := await api.request("/campaign")
				_check(campaign.ok and int(campaign.data.highest_completed_level) == 1, "First clear progression missing")
				print("PASS: actual-clock Godot HTTP victory, first-clear growth and exact claim retry (%d checks)" % checks)
				quit(0)
				return
			await create_timer(0.35).timeout
	push_error("No victory in three legitimate randomized attempts; rerun is needed, not a passing result")
	quit(1)

