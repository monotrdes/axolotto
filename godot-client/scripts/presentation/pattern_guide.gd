class_name PatternGuide
extends Control
## Public rule illustration only; never decides whether a claim is accepted.

const NAMES := {"line": "Línea", "cuadrito": "Cuadrito", "esquinas": "Esquinas", "pocito": "Pocito", "cruz": "Cruz", "l_shape": "L", "z_shape": "Z", "cruz_diagonal": "X", "full_board": "Tabla completa"}
const DESCRIPTIONS := {
	"line": "Completa una fila, columna o diagonal de 4 cartas en una sola tabla.",
	"cuadrito": "Completa un bloque de 2 × 2 cartas en cualquier lugar de una tabla.",
	"esquinas": "Marca las cuatro esquinas de una tabla.",
	"pocito": "Marca las cuatro cartas del centro de una tabla.",
	"cruz": "Completa una fila y una columna que se crucen en una misma tabla.",
	"l_shape": "Completa una fila y una columna de los bordes formando una L.",
	"z_shape": "Completa las filas de arriba y abajo y las dos cartas centrales de una diagonal.",
	"cruz_diagonal": "Completa las dos diagonales en una misma tabla.",
	"full_board": "Marca las 16 cartas de una misma tabla."
}
var pattern := "line"
var variant_index := 0

func _init() -> void:
	custom_minimum_size = Vector2(104, 104)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

static func routes(kind: String) -> Array:
	var rows: Array = []
	var columns: Array = []
	for index in range(4):
		rows.append([index * 4, index * 4 + 1, index * 4 + 2, index * 4 + 3])
		columns.append([index, index + 4, index + 8, index + 12])
	match kind:
		"line": return rows + columns + [[0, 5, 10, 15], [3, 6, 9, 12]]
		"cuadrito":
			var squares: Array = []
			for cell in [0, 1, 2, 4, 5, 6, 8, 9, 10]: squares.append([cell, cell + 1, cell + 4, cell + 5])
			return squares
		"cruz":
			var crosses: Array = []
			for row in rows:
				for column in columns:
					var cells: Array = row.duplicate()
					for cell in column:
						if not cells.has(cell): cells.append(cell)
					crosses.append(cells)
			return crosses
		"esquinas": return [[0, 3, 12, 15]]
		"pocito": return [[5, 6, 9, 10]]
		"l_shape": return [[0, 1, 2, 3, 4, 8, 12], [0, 1, 2, 3, 7, 11, 15], [0, 4, 8, 12, 13, 14, 15], [3, 7, 11, 12, 13, 14, 15]]
		"z_shape": return [[0, 1, 2, 3, 6, 9, 12, 13, 14, 15], [0, 1, 2, 3, 5, 10, 12, 13, 14, 15]]
		"cruz_diagonal": return [[0, 3, 5, 6, 9, 10, 12, 15]]
		"full_board": return [range(16)]
		_: return []

func configure(kind: String) -> void:
	pattern = kind
	variant_index = 0
	accessibility_name = str(NAMES.get(kind, "Figura")) + ". " + str(DESCRIPTIONS.get(kind, "Consulta las reglas de este nivel."))
	queue_redraw()

func next_variant() -> void:
	var options := routes(pattern)
	if not options.is_empty(): variant_index = (variant_index + 1) % options.size()
	queue_redraw()

func _draw() -> void:
	var options := routes(pattern)
	var active: Array = options[variant_index % options.size()] if not options.is_empty() else []
	var unit := minf(size.x, size.y) / 4.0
	for cell in range(16):
		var cell_origin := Vector2(cell % 4, floori(float(cell) / 4.0)) * unit
		draw_style_box(_box(active.has(cell)), Rect2(cell_origin + Vector2(2, 2), Vector2.ONE * (unit - 4)))

func _box(active: bool) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = Color("e7bc77") if active else Color("233b40")
	style.set_corner_radius_all(4)
	return style
