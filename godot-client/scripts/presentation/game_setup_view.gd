class_name GameSetupView
extends VBoxContainer
## Select public server-owned equipment IDs; the server validates availability.

signal play_requested(options: Dictionary)
var bootstrap: Dictionary
var level: Dictionary
var selected_boards: Array[int] = []
var board_buttons: Dictionary = {}
var companion: OptionButton
var aid: OptionButton
var comfortable: CheckBox
var status: Label
var slots := 1
var play_button: Button
var aid_description: Label

const AID_NAMES := {"flash": "Destello", "radar": "Radar", "breath": "Respiro", "protection": "Protección", "auto_mark": "Marcado automático", "auto_mark_short": "Marcado breve", "luck": "Buena suerte"}
const AID_DESCRIPTIONS := {"flash": "Resalta por unos segundos las cartas cantadas que puedes marcar.", "radar": "Te ayuda a localizar cartas pendientes durante unos segundos.", "breath": "Añade dos segundos antes de la siguiente carta.", "protection": "Protege de un error de marcado.", "auto_mark": "Marca automáticamente las cartas cantadas durante esta partida.", "auto_mark_short": "Marca automáticamente durante las próximas dos cartas.", "luck": "Marca una carta ya cantada que aún te falta."}

func configure(data: Dictionary, episode: Dictionary, favorite: Dictionary = {}) -> void:
	bootstrap = data
	level = episode
	slots = clampi(int(data.campaign.get("player_board_slots", 1)), 1, 4)
	add_theme_constant_override("separation", 12)
	_label("Prepara tu partida")
	var phase_names := PackedStringArray()
	for phase in level.get("phases", []): phase_names.append(str(PatternGuide.NAMES.get(str(phase), "Figura")))
	if not phase_names.is_empty():
		_label("Objetivo: " + " → ".join(phase_names))
		_label("Completa cada figura en una sola tabla y canta ¡Buenas! para avanzar.")
	_label("Elige de 1 a %d tablas. Más tablas te dan más oportunidades, pero tendrás más cartas que revisar." % slots)
	_label("Tu Axolotito")
	companion = OptionButton.new()
	companion.accessibility_name = "Axolotito para la partida"
	companion.custom_minimum_size.y = 64
	for axo in data.axolotitos:
		companion.add_item(str(axo.name), int(axo.id))
		if int(favorite.get("axolotito_id", data.starter.axo_id)) == int(axo.id):
			companion.select(companion.item_count - 1)
	add_child(companion)
	_label("Tus tablas")
	for board in data.boards:
		var id := int(board.id)
		var checkbox := CheckBox.new()
		checkbox.text = str(board.name)
		checkbox.accessibility_name = "Tabla: " + str(board.name)
		checkbox.custom_minimum_size.y = 64
		board_buttons[id] = checkbox
		add_child(checkbox)
		if favorite.get("board_ids", [int(data.starter.board_id)]).has(id) and selected_boards.size() < slots:
			selected_boards.append(id)
			checkbox.button_pressed = true
		checkbox.toggled.connect(func(enabled: bool): select_board(id, enabled))
	if selected_boards.is_empty() and not data.boards.is_empty():
		var first := int(data.boards[0].id)
		selected_boards.append(first)
		board_buttons[first].set_pressed_no_signal(true)
	_label("Una ayuda opcional · podrás activarla durante la partida")
	aid = OptionButton.new()
	aid.accessibility_name = "Ayuda para la partida"
	aid.custom_minimum_size.y = 64
	aid.add_item("Sin ayuda")
	for powerup in level.get("available_powerups", []):
		aid.add_item(str(AID_NAMES.get(str(powerup), "Ayuda disponible")))
		aid.set_item_metadata(aid.item_count - 1, str(powerup))
		if favorite.get("powerups", []).has(powerup):
			aid.select(aid.item_count - 1)
	add_child(aid)
	aid_description = _label("")
	aid.item_selected.connect(func(_selected: int): _update_aid_description())
	_update_aid_description()
	comfortable = CheckBox.new()
	comfortable.text = "Ritmo cómodo"
	comfortable.custom_minimum_size.y = 64
	comfortable.button_pressed = favorite.get("pace_mode", "normal") == "comfortable"
	add_child(comfortable)
	_label("Ritmo cómodo deja más tiempo para encontrar cada carta. Puedes cambiarlo antes de empezar.")
	status = _label("")
	var play := Button.new()
	play_button = play
	play.text = "Empezar partida"
	play.accessibility_name = play.text
	play.custom_minimum_size.y = 72
	play.pressed.connect(func():
		if selected_boards.is_empty():
			status.text = "Elige al menos una tabla."
		else:
			play_requested.emit(options())
	)
	add_child(play)
	_label("Usaremos esta selección en tus próximas partidas durante esta sesión.")
	if not level.get("star_objectives", []).is_empty():
		var objectives := VBoxContainer.new()
		objectives.visible = false
		var details := Button.new()
		details.text = "Cómo conseguir las estrellas"
		details.custom_minimum_size.y = 72
		details.pressed.connect(func(): objectives.visible = not objectives.visible)
		add_child(details)
		add_child(objectives)
		for objective in level.star_objectives:
			var explanation := Label.new()
			explanation.text = "★ " + str(objective)
			explanation.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			objectives.add_child(explanation)
	_update_selection()

func select_board(id: int, enabled: bool) -> bool:
	if not board_buttons.has(id):
		return false
	if enabled:
		if selected_boards.has(id):
			return true
		if selected_boards.size() >= slots:
			board_buttons[id].set_pressed_no_signal(false)
			status.text = "Ya seleccionaste tus %d tablas disponibles." % slots
			return false
		selected_boards.append(id)
	else:
		selected_boards.erase(id)
	_update_selection()
	return true

func _update_selection() -> void:
	if status == null:
		return
	status.text = "Elige al menos una tabla para empezar." if selected_boards.is_empty() else "%d de %d tablas seleccionadas" % [selected_boards.size(), slots]
	if play_button != null:
		play_button.disabled = selected_boards.is_empty() or companion.item_count == 0

func _update_aid_description() -> void:
	aid_description.text = "Juega sin ayudas adicionales." if aid.selected <= 0 else str(AID_DESCRIPTIONS.get(str(aid.get_selected_metadata()), "Activa esta ayuda durante la partida."))

func options() -> Dictionary:
	var powerups: Array = []
	if aid.selected > 0:
		powerups.append(str(aid.get_selected_metadata()))
	return {"level_id": int(level.id), "axolotito_id": companion.get_selected_id(), "board_ids": selected_boards.duplicate(), "powerups": powerups, "pace_mode": "comfortable" if comfortable.button_pressed else "normal", "mode": "campaign"}

func _label(text: String) -> Label:
	var label := Label.new()
	label.text = text
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	add_child(label)
	return label
