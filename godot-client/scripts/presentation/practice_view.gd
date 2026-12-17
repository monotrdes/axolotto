class_name PracticeView
extends VBoxContainer
## Local tutorial only; no campaign result, grant or inventory mutation.

signal completed
var board: Dictionary = {}
var catalog: Dictionary = {}
var target_cells := [0, 1, 2, 3]
var buenas_button: Button
var has_finished := false
var index := 0
var marks: Array[int] = []
var texture_for: Callable
var instruction: Label
var feedback: Label
var buttons: Array[Button] = []

func configure(value: Dictionary, cards: Dictionary, textures: Callable) -> void:
	board = value
	catalog = cards
	texture_for = textures
	var heading := Label.new()
	add_theme_constant_override("separation", 12)
	heading.text = "Aprende a jugar · Completa una fila sin prisa"
	heading.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(heading)
	var explanation := Label.new()
	explanation.text = "Lee la carta indicada y búscala en tu tabla. Puedes equivocarte y volver a intentar; esta práctica no cambia tu aventura."
	explanation.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(explanation)
	instruction = Label.new()
	instruction.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(instruction)
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	add_child(grid)
	for cell in range(16):
		var id := int(board.card_ids[cell])
		var card: Dictionary = catalog[id]
		var button := Button.new()
		button.custom_minimum_size = Vector2(72, 118)
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.accessibility_name = str(card.name)
		button.tooltip_text = str(card.name)
		button.pressed.connect(mark.bind(cell))
		var face := VBoxContainer.new()
		face.add_theme_constant_override("separation", 2)
		face.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		face.mouse_filter = Control.MOUSE_FILTER_IGNORE
		button.add_child(face)
		var image: TextureRect = texture_for.call(id, Vector2(48, 72))
		face.add_child(image)
		var label := Label.new()
		label.text = str(card.name)
		label.add_theme_font_size_override("font_size", 15)
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		label.mouse_filter = Control.MOUSE_FILTER_IGNORE
		face.add_child(label)
		grid.add_child(button)
		buttons.append(button)
	feedback = Label.new()
	feedback.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(feedback)
	buenas_button = Button.new()
	buenas_button.text = "¡Buenas!"
	buenas_button.accessibility_name = "Buenas: confirmar mi figura completa"
	buenas_button.custom_minimum_size.y = 64
	buenas_button.disabled = true
	buenas_button.pressed.connect(call_buenas)
	add_child(buenas_button)
	_update_instruction()

func mark(cell: int) -> void:
	if index >= target_cells.size():
		return
	if cell != target_cells[index]:
		feedback.text = "Busca la carta indicada. En esta práctica puedes intentarlo otra vez."
		return
	marks.append(cell)
	buttons[cell].disabled = true
	for face_child in buttons[cell].get_child(0).get_children():
		if face_child is Label:
			face_child.text = "✓ " + face_child.text
	buttons[cell].modulate = Color(0.55, 0.9, 0.75)
	buttons[cell].accessibility_name += ", marcada"
	feedback.text = "¡Correcto! Sigue con la próxima carta."
	index += 1
	_update_instruction()
	if index == target_cells.size():
		buenas_button.disabled = false

func call_buenas() -> void:
	if index < target_cells.size() or has_finished:
		return
	has_finished = true
	buenas_button.disabled = true
	instruction.text = "¡Práctica completada! En cada fase, completa la figura indicada en una sola tabla y pulsa ¡Buenas! antes que el rival."
	feedback.text = "Tu fila fue confirmada. Algunas fases piden una fila, columna o diagonal; otras piden figuras distintas. Revisa siempre el objetivo."
	completed.emit()

func _update_instruction() -> void:
	if index >= target_cells.size():
		instruction.text = "¡Completaste una fila! Ahora pulsa ¡Buenas! para confirmar tu figura. Las cuatro cartas deben estar en la misma tabla."
	else:
		var id := int(board.card_ids[target_cells[index]])
		instruction.text = "Paso %d de %d · Busca y marca %s" % [index + 1, target_cells.size(), str(catalog[id].name)]
