extends SceneTree
## Real UI handlers against an isolated local backend, never the player's DB.
var app: Control
var checks := 0

func _initialize() -> void:
	_run.call_deferred()

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		push_error(message)
		quit(1)
		assert(condition, message)

func _wait_idle() -> void:
	var started := Time.get_ticks_msec()
	while app.ui_busy or app.match_session.busy:
		await process_frame
		if Time.get_ticks_msec() - started > 20000:
			_check(false, "UI did not finish its request")
			return
	for frame in range(3): await process_frame

func _button_named(text: String) -> Button:
	for button in app.find_children("*", "Button", true, false):
		if button.text == text: return button
	return null

func _run() -> void:
	app = load("res://scenes/contract_preview.tscn").instantiate()
	root.add_child(app)
	await process_frame
	app.preview_mode = false
	app.config.api_base_url = "http://127.0.0.1:8013/api/v1"
	app.config.allow_local_http = true
	app.config.auth_mode = "local_development"
	app.api.configure(app.config)
	app.auth.configure(app.api, app.config)
	app.match_session.configure(app.api)
	app._show_login()
	await app._login_local()
	_check(app.screen == "profile" and not app.ui_busy, "Explicit local login must open required profile")
	var nickname: LineEdit = app.body.find_child("ProfileNickname", true, false)
	nickname.text = "Prueba UX aislada"
	var age: OptionButton = app.body.find_child("ProfileAge", true, false)
	age.select(3)
	app.body.find_child("ProfileTerms", true, false).button_pressed = true
	app.body.find_child("ProfilePrivacy", true, false).button_pressed = true
	app.body.find_child("SaveProfileButton", true, false).pressed.emit()
	_check(app.ui_busy, "Save profile must show a busy state immediately")
	await _wait_idle()
	_check(app.screen == "onboarding", "Saving profile must enter tutorial")
	_check(app.bootstrap.profile.onboarding_step == "egg", "New tutorial must begin with its companion")
	for expected in ["axo", "board", "practice", "complete"]:
		var next: Button
		if expected == "practice": next = _button_named("Saltar práctica opcional")
		else:
			for button in app.body.find_children("*", "Button", true, false):
				if button.text.begins_with("Continuar:") or button.text == "Comenzar aventura": next = button; break
		_check(next != null and not next.disabled, "Tutorial has no next action for " + expected)
		next.pressed.emit()
		await _wait_idle()
		_check(app.bootstrap.profile.onboarding_step == expected, "Tutorial failed to persist step " + expected)
	_check(app.screen == "map" and app.navigation.visible, "Finished tutorial must reveal main navigation")
	await app._show_collection()
	_check(app.screen == "collection" and app.collection_repository.inventory.cards.size() == 54, "Live collection panel did not load")
	await app._go_back()
	_check(app.screen == "map", "Collection back must return to journey")
	await app._show_workshop()
	_check(app.workshop_repository.inventory.boards.size() > 0, "Live workshop omitted starter equipment")
	var workshop: WorkshopView
	for child in app.body.get_children():
		if child is WorkshopView: workshop = child
	workshop.board_name = "Mi borrador UX"
	app._show_map()
	await app._show_workshop()
	for child in app.body.get_children():
		if child is WorkshopView: workshop = child
	_check(workshop.board_name == "Mi borrador UX", "Navigation lost workshop draft")
	app._show_map()
	app._select_level(app.bootstrap.campaign.levels[0])
	var setup: GameSetupView
	for child in app.body.get_children():
		if child is GameSetupView: setup = child
	_check(setup != null and not setup.play_button.disabled, "Starter equipment must be ready to play")
	setup.play_button.pressed.emit()
	_check(app.screen == "story", "First match must introduce its guardian")
	_button_named("Comenzar partida").pressed.emit()
	await _wait_idle()
	_check(app.screen == "match" and app.match_session.snapshot.status == "active", "Story-to-match flow failed")
	_check(app.match_dock.visible and not app.navigation.visible, "Match actions must be distinct from menu navigation")
	await app._act("pause")
	_check(app.match_session.snapshot.status == "paused" and _button_named("Reanudar partida") != null, "Pause must expose a clear resume action")
	await app._act("resume")
	_check(app.match_session.snapshot.status == "active", "Resume flow failed")
	await app._act("abandon")
	_check(app.match_session.snapshot.result == "abandoned" and _button_named("Volver al mapa") != null, "Abandon result must offer a route back")
	_button_named("Volver al mapa").pressed.emit()
	await _wait_idle()
	_check(app.screen == "map", "Result-to-map flow failed")
	await app._show_today()
	var today: TodayView
	for child in app.body.get_children():
		if child is TodayView: today = child
	_check(today != null and not today.data.is_empty(), "Live Today panel failed to load")
	app.auth.logout()
	_check(app.screen == "login" and app.workshop_draft.is_empty(), "Logout must clear account drafts and return to login")
	await app._login_local()
	_check(app.screen == "map" and app.bootstrap.profile.onboarding_step == "complete", "Re-login must restore saved onboarding")
	app.auth.logout()
	app.queue_free()
	await process_frame
	print("PASS: %d live UI flow checks; profile, tutorial, menus, draft, story, match, pause, result and account restoration" % checks)
	quit(0)
