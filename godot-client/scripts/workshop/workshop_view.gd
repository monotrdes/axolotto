class_name WorkshopView
extends VBoxContainer
var repository: WorkshopRepository
var number_texture: Callable
var slots := 1
var selected_copies: Array = []
var selected_boards: Array = []
var board_name := "Mi tabla"
var readonly := false
var _epoch := -1
var _imported_draft: Dictionary = {}
var _render_revision := 0

func export_draft() -> Dictionary:
	return {"selected_copies": selected_copies.duplicate(), "selected_boards": selected_boards.duplicate(), "board_name": board_name}

func import_draft(draft: Dictionary) -> void:
	_imported_draft = draft.duplicate(true)
	if repository != null:
		_apply_draft()
		render()

func _apply_draft() -> void:
	if _imported_draft.is_empty(): return
	selected_copies = _imported_draft.get("selected_copies", []).duplicate()
	selected_boards = _imported_draft.get("selected_boards", selected_boards).duplicate()
	board_name = str(_imported_draft.get("board_name", "Mi tabla")).left(50)
	_imported_draft = {}

func _preserve_scroll(scroll: ScrollContainer, saved_position: int, revision: int) -> void:
	await get_tree().process_frame
	await get_tree().process_frame
	if is_instance_valid(scroll) and is_inside_tree() and revision == _render_revision:
		scroll.scroll_vertical = saved_position

func _ready() -> void:
	resized.connect(_resize_grids)

func _resize_grids() -> void:
	for grid in find_children("CopyGrid", "GridContainer", true, false):
		grid.columns = clampi(int(size.x / 180.0), 1, 3)

func _restore_focus(key: String) -> void:
	for button in find_children("*", "Button", true, false):
		if button.get_meta("focus_key", "") == key and not button.disabled:
			button.grab_focus()
			return

func configure(repo: WorkshopRepository, texture: Callable = Callable(), board_slots: int = 1, fixtures_only: bool = false) -> void:
	if repository != null and repository.updated.is_connected(render): repository.updated.disconnect(render)
	repository = repo; number_texture = texture; slots = clampi(board_slots, 1, 4)
	readonly = fixtures_only
	selected_copies = []; selected_boards = repo.inventory.get("loadout", []).duplicate()
	_epoch = repo._epoch
	_apply_draft()
	repo.updated.connect(render); render()

func _label(value: String, parent: Node = self) -> void:
	var label := Label.new(); label.text = value
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; label.size_flags_horizontal = Control.SIZE_EXPAND_FILL; parent.add_child(label)

func _button(value: String, action: Callable, disabled: bool = false, parent: Node = self) -> Button:
	var button := Button.new(); button.text = value; button.accessibility_name = value
	button.custom_minimum_size.y = 72; button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; button.disabled = disabled
	button.set_meta("focus_key", value)
	button.pressed.connect(action); parent.add_child(button)
	return button

func toggle_copy(copy: Dictionary) -> void:
	if readonly or repository.busy or not repository.pending.is_empty(): return
	if copy.id in selected_copies: selected_copies.erase(copy.id)
	else:
		for available in repository.available_copies():
			if available.id in selected_copies and available.number == copy.number: return
		if selected_copies.size() >= 16: return
		selected_copies.append(copy.id)
	render()

func toggle_board(id: String) -> void:
	if readonly or repository.busy or not repository.pending.is_empty(): return
	if id in selected_boards: selected_boards.erase(id)
	elif selected_boards.size() < slots: selected_boards.append(id)
	render()

func _create() -> void:
	if readonly: return
	await repository.create_board(board_name, selected_copies)
	if repository.pending.is_empty() and repository.error.is_empty(): selected_copies = []
	render()

func confirm_dismantle(id: String) -> void:
	if readonly or repository.busy or not repository.pending.is_empty(): return
	var dialog := ConfirmationDialog.new()
	dialog.title = "Desmontar tabla"
	var table_name := "esta tabla"
	for board in repository.inventory.get("boards", []):
		if board.id == id: table_name = str(board.name)
	dialog.dialog_text = "¿Desmontar «%s»?
