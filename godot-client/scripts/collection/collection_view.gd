class_name CollectionView
extends VBoxContainer
var repository: CollectionRepository
var card_texture: Callable
var readonly := false
var filter := "all"
var expanded_cards: Dictionary = {}
var _render_revision := 0

func _preserve_scroll(scroll: ScrollContainer, saved_position: int, revision: int) -> void:
	await get_tree().process_frame
	await get_tree().process_frame
	if is_instance_valid(scroll) and is_inside_tree() and revision == _render_revision:
		scroll.scroll_vertical = saved_position

func _ready() -> void:
	resized.connect(_resize_grids)

func _resize_grids() -> void:
	for grid in find_children("CardGrid", "GridContainer", true, false):
		grid.columns = clampi(int(size.x / 180.0), 1, 3)

func _restore_focus(key: String) -> void:
	for button in find_children("*", "Button", true, false):
		if button.get_meta("focus_key", "") == key and not button.disabled:
			button.grab_focus()
			return

func configure(value: CollectionRepository, texture: Callable = Callable(), fixtures_only := false) -> void:
	if repository != null and repository.updated.is_connected(render):
		repository.updated.disconnect(render)
	repository = value; card_texture = texture; readonly = fixtures_only
	repository.updated.connect(render)
	render()

func _label(value: String) -> Label:
	var label := Label.new()
	label.text = value; label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	add_child(label)
	return label

func _button(value: String, action: Callable, disabled := false) -> Button:
	var button := Button.new()
	button.text = value; button.custom_minimum_size.y = 72; button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	button.accessibility_name = value
	button.set_meta("focus_key", value)
	button.disabled = disabled; button.pressed.connect(action); add_child(button)
	return button

func _art(number: int, parent: Control) -> void:
	if not card_texture.is_valid():
		return
	var texture: Variant = card_texture.call(number)
	if texture is Texture2D:
		var art := TextureRect.new()
		art.texture = texture; art.custom_minimum_size = Vector2(90, 120)
		art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		parent.add_child(art)

func toggle_details(number: int) -> void:
	if expanded_cards.has(number): expanded_cards.erase(number)
	else: expanded_cards[number] = true
	render()

func visible_cards() -> Array:
	var cards: Array = []
	for card in repository.inventory.get("cards", []):
		if filter == "owned" and int(card.total) == 0:
			continue
		if filter == "new" and card.discovered:
			continue
		cards.append(card)
	return cards

func set_filter(value: String) -> void:
	if value in ["all", "owned", "new"]:
		filter = value; render()

