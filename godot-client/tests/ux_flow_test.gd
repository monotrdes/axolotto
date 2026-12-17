extends SceneTree
## Native interaction regressions; no identity, requests, grants or preference writes.

var app: Control
var checks := 0
var failed := false

func _initialize() -> void:
	_run.call_deferred()

func _check(value: bool, message: String) -> void:
	checks += 1
	if not value:
		failed = true
		push_error(message)

func _settle() -> void:
	for frame in range(5): await process_frame

func _run() -> void:
	root.content_scale_size = Vector2i.ZERO
	root.size = Vector2i(360, 800)
	app = load("res://scenes/contract_preview.tscn").instantiate()
	root.add_child(app)
	await _settle()
	_check(app.navigation.get_child_count() == 4, "Core navigation must contain four destinations")
	app._show_map()
	await _settle()
	for level in app.bootstrap.campaign.levels:
		var level_button: Button = app.body.find_child("Level%d" % int(level.id), true, false)
		_check(level_button != null, "JSON numeric region membership hid a map episode")
		_check(level_button.disabled == bool(level.locked), "Map must respect server unlock state")
	for panel in ["collection", "workshop", "today", "settings"]:
		app._navigate(panel) if panel != "settings" else app._show_settings()
		await _settle()
		await app._go_back()
		_check(app.screen == "map", "Back from %s must return to map" % panel)
	app._show_configuration()
	await app._go_back()
	_check(app.screen == "login", "Configuration back must cancel to login")
	app._show_practice_preview()
	await app._go_back()
	_check(app.screen == "settings", "Practice back must return to settings")
	_check(app._state_name("active") == "En juego", "Active state must use player-facing Spanish")
	_check(not app._state_name("unknown-wire-state").contains("unknown-wire-state"), "Unknown wire states must not leak technical strings")
	for kind in PatternGuide.NAMES:
		var variants: Array = PatternGuide.routes(kind)
		_check(not variants.is_empty() and not str(PatternGuide.DESCRIPTIONS.get(kind, "")).is_empty(), "Pattern needs rules and routes: " + kind)
	_check(PatternGuide.routes("line").size() == 10, "Lines must include both diagonals")
	_check(PatternGuide.routes("cuadrito").size() == 9, "Cuadrito must cover nine locations")
	_check(PatternGuide.routes("cruz").size() == 16, "Cross must permit every row-column pair")
	_check(PatternGuide.routes("pocito") == [[5, 6, 9, 10]], "Pocito must remain central")
	_check(PatternGuide.routes("unknown").is_empty(), "Unknown pattern must not invent winning rules")
	var state: Dictionary = app._fixture("session_drawn")
	app._show_match(state)
	await _settle()
	for cell in app.board_cells:
		_check(cell.disabled, "Preview board cells must remain read-only")
	_check(app.board_grid.get_global_rect().end.x <= 360, "Match board overflows a 360px viewport")
	app.preview_mode = false
	app._show_map()
	app.bootstrap.active_session_id = "local-fixture-existing-session"
	app._select_level(app.bootstrap.campaign.levels[0])
	_check(app.screen == "map", "An active session must prevent preparation of a competing session")
	app.bootstrap.active_session_id = null
	app._show_match(state)
	await _settle()
	var focused: Button = app.body.find_child("Cell0", true, false)
	focused.grab_focus()
	app.scroll.scroll_vertical = 100
	await _settle()
	var position: int = app.scroll.scroll_vertical
	state.turns = int(state.turns) + 1
	app._snapshot_changed(state)
	await _settle()
	var current_focus := root.gui_get_focus_owner()
	_check(current_focus != null and current_focus.name == "Cell0", "Polling must preserve keyboard focus on the same cell")
	_check(abs(app.scroll.scroll_vertical - position) <= 1, "Polling must preserve scroll position")
	app.match_session.pending = {"path": "not-sent", "body": {"request_id": "not-sent"}}
	app._match_busy_changed(false)
	_check(app.board_cells.all(func(cell): return cell.disabled), "Pending mutation must block new board actions")
	app.match_session.pending.clear()
	app._match_busy_changed(false)
	_check(not app.board_cells[0].disabled, "Clearing pending mutation must restore eligible cell")
	var claim: Button = app.match_dock.find_child("ClaimButton", true, false)
	_check(claim != null and claim.disabled, "Busy restoration must not enable a claim before the server confirms readiness")
	state.player_boards[0].marked_indices = []
	state.duel.player.board_id = state.player_boards[0].id
	state.duel.player.target_cells = [0.0]
	state.radar_until = float(state.server_time) + 2.0
	app._snapshot_changed(state)
	await _settle()
	_check(app.board_cells[0].accessibility_name.contains("objetivo del radar"), "Active Radar must show its target")
	state.server_time = float(state.server_time) + 3.0
	app._snapshot_changed(state)
	await _settle()
	_check(not app.board_cells[0].accessibility_name.contains("objetivo del radar"), "Expired Radar must remove target indication")
	state.highlight_until = float(state.server_time) + 2.0
	state.drawn_card_ids = [float(state.player_boards[0].card_ids[0])]
	app._snapshot_changed(state)
	await _settle()
	_check(app.board_cells[0].accessibility_name.contains("resaltada"), "Active Destello must visibly identify a called card")
	state.server_time = float(state.server_time) + 3.0
	app._snapshot_changed(state)
	await _settle()
	_check(not app.board_cells[0].accessibility_name.contains("resaltada"), "Expired Destello must remove its highlight")
	state.player_boards[0].marked_indices = [0.0]
	app._snapshot_changed(state)
	await _settle()
	_check(app.board_cells[0].accessibility_name.ends_with("marcada"), "JSON numeric marks must display as marked")
	_check(app.board_cells[0].disabled, "A confirmed JSON numeric mark must not allow another mark")
	var next_focus := root.gui_get_focus_owner()
	_check(next_focus != null and next_focus.name == "Cell1", "Marking the focused cell must move keyboard focus to the next available card")
	var victory: Dictionary = app._fixture("session_victory")
	app._show_match(victory)
	await _settle()
	var result_heading: Label = app.body.find_child("ResultHeading", true, false)
	_check(result_heading != null and app.body.get_child(0) == result_heading, "Result must appear before the board instead of below it")
	_check(app.scroll.scroll_vertical == 0, "Finished match must reveal its result at the top")
	_check(not app.api.has_identity(), "UX fixtures must never acquire an identity")
	app.queue_free()
	print("%s: %d UX flow checks; navigation, rules, narrow viewport, focus, pending actions and aid expiry" % ["FAIL" if failed else "PASS", checks])
	quit(1 if failed else 0)
