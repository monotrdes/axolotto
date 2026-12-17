extends SceneTree
## Exercising rendered scene construction is distinct from authenticated E2E.

var app: Control
var checks := 0

func _initialize() -> void:
	_run.call_deferred()

func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		push_error(message)
		quit(1)

func _run() -> void:
	app = load("res://scenes/contract_preview.tscn").instantiate()
	root.add_child(app)
	await process_frame
	_check(app.screen == "match", "Preview did not construct match")
	_check(app.cards.size() == 54, "Catalog is incomplete")
	_check(app.assets.size() == 54, "Bundled asset manifest is incomplete")
	for card_id in app.cards:
		var card_image: TextureRect = app._card_image(int(card_id), Vector2(50, 70))
		_check(card_image.texture != null, "Card artwork missing: " + str(card_id))
		card_image.free()
	for name in app.PREVIEW_FILES:
		var snapshot: Dictionary = app._fixture(name)
		app._show_match(snapshot)
		await process_frame
		await process_frame
		var call_label: Label = app.body.find_child("CalledCardLabel", true, false)
		_check(call_label != null and call_label.size.x > 200, "Called-card text collapsed horizontally")
		_check(app.body.get_child_count() >= 8, "Missing match UI for " + name)
		var grids: Array[Node] = app.body.find_children("*", "GridContainer", true, false)
		_check(grids.size() == 1 and grids[0].get_child_count() == 16, "Missing board cells")
		for cell in grids[0].get_children():
			_check(cell.disabled, "Read-only preview enabled a game mutation")
			_check(not cell.accessibility_name.is_empty(), "Card missing accessibility name")
	app._show_map()
	await process_frame
	_check(app.screen == "map", "Map failed")
	app._show_profile()
	await process_frame
	_check(app.screen == "profile", "Profile failed")
	app._show_onboarding()
	await process_frame
	_check(app.screen == "onboarding", "Onboarding failed")
	app._show_settings()
	await process_frame
	_check(app.screen == "settings", "Settings failed")
	app._show_collection()
	await process_frame
	_check(app.screen == "collection", "Native collection failed to construct")
	var collection_views: Array[Node] = app.body.find_children("*", "CollectionView", true, false)
	_check(app.collection_repository.inventory.cards.size() == 54, "Collection omitted identities")
	app._show_today()
	await process_frame
	_check(app.screen == "today", "Today screen failed to construct")
	app._show_practice_preview()
	await process_frame
	_check(app.screen == "practice", "Practice screen failed to construct")
	app._show_workshop()
	await process_frame
	_check(app.screen == "workshop", "Workshop screen failed to construct")
	_check(app.workshop_repository.inventory.cards.size() == 54, "Workshop fixture incomplete")
	app._show_story_book()
	await process_frame
	_check(app.screen == "story", "Book screen failed to construct")
	_check(app.story.data.episodes.size() == 12 and app.story.data.guardians.size() == 6, "Native narrative incomplete")
	var first_episode: Dictionary = app.story.episode(app.bootstrap.campaign.levels[0])
	app._show_story(first_episode, app.bootstrap.campaign.levels[0], {}, true)
	await process_frame
	for mood in ["friendly", "focused", "alarmed"]:
		var portrait: TextureRect = app.story.portrait("nube", mood)
		_check(portrait.texture != null and portrait.texture is AtlasTexture, "Guardian expression missing")
		portrait.free()
	var saved_equipment: Dictionary = app._fixture("workshop_after_create")
	var created: Dictionary = app._fixture("workshop_created")
	saved_equipment.loadout = [created.id]
	app._apply_saved_loadout(saved_equipment)
	_check(app.favorite_setup.board_ids == [int(created.player_board_id)], "UUID loadout not mapped to playable numeric board")
	app.favorite_setup.clear()
	app._select_level(app.bootstrap.campaign.levels[0])
	await process_frame
	var setup: GameSetupView
	for child in app.body.get_children():
		if child is GameSetupView:
			setup = child
	_check(setup != null and setup.options().board_ids.size() == 1, "Starter setup did not select usable board")
	setup.comfortable.button_pressed = true
	_check(setup.options().pace_mode == "comfortable", "Setup ignored comfortable pace")
	# Simulate public DTO with several boards; no server grant is created.
	var many_boards: Dictionary = app.bootstrap.duplicate(true)
	many_boards.campaign.player_board_slots = 2
	for index in [2, 3]:
		var board: Dictionary = many_boards.boards[0].duplicate(true)
		board.id = index
		many_boards.boards.append(board)
	var multi := GameSetupView.new()
	root.add_child(multi)
	multi.configure(many_boards, many_boards.campaign.levels[0])
	_check(multi.select_board(2, true), "Second unlocked slot rejected")
	_check(not multi.select_board(3, true) and multi.selected_boards.size() == 2, "Setup exceeded server board slots")
	multi.queue_free()
	# Build interactive state without submitting HTTP. Claim remains available in
	# the server's enemy_buenas resolution window when claim_ready is confirmed.
	app.preview_mode = false
	var enemy: Dictionary = app._fixture("session_enemy_buenas")
	enemy.claim_ready = true
	app._show_match(enemy)
	await process_frame
	var claim: Button = app.match_dock.find_child("ClaimButton", true, false)
	_check(claim != null and not claim.disabled, "Claim unavailable in guardian resolution window")
	app._operation_failed({"error": "timeout", "status": 0})
	app.match_session.pending = {"body": {"request_id": "same-operation"}}
	app._select_level(app.bootstrap.campaign.levels[0])
	app._operation_failed({"error": "timeout", "status": 0})
	_check(is_instance_valid(app.retry_button), "Setup start timeout has no stable retry recovery")
	app._operation_failed({"error": "expired", "status": 401})
	_check(is_instance_valid(app.recovery_button), "Expired access has no login recovery")
	app.match_session.pending.clear()
	app.preview_mode = true
	app._set_notice("")
	if "--collection" in OS.get_cmdline_user_args():
		app._show_collection()
	elif "--workshop" in OS.get_cmdline_user_args():
		app._show_workshop()
	elif "--story" in OS.get_cmdline_user_args():
		app._show_story(first_episode, app.bootstrap.campaign.levels[0], {}, true)
	elif "--today" in OS.get_cmdline_user_args():
		app._show_today()
	else:
		app._show_match(app._fixture("session_marked"))
	await process_frame
	await process_frame
	if not DisplayServer.get_name() == "headless" and "--capture" in OS.get_cmdline_user_args():
		await RenderingServer.frame_post_draw
		DirAccess.make_dir_recursive_absolute("res://builds")
		var image := root.get_texture().get_image()
		var filename := "%s-preview.png" % app.screen
		_check(image.save_png("res://builds/" + filename) == OK, "Screenshot could not be saved")
	print("PASS: %d UI checks; native scene construction, 54 cards, read-only states" % checks)
	app.queue_free()
	await process_frame
	quit(0)