func render() -> void:
	_render_revision += 1
	var ancestor := get_parent()
	while ancestor != null and not ancestor is ScrollContainer: ancestor = ancestor.get_parent()
	if ancestor is ScrollContainer: _preserve_scroll(ancestor, ancestor.scroll_vertical, _render_revision)
	var focused := get_viewport().gui_get_focus_owner() if is_inside_tree() else null
	var focus_key := str(focused.get_meta("focus_key", "")) if focused != null and is_ancestor_of(focused) else ""
	if not focus_key.is_empty(): call_deferred("_restore_focus", focus_key)
	for child in get_children():
		remove_child(child); child.queue_free()
	if repository == null:
		return
	_label("Tu colección")
	if not repository.error.is_empty():
		_label(repository.error)
		if repository.pending.is_empty():
			_button("Volver a cargar", repository.load, repository.busy or readonly)
	if not repository.pending.is_empty():
		_label("Hay una solicitud pendiente. Recupérala antes de abrir u obtener otro sobrecito.")
		_button("Recuperar solicitud pendiente", repository.retry_pending, repository.busy or readonly)
	if repository.busy:
		_label("Ordenando tu álbum…")
	if not repository.opening.is_empty():
		_render_opening()
		return
	if repository.inventory.is_empty():
		if not repository.busy and repository.error.is_empty():
			_label("Tu álbum todavía no está cargado.")
			_button("Cargar colección", repository.load, readonly)
		return
	var inventory := repository.inventory
	_label("%d de 54 cartas descubiertas" % int(inventory.get("discovered", 0)))
	var coins: Dictionary = inventory.get("coins", {})
	_label("%d monedas · Se ganan jugando; no se compran ni transfieren." % int(coins.get("balance", 0)))
	_button("Obtener sobrecito · %d monedas" % int(coins.get("pack_cost", 0)), repository.buy_pack, readonly or repository.busy or not repository.pending.is_empty() or not repository.can_obtain_pack())
	var cost := int(coins.get("pack_cost", 0))
	var balance := int(coins.get("balance", 0))
	if cost <= 0:
		_label("Los sobrecitos no están disponibles en este momento.")
	elif balance < cost:
		_label("Te faltan %d monedas. Sigue jugando para conseguirlas." % (cost - balance))
	_label("Sobrecitos sin abrir")
	var sealed_count := 0
	for pack in inventory.get("packs", []):
		if pack.status == "sealed":
			sealed_count += 1
			_button("Abrir %s · %d cartas" % [pack.title, int(pack.card_count)], repository.open_pack.bind(str(pack.id)), readonly or repository.busy or not repository.pending.is_empty())
	if sealed_count == 0: _label("No tienes sobrecitos pendientes de abrir.")
	_label("Álbum · Las copias libres se pueden usar en el taller.")
	for option in [["all", "Todas"], ["owned", "Mis cartas"], ["new", "Por descubrir"]]:
		var button := _button(str(option[1]), set_filter.bind(str(option[0])))
		button.toggle_mode = true
		button.button_pressed = filter == option[0]
	if visible_cards().is_empty(): _label("No hay cartas en este filtro. Prueba con Todas.")
	var grid := GridContainer.new()
	grid.name = "CardGrid"; grid.columns = clampi(int(size.x / 180.0), 1, 3); grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL; add_child(grid)
	for card in visible_cards():
		var cell := VBoxContainer.new()
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL; grid.add_child(cell)
		if card.discovered:
			_art(int(card.number), cell)
		var name_label := Label.new()
		name_label.text = str(card.name) if card.discovered else "Por descubrir"
		name_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; cell.add_child(name_label)
		name_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var counts := Label.new()
		counts.text = "%d copias\n%d libres · %d en tablas" % [int(card.total), int(card.available), int(card.locked)]
		counts.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; cell.add_child(counts)
		counts.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		for copy in card.get("copies", []) if expanded_cards.has(int(card.number)) else card.get("copies", []).slice(0, 3):
			var serial := Label.new()
			serial.text = "#%d · %s" % [int(copy.serial_number), "Libre" if copy.status == "available" else "En tabla"]
			serial.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			serial.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			cell.add_child(serial)
		if card.get("copies", []).size() > 3:
			var details := Button.new()
			details.text = "Ver menos" if expanded_cards.has(int(card.number)) else "Ver %d copias" % card.copies.size()
			details.custom_minimum_size.y = 72
			details.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			details.set_meta("focus_key", "copies:" + str(card.number))
			details.accessibility_name = details.text + " de " + str(card.name)
			details.pressed.connect(toggle_details.bind(int(card.number)))
			cell.add_child(details)

func _render_opening() -> void:
	var opening := repository.opening
	if opening.stage == "sealed":
		_label("¡Tu sobrecito está listo! Abre el sello para descubrir tus cartas.")
		_button("Toca para romper el sello", repository.advance_opening)
	elif opening.stage == "revealing":
		_label("Carta %s de %s" % [opening.index + 1, opening.copies.size()])
		_render_copy(opening.copies[opening.index])
		_button("Siguiente carta" if opening.index + 1 < opening.copies.size() else "Ver resumen", repository.advance_opening)
	else:
		_label("¡%d cartas añadidas a tu colección!" % opening.copies.size())
		for copy in opening.copies:
			_render_copy(copy)
		_button("Volver a mi colección", repository.close_opening)
	if opening.stage != "summary":
		_button("Ver resumen", repository.summarize_opening)

func _render_copy(copy: Dictionary) -> void:
	var family := str({"red": "Rojo", "blue": "Azul", "green": "Verde", "yellow": "Amarillo", "purple": "Morado", "orange": "Naranja"}.get(str(copy.get("color_family", "")), ""))
	_art(int(copy.identity_number), self)
	var discovery := "¡Nueva!" if copy.get("is_new", false) else ("Copia adicional %d" % (int(copy.owned_before) + 1) if copy.has("owned_before") else "Copia de colección")
	_label("%s · %s\nCopia #%d · %s" % [copy.name, discovery, int(copy.serial_number), family])
