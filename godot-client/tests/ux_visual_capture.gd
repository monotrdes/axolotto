extends SceneTree
## Fixture-only visual QA. No authentication or outgoing requests.
class VisualApi extends ApiClient:
	var inventory: Dictionary
	func request(path: String, _method: int = HTTPClient.METHOD_GET, _body: Dictionary = {}) -> Dictionary:
		var file := "today_initial" if path.ends_with("/today") else "collection_sealed"
		var data: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/%s.json" % file))
		if path.ends_with("/collection-v2"): data = inventory
		return {"ok": true, "status": 200, "data": data, "error": ""}

var app: Control
var captured := 0

func _initialize() -> void:
	_run.call_deferred()

func _capture(name: String) -> void:
	for frame in range(4): await process_frame
	await RenderingServer.frame_post_draw
	var file := "res://builds/ux/%s.png" % name
	if root.get_texture().get_image().save_png(file) != OK:
		push_error("Capture failed: " + file)
		quit(1)
	captured += 1

func _run() -> void:
	if DisplayServer.get_name() == "headless":
		push_error("Visual QA needs a rendering window")
		quit(1)
		return
	DirAccess.make_dir_recursive_absolute("res://builds/ux")
	app = load("res://scenes/contract_preview.tscn").instantiate()
	root.add_child(app)
	await process_frame
	app.api.queue_free()
	var visual_api := VisualApi.new()
	visual_api.inventory = app._fixture("collection_sealed")
	root.add_child(visual_api)
	app.api = visual_api
	app.collection_repository.configure(visual_api)
	app.workshop_repository.configure(visual_api)
	app.preview_mode = false
	for child in app.root_box.get_children():
		if child is Label and child.text.begins_with("VISTA DE CONTRATOS"): child.hide()
	app.config.api_base_url = "http://127.0.0.1:8012/api/v1"
	app.config.allow_local_http = true
	app.config.auth_mode = "local_development"
	app._show_login()
	await _capture("01-acceso")
	app._show_configuration()
	await _capture("02-conexion")
	app._show_profile()
	await _capture("03-perfil")
	app.bootstrap.profile.onboarding_step = "board"
	app._show_onboarding()
	await _capture("04-tutorial")
	app._show_map()
	await _capture("05-viaje")
	app._select_level(app.bootstrap.campaign.levels[0])
	await _capture("06-equipo")
	app._show_story(app.story.episode(app.bootstrap.campaign.levels[0]), app.bootstrap.campaign.levels[0], {})
	await _capture("07-relato")
	await app._show_collection()
	await _capture("08-coleccion")
	visual_api.inventory = app._fixture("workshop_ready")
	await app._show_workshop()
	await _capture("09-taller")
	await app._show_today()
	await _capture("10-hoy")
	app._show_story_book()
	await _capture("11-libro")
	app._show_settings()
	await _capture("12-ajustes")
	app._show_help()
	await _capture("13-reglas")
	for file in ["session_marked", "session_paused", "session_phase", "session_enemy_buenas", "session_victory", "session_finished"]:
		app._show_match(app._fixture(file))
		await _capture(file)
	app.collection_repository.opening = {"stage": "sealed", "index": -1, "copies": app._fixture("pack_opened").copies}
	await app._show_collection()
	await _capture("14-sobre-sellado")
	app.collection_repository.advance_opening()
	await _capture("15-sobre-carta")
	app.collection_repository.summarize_opening()
	await _capture("16-sobre-resumen")
	if app.api.has_identity():
		push_error("Visual fixtures acquired an identity")
		quit(1)
		return
	app.queue_free()
	visual_api.queue_free()
	await process_frame
	print("PASS: %d rendered UX captures; fixtures only, no identity or HTTP" % captured)
	quit(0)