Sus 16 copias volverán al álbum y la tabla saldrá de tu equipo. Para usarla de nuevo tendrás que crear otra tabla." % table_name
	var confirmation_epoch := repository._epoch
	dialog.ok_button_text = "Desmontar"
	dialog.cancel_button_text = "Conservar"
	add_child(dialog)
	dialog.confirmed.connect(func():
		if confirmation_epoch == repository._epoch and not readonly: repository.dismantle_board(id)
		dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	dialog.get_label().autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	dialog.popup_centered(Vector2i(clampi(int(get_viewport_rect().size.x) - 32, 260, 420), 240))

func render() -> void:
	_render_revision += 1
	var ancestor := get_parent()
	while ancestor != null and not ancestor is ScrollContainer: ancestor = ancestor.get_parent()
	if ancestor is ScrollContainer: _preserve_scroll(ancestor, ancestor.scroll_vertical, _render_revision)
	var focused := get_viewport().gui_get_focus_owner() if is_inside_tree() else null
	var focus_key := str(focused.get_meta("focus_key", "")) if focused != null and is_ancestor_of(focused) else ""
	if not focus_key.is_empty(): call_deferred("_restore_focus", focus_key)
	for child in get_children(): remove_child(child); child.queue_free()
	if repository == null: return
	if _epoch != repository._epoch:
		selected_copies = []; selected_boards = repository.inventory.get("loadout", []).duplicate(); board_name = "Mi tabla"; _epoch = repository._epoch
	var available := repository.available_copies()
	var ids: Array = []
	for copy in available: ids.append(copy.id)
	selected_copies = selected_copies.filter(func(id): return id in ids)
	var active: Array = []
	for board in repository.inventory.get("boards", []):
		if board.status == "active": active.append(board.id)
	selected_boards = selected_boards.filter(func(id): return id in active)
	_label("Taller de tablas")
	_label("Crea una tabla con 16 cartas diferentes y equípala para jugar. Las copias utilizadas quedan reservadas hasta que desmontes la tabla.")
	if not repository.error.is_empty(): _label(repository.error)
	if not repository.pending.is_empty():
		_label("Hay una solicitud pendiente; recupérala antes de continuar.")
		_button("Recuperar solicitud pendiente", repository.retry_pending, repository.busy or readonly)
	_button("Actualizar taller", repository.load, repository.busy or readonly)
	if repository.busy: _label("Actualizando tu taller…")
	var blocked := repository.busy or not repository.pending.is_empty() or readonly
	var content := VBoxContainer.new(); content.size_flags_horizontal = Control.SIZE_EXPAND_FILL; add_child(content)
	_label("1. Equipa tus tablas · %d/%d seleccionadas" % [selected_boards.size(), slots], content)
	if active.is_empty(): _label("Todavía no tienes tablas. Crea una en la sección de abajo para empezar.", content)
	_label("Selecciona tus tablas y pulsa Guardar equipo. Este equipo se usará al preparar una partida.", content)
	for board in repository.inventory.get("boards", []):
		if board.status != "active": continue
		var id := str(board.id)
		_label(str(board.name), content)
		var equip_button := _button(("✓ Elegida · Quitar" if id in selected_boards else "Elegir para jugar"), toggle_board.bind(id), blocked or (not id in selected_boards and selected_boards.size() >= slots), content)
		equip_button.set_meta("focus_key", "equip:" + id)
		equip_button.accessibility_name = str(board.name) + (" · Elegida para jugar" if id in selected_boards else " · Elegir para jugar")
		if not id in selected_boards and selected_boards.size() >= slots: _label("Equipo completo; quita otra tabla para elegir esta.", content)
		_button("Ver estadísticas", repository.load_stats.bind(id), blocked, content)
		_button("Desmontar y recuperar 16 copias", confirm_dismantle.bind(id), blocked, content)
	if selected_boards.is_empty(): _label("Elige al menos una tabla para guardar el equipo.", content)
	elif selected_boards != repository.inventory.get("loadout", []): _label("Tienes cambios sin guardar en el equipo.", content)
	else: _label("Este equipo ya está guardado.", content)
	_button("Guardar equipo", repository.set_loadout.bind(selected_boards.duplicate(), slots), blocked or selected_boards.is_empty(), content)
	if not repository.stats.is_empty():
		var stats := repository.stats
		_label("%s · %d partidas · %d victorias" % [stats.get("name", "Tabla"), int(stats.get("games_played", 0)), int(stats.get("games_won", 0))], content)
		_label("Sin partidas registradas" if stats.get("win_rate") == null else "Victorias: %s%% · Confianza %s" % [str(stats.win_rate), str({"low": "baja", "medium": "media", "high": "alta"}.get(str(stats.get("confidence", "low")), "baja"))], content)
	_label("2. Crea una tabla · %d/16 cartas elegidas" % selected_copies.size(), content)
	var ordered_names: Array[String] = []
	for id in selected_copies:
		for copy in available:
			if copy.id == id: ordered_names.append("%d. %s" % [ordered_names.size() + 1, copy.name])
	_label("Orden de la tabla: de izquierda a derecha, fila por fila.", content)
	if not ordered_names.is_empty(): _label(" · ".join(ordered_names), content)
	var unique_available: Dictionary = {}
	for copy in available: unique_available[int(copy.number)] = true
	if unique_available.size() < 16:
		_label("Tienes %d cartas diferentes libres; necesitas 16. Abre sobrecitos en Colección o desmonta una tabla para liberar sus cartas." % unique_available.size(), content)
	_label("Nombre de la tabla", content)
	var input := LineEdit.new(); input.text = board_name; input.max_length = 50
	input.placeholder_text = "Ejemplo: Mi equipo del Manantial"; input.custom_minimum_size.y = 56; input.accessibility_name = "Nombre de la tabla"; input.editable = not blocked
	input.text_changed.connect(func(value: String): board_name = value); content.add_child(input)
	var grid := GridContainer.new(); grid.name = "CopyGrid"; grid.columns = clampi(int(size.x / 180.0), 1, 3); grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL; content.add_child(grid)
	for copy in available:
		var cell := VBoxContainer.new(); cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL; grid.add_child(cell)
		if number_texture.is_valid():
			var texture: Variant = number_texture.call(int(copy.number))
			if texture is Texture2D:
				var art := TextureRect.new(); art.texture = texture
				art.custom_minimum_size = Vector2(80, 100); art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
				art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; cell.add_child(art)
		var chosen: bool = copy.id in selected_copies
		var duplicate_identity := false
		for other in available:
			if other.id in selected_copies and other.number == copy.number and other.id != copy.id: duplicate_identity = true
		_label("%s · Copia #%d" % [copy.name, copy.serial_number], cell)
		var select_button := _button("Quitar" if chosen else "Elegir", toggle_copy.bind(copy), blocked or (not chosen and (duplicate_identity or selected_copies.size() >= 16)), cell)
		select_button.set_meta("focus_key", str(copy.id))
		select_button.accessibility_name = ("Quitar " if chosen else "Elegir ") + str(copy.name)
		select_button.toggle_mode = true; select_button.button_pressed = chosen
		if duplicate_identity: _label("Ya elegiste esta carta", cell)
		elif not chosen and selected_copies.size() >= 16: _label("Tabla completa", cell)
	if selected_copies.size() < 16: _label("Elige %d cartas más para crear la tabla." % (16 - selected_copies.size()), content)
	var create_button := _button("Crear tabla con estas 16 cartas", _create, blocked or selected_copies.size() != 16 or board_name.strip_edges().is_empty(), content)
	input.text_changed.connect(func(value: String): create_button.disabled = blocked or selected_copies.size() != 16 or value.strip_edges().is_empty())
