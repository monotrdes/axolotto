extends SceneTree
## Exercise the compiled setup extracted from the APK, not its source file.
func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var paths := OS.get_cmdline_user_args()
	if paths.is_empty():
		push_error("Pass extracted APK setup.gdc path")
		quit(1)
		return
	var script: GDScript = load(paths[0])
	if script == null or not script.can_instantiate():
		push_error("APK script cannot be loaded; use an isolated QA project without the source class")
		quit(1)
		return
	var setup: VBoxContainer = script.new()
	root.add_child(setup)
	var fixture_path := paths[1] if paths.size() > 1 else "res://tests/fixtures/bootstrap.json"
	var bootstrap: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(fixture_path))
	setup.configure(bootstrap, bootstrap.campaign.levels[0])
	var objective_visible := false
	for label in setup.find_children("*", "Label", true, false):
		if label.text.begins_with("Objetivo:"): objective_visible = true
	if not objective_visible:
		push_error("APK setup is stale: objective is missing")
		quit(1)
		return
	setup.queue_free()
	await process_frame
	print("PASS: APK compiled setup includes latest UX objective")
	quit(0)
