extends Control
## Native presentation only. Every live result comes from FastAPI.

@export var preview_mode := false
@export_enum("match", "collection", "today", "practice", "workshop", "story") var preview_section := "match"

const PATTERNS := {"line": "Línea", "cuadrito": "Cuadrito", "esquinas": "Esquinas", "pocito": "Pocito", "cruz": "Cruz", "l_shape": "L", "z_shape": "Z", "cruz_diagonal": "X", "full_board": "Tabla completa"}
const STEPS := ["egg", "axo", "board", "practice", "complete"]
const PREVIEW_FILES := ["session_started", "session_drawn", "session_marked", "session_paused", "session_resumed", "session_phase", "session_enemy_buenas", "session_victory", "session_finished"]
var config := ClientConfig.new()
var api := ApiClient.new()
var auth := AuthSession.new()
var match_session := CampaignSession.new()
var collection_repository := CollectionRepository.new()
var workshop_repository := WorkshopRepository.new()
var story := StoryCatalog.new()
var bootstrap: Dictionary = {}
var cards: Dictionary = {}
var assets: Dictionary = {}
var textures: Dictionary = {}
var body: VBoxContainer
var notice: Label
var title: Label
var root_box: VBoxContainer
var email: LineEdit
var otp: LineEdit
var screen := "login"
var last_card := -1
var selected_board := 0
var reduced_motion := false
var voice_enabled := false
var ui_busy := false
var favorite_setup: Dictionary = {}
var preview_index := 2
var epoch := 0
var clock_label: Label
var received_at := 0.0
var draw_signature := ""
var status_label: Label
var retry_button: Button
var recovery_button: Button
var scroll: ScrollContainer
var navigation: HBoxContainer
var back_button: Button
var match_dock: VBoxContainer
var busy_buttons: Array[Button] = []
var match_action_buttons: Array[Button] = []
var board_grid: GridContainer
var board_cells: Array[Button] = []
var last_session_id := ""
var story_reading_only := true
var story_level: Dictionary = {}
var otp_requested := false
var otp_email := ""
var history_expanded := false
var poll_failed := false
var rendering_generation := 0
var workshop_draft: Dictionary = {}
var pattern_variants: Dictionary = {}
var rendered_match_status := ""

const STATE_NAMES := {"active": "En juego", "paused": "Partida en pausa", "phase": "Figura completada", "enemy_buenas": "El guardián cantó ¡Buenas!", "finished": "Partida terminada"}
const RESULT_NAMES := {"victory": "¡Ganaste esta partida!", "defeat": "Esta vez ganó el guardián", "abandoned": "Dejaste esta partida"}
const STEP_NAMES := {"not_started": "Bienvenida", "egg": "Conoce a tu compañero", "axo": "Ponle nombre", "board": "Conoce tu tabla", "practice": "Practica ¡Buenas!", "complete": "Todo listo"}

func _ready() -> void:
	get_tree().auto_accept_quit = false
	add_child(api)
	add_child(auth)
	add_child(match_session)
	_build_shell()
	_load_preferences()
	if FileAccess.file_exists("res://data/card_assets.json"):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/card_assets.json"))
		if parsed is Dictionary:
			assets = parsed
	match_session.snapshot_changed.connect(_snapshot_changed)
	match_session.operation_failed.connect(_operation_failed)
	match_session.busy_changed.connect(_match_busy_changed)
	auth.signed_out.connect(_signed_out)
	collection_repository.configure(api)
	collection_repository.authentication_required.connect(func(): _operation_failed({"status": 401, "error": "Vuelve a entrar para recuperar tu colección."}))
	workshop_repository.configure(api)
	workshop_repository.authentication_required.connect(func(): _operation_failed({"status": 401, "error": "Vuelve a entrar para recuperar el taller."}))
	workshop_repository.changed.connect(_refresh_equipment)
	if preview_mode:
		bootstrap = _fixture("bootstrap")
		_index_catalog()
		match preview_section:
			"collection": _show_collection()
			"today": _show_today()
			"practice": _show_practice_preview()
			"workshop": _show_workshop()
			"story": _show_story_book()
			_: _show_match(_fixture(PREVIEW_FILES[preview_index]))
	else:
		var result := config.load_config()
		api.configure(config)
		auth.configure(api, config)
		match_session.configure(api)
		_show_login()
		if not result.ok:
			_set_notice(str(result.error))
			_show_configuration()

func _build_shell() -> void:
	var skin := Theme.new()
	skin.default_font_size = 26
	var panel := _style(Color("172c30"), Color("587873"))
	skin.set_stylebox("normal", "Button", panel)
	skin.set_stylebox("hover", "Button", _style(Color("24504c"), Color("e7bc77")))
	skin.set_stylebox("pressed", "Button", _style(Color("47785f"), Color("e7bc77")))
	skin.set_stylebox("disabled", "Button", _style(Color("182626"), Color("304440")))
	var focus_style := _style(Color(0, 0, 0, 0), Color("fff1b8"))
	focus_style.set_border_width_all(4)
	skin.set_stylebox("focus", "Button", focus_style)
	skin.set_stylebox("focus", "LineEdit", focus_style)
	skin.set_stylebox("normal", "LineEdit", panel)
	skin.set_color("font_color", "LineEdit", Color("f3ead7"))
	skin.set_color("font_color", "Button", Color("f3ead7"))
	skin.set_color("font_disabled_color", "Button", Color("a4b8ad"))
	skin.set_color("font_color", "Label", Color("eee4cf"))
	skin.set_constant("separation", "VBoxContainer", 16)
	skin.set_constant("separation", "HBoxContainer", 12)
	theme = skin
	var background := ColorRect.new()
	background.color = Color("0b171d")
	background.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	background.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(background)
	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for side in ["left", "right", "top", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, 24)
	add_child(margin)
	root_box = VBoxContainer.new()
	margin.add_child(root_box)
	var eyebrow := _label("AXOLOTTO · EL FESTIVAL LUNAR", 20)
	eyebrow.add_theme_color_override("font_color", Color("e7bc77"))
	root_box.add_child(eyebrow)
	back_button = Button.new()
	back_button.text = "‹ Volver"
	back_button.custom_minimum_size.y = 64
	back_button.accessibility_name = "Volver a la pantalla anterior"
	back_button.pressed.connect(_go_back)
	root_box.add_child(back_button)
	title = _label("El Festival Lunar", 36)
	root_box.add_child(title)
	if preview_mode:
		root_box.add_child(_label("VISTA DE CONTRATOS · Solo lectura · Sin cuenta ni progreso", 18))
	notice = _label("", 20)
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	notice.add_theme_color_override("font_color", Color("ffd397"))
	notice.visible = false
	root_box.add_child(notice)
	scroll = ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.follow_focus = true
	scroll.resized.connect(_resize_board)
	root_box.add_child(scroll)
	body = VBoxContainer.new()
	body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(body)
	match_dock = VBoxContainer.new()
	root_box.add_child(match_dock)
	navigation = HBoxContainer.new()
	navigation.name = "MainNavigation"
	for section in [["Viaje", "map"], ["Cartas", "collection"], ["Taller", "workshop"], ["Hoy", "today"]]:
		var tab := _button(str(section[0]), _navigate.bind(str(section[1])), navigation)
		tab.add_theme_font_size_override("font_size", 20)
		tab.set_meta("section", section[1])
	root_box.add_child(navigation)
	var footer := _label("Tu aventura y tu colección son gratuitas", 18)
	footer.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	root_box.add_child(footer)

func _style(fill: Color, border: Color) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.border_color = border
	style.set_border_width_all(2)
	style.set_corner_radius_all(14)
	style.content_margin_left = 12
	style.content_margin_right = 12
	style.content_margin_top = 10
	style.content_margin_bottom = 10
	return style

func _label(text: String, font_size: int = 24) -> Label:
	var label := Label.new()
	label.text = text
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.add_theme_font_size_override("font_size", font_size)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return label

func _button(text: String, callback: Callable, parent: Node = null) -> Button:
	var button := Button.new()
	button.text = text
	button.custom_minimum_size.y = 72
	button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.pressed.connect(func():
		if not ui_busy: callback.call()
	)
	button.accessibility_name = text
	(parent if parent != null else body).add_child(button)
	return button

func _field(placeholder: String, value: String = "") -> LineEdit:
	body.add_child(_label(placeholder, 22))
	var field := LineEdit.new()
	field.placeholder_text = placeholder
	field.text = value
	field.custom_minimum_size.y = 64
	field.accessibility_name = placeholder
	body.add_child(field)
	return field

func _clear(view: String, heading: String) -> void:
	if screen == "workshop" and not preview_mode:
		for child in body.get_children():
			if child is WorkshopView: workshop_draft = child.export_draft()
	rendering_generation += 1
	screen = view
	title.text = heading
	_set_notice("")
	scroll.scroll_vertical = 0
	back_button.visible = view not in ["login", "map"]
	navigation.visible = view in ["map", "collection", "workshop", "today", "settings"] or (view == "story" and story_reading_only)
	for tab in navigation.get_children():
		tab.disabled = str(tab.get_meta("section")) == view
		if str(tab.get_meta("section")) == view: tab.add_theme_stylebox_override("disabled", _style(Color("326c53"), Color("e7bc77")))
		else: tab.remove_theme_stylebox_override("disabled")
	for action_button in match_dock.get_children():
		match_dock.remove_child(action_button)
		action_button.queue_free()
	match_dock.visible = view == "match"
	board_grid = null
	board_cells.clear()
	match_action_buttons.clear()
	clock_label = null
	status_label = null
	retry_button = null
	recovery_button = null
	for child in body.get_children():
		body.remove_child(child)
		child.queue_free()

func _set_notice(text: String) -> void:
	notice.text = text
	notice.visible = not text.is_empty()

func _operation_failed(result: Dictionary) -> void:
	poll_failed = screen == "match" and match_session.pending.is_empty()
	_set_notice(_friendly_error(result))
	if not match_session.pending.is_empty() and not is_instance_valid(retry_button):
		retry_button = _button("Comprobar y reintentar", func(): await match_session.retry_pending(), match_dock if screen == "match" else body)
	if result.get("status", 0) == 401 and not is_instance_valid(recovery_button):
		match_session.set_suspended(true)
		recovery_button = _button("Volver a entrar a mi cuenta", func(): auth.logout())

func _show_login() -> void:
	_clear("login", "Vuelve a la aventura")
	_region("region-manantial")
	if config.permits_local_identity():
		body.add_child(_label("Cuenta de prueba local\nTu aventura se guarda en esta computadora. No necesitas correo para empezar."))
		_button("Entrar en la cuenta local", _login_local)
		_button("Configurar conexión", _show_configuration)
		return
	body.add_child(_label("Entra con el mismo correo que usas en la web. Tus cartas y tu viaje siguen en tu cuenta."))
	email = _field("Correo electrónico")
	email.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_EMAIL_ADDRESS
	_button("Recibir código", _request_otp)
	otp = _field("Código del correo")
	otp.editable = otp_requested
	otp.max_length = 10
	otp.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_NUMBER
	var enter := _button("Entrar con mi código", _verify_otp)
	enter.name = "VerifyCodeButton"
	enter.disabled = not otp_requested
	otp.text_submitted.connect(func(_value: String): _verify_otp())
	body.add_child(_label("Primera versión: acceso por código. La sesión se guarda solo mientras la aplicación esté abierta.", 20))
	_button("Recuperar una cuenta anterior en la web", func(): OS.shell_open(config.web_base_url + "/play/campaign/recover"))
	_button("Configurar conexión", _show_configuration)

func _login_local() -> void:
	if ui_busy:
		return
	var ticket := epoch
	_set_ui_busy(true, "Abriendo tu aventura…")
	var result := await auth.login_local()
	if ticket != epoch: return
	_set_ui_busy(false)
	if result.ok:
		match_session.set_suspended(false)
		await _load_bootstrap()
	else:
		_operation_failed(result)

func _show_configuration() -> void:
	_clear("configuration", "Conexión del cliente")
	body.add_child(_label("Solo URLs y clave pública de Supabase. Nunca pegues una service-role ni una clave privada.", 22))
	var api_field := _field("API HTTPS terminada en /api/v1", config.api_base_url)
	var web_field := _field("URL de la web", config.web_base_url)
	var supabase_field := _field("URL de Supabase", config.supabase_url)
	var key_field := _field("Clave pública de Supabase", config.supabase_public_key)
	var local_mode := CheckBox.new()
	local_mode.text = "SQLite local · Solo desarrollo en esta computadora"
	local_mode.visible = OS.has_feature("debug")
	local_mode.button_pressed = config.auth_mode == "local_development"
	body.add_child(local_mode)
	supabase_field.editable = not local_mode.button_pressed
	key_field.editable = not local_mode.button_pressed
	local_mode.toggled.connect(func(local: bool):
		supabase_field.editable = not local
		key_field.editable = not local
	)
	_button("Cancelar y volver", _show_login)
	_button("Guardar y volver", func():
		var use_local := OS.has_feature("debug") and local_mode.button_pressed
		var candidate := ClientConfig.new()
		candidate.api_base_url = api_field.text.strip_edges().trim_suffix("/")
		candidate.web_base_url = web_field.text.strip_edges().trim_suffix("/")
		candidate.allow_local_http = use_local
		candidate.auth_mode = "local_development" if use_local else "supabase"
		if not candidate.permits_url(candidate.api_base_url) or not candidate.api_base_url.ends_with("/api/v1") or (use_local and not candidate.permits_local_identity()):
			_set_notice("Revisa la dirección de la API. Debe terminar en /api/v1 y usar HTTPS; en pruebas locales usa 127.0.0.1.")
			api_field.grab_focus()
			return
		if not use_local and (not candidate.permits_url(candidate.web_base_url) or not candidate.permits_url(supabase_field.text.strip_edges())):
			_set_notice("Revisa las direcciones de la web y Supabase: deben usar HTTPS.")
			return
		if not use_local and not ClientConfig.is_public_supabase_key(key_field.text.strip_edges()):
			_set_notice("Usa una clave pública publishable o anon. No guardamos claves secretas.")
			return
		var file := FileAccess.open("user://client_config.json", FileAccess.WRITE)
		if file == null:
			_set_notice("No se pudo guardar la configuración.")
			return
		file.store_string(JSON.stringify({"api_base_url": api_field.text.strip_edges(), "web_base_url": web_field.text.strip_edges(), "supabase_url": "" if use_local else supabase_field.text.strip_edges(), "supabase_public_key": "" if use_local else key_field.text.strip_edges(), "allow_local_http": use_local, "auth_mode": "local_development" if use_local else "supabase"}))
		file.close()
		var result := config.load_config()
		if result.ok:
			api.configure(config)
			auth.configure(api, config)
			_show_login()
		_set_notice("Conexión guardada." if result.ok else str(result.error))
	)

func _request_otp() -> void:
	if ui_busy:
		return
	var address := email.text.strip_edges()
	if not address.contains("@") or address.ends_with("@") or address.begins_with("@"):
		_set_notice("Escribe tu correo completo, por ejemplo nombre@correo.com.")
		email.grab_focus()
		return
	var ticket := epoch
	_set_ui_busy(true, "Enviando el código a tu correo…")
	var result := await auth.request_otp(address)
	if ticket != epoch: return
	_set_ui_busy(false)
	if result.ok:
		otp_requested = true
		otp_email = address
		otp.editable = true
		var enter: Button = body.find_child("VerifyCodeButton", true, false)
		if enter != null: enter.disabled = false
		otp.grab_focus()
	_set_notice("Revisa tu correo y escribe el código." if result.ok else str(result.error))

func _verify_otp() -> void:
	if ui_busy:
		return
	if not otp_requested or email.text.strip_edges() != otp_email:
		_set_notice("Pide un código para este correo antes de entrar.")
		return
	if otp.text.strip_edges().is_empty():
		_set_notice("Escribe el código que recibiste por correo.")
		otp.grab_focus()
		return
	var ticket := epoch
	_set_ui_busy(true, "Comprobando tu código…")
	var result := await auth.verify_otp(email.text, otp.text)
	if ticket != epoch: return
	_set_ui_busy(false)
	if result.ok:
		match_session.set_suspended(false)
		await _load_bootstrap()
	else:
		_operation_failed(result)

func _load_bootstrap() -> void:
	var ticket := epoch
	_set_ui_busy(true, "Cargando tu aventura guardada…")
	var result := await api.request("/campaign-journey/bootstrap", HTTPClient.METHOD_POST)
	if ticket != epoch:
		return
	if not result.ok:
		_set_ui_busy(false)
		_operation_failed(result)
		if int(result.status) != 401: _button("Volver a cargar mi aventura", _load_bootstrap)
		return
	var problems := CampaignContract.validate_bootstrap(result.data)
	if not problems.is_empty():
		_set_ui_busy(false)
		_set_notice("La respuesta de campaña no es compatible. Conservamos tus datos en el servidor.")
		return
	bootstrap = result.data
	_index_catalog()
	if bootstrap.profile.get("profile_complete", false) and bootstrap.profile.onboarding_step == "complete" and not favorite_setup.has("board_ids"):
		var saved := await api.request("/campaign-journey/collection-v2")
		if ticket != epoch:
			return
		if saved.ok and workshop_repository._valid_inventory(saved.data):
			workshop_repository.inventory = saved.data.duplicate(true)
			_apply_saved_loadout(saved.data)
	_set_ui_busy(false)
	_set_notice("")
	if not bootstrap.profile.get("profile_complete", false):
		_show_profile()
	elif bootstrap.profile.onboarding_step != "complete":
		_show_onboarding()
	else:
		_show_map()

func _index_catalog() -> void:
	cards.clear()
	for card in bootstrap.get("catalog", []):
		cards[int(card.id)] = card

func _show_profile() -> void:
	_clear("profile", "Tu lugar en el festival")
	body.add_child(_label("Paso 1 de 2 · Tu perfil\nEsta versión está disponible a partir de los 13 años. Solo necesitamos un nombre para mostrar y tu grupo de edad.", 22))
	var nickname := _field("Cómo quieres que te llamemos", str(bootstrap.profile.get("nickname", "")))
	nickname.name = "ProfileNickname"
	nickname.max_length = 30
	var age := OptionButton.new()
	age.name = "ProfileAge"
	age.add_item("Selecciona tu grupo de edad")
	age.add_item("Menor de 13 años")
	age.add_item("De 13 a 17 años")
	age.add_item("18 años o más")
	age.custom_minimum_size.y = 64
	body.add_child(age)
	var terms := CheckBox.new()
	terms.name = "ProfileTerms"
	terms.text = "Acepto los términos"
	body.add_child(terms)
	_button("Leer términos", func(): OS.shell_open(config.web_base_url + "/terms"))
	var privacy := CheckBox.new()
	privacy.name = "ProfilePrivacy"
	privacy.text = "Acepto el aviso de privacidad"
	body.add_child(privacy)
	_button("Leer privacidad", func(): OS.shell_open(config.web_base_url + "/privacy"))
	var save := _button("Guardar perfil", func():
		if ui_busy:
			return
		if age.selected == 0 or nickname.text.strip_edges().is_empty() or not terms.button_pressed or not privacy.button_pressed:
			_set_notice("Completa tu nombre, grupo de edad y aceptación de documentos.")
			return
		if age.selected == 1:
			_set_notice("Esta versión aún no admite cuentas de menores de 13 años. Elige tu grupo real de edad.")
			return
		var ticket := epoch
		_set_ui_busy(true, "Guardando tu perfil…")
		var bands := ["unknown", "under_13", "teen_13_17", "adult_18_plus"]
		var result := await api.request("/campaign-journey/profile", HTTPClient.METHOD_PATCH, {"nickname": nickname.text.strip_edges(), "age_band": bands[age.selected], "terms_accepted": terms.button_pressed, "privacy_accepted": privacy.button_pressed})
		if ticket != epoch: return
		_set_ui_busy(false)
		if result.ok:
			await _load_bootstrap()
		else:
			_operation_failed(result)
	)
	save.name = "SaveProfileButton"

func _show_onboarding() -> void:
	_clear("onboarding", "Tu primer Axolotito")
	_region("region-manantial")
	var current := str(bootstrap.profile.onboarding_step)
	var at := STEPS.find(current)
	var next_step: String = STEPS[mini(at + 1, STEPS.size() - 1)]
	body.add_child(_label("Paso 2 de 2 · Aprende a jugar", 22))
	body.add_child(_label("Ya tienes un compañero y una tabla. Escucha cada carta, márcala si aparece en tu tabla y completa la figura para cantar ¡Buenas!"))
	body.add_child(_label("%d de 4 · %s" % [clampi(at + 1, 1, 4), str(STEP_NAMES.get(current, "Bienvenida"))], 20))
	var axo_name := _field("Nombre de tu Axolotito", str(bootstrap.axolotitos[0].name))
	axo_name.name = "CompanionName"
	axo_name.max_length = 30
	if current == "board":
		var practice := PracticeView.new()
		body.add_child(practice)
		practice.configure(bootstrap.boards[0], cards, _card_image)
		var finish := _button("Continuar después de la práctica", func(): await _save_onboarding("practice", axo_name.text))
		finish.disabled = true
		practice.completed.connect(func(): finish.disabled = false)
		_button("Saltar práctica opcional", func(): await _save_onboarding("practice", axo_name.text))
		return
	if current == "practice":
		body.add_child(_label("Ya conoces la mesa. En una partida el servidor confirma las marcas y la figura completada permite cantar ¡Buenas!"))
	_button("Comenzar aventura" if next_step == "complete" else "Continuar: " + str(STEP_NAMES.get(next_step, "Siguiente paso")), func():
		await _save_onboarding(next_step, axo_name.text)
	)

func _save_onboarding(step: String, axo_name: String) -> void:
	if ui_busy:
		return
	var ticket := epoch
	_set_ui_busy(true, "Guardando tu avance…")
	var result := await api.request("/campaign-journey/onboarding", HTTPClient.METHOD_POST, {"step": step, "axo_name": axo_name.strip_edges()})
	if ticket != epoch: return
	_set_ui_busy(false)
	if result.ok:
		await _load_bootstrap()
	else:
		_operation_failed(result)

func _show_map() -> void:
	_clear("map", "El Festival Lunar")
	body.add_child(_label("Hola, " + str(bootstrap.profile.nickname) + ". Elige dónde continúa tu viaje."))
	var has_active := bootstrap.get("active_session_id") != null
	if has_active:
		body.add_child(_label("Tienes una partida en curso. Retómala antes de empezar otra.", 22))
		_button("Retomar mi partida", _recover_match)
	else:
		for level in bootstrap.campaign.levels:
			if not level.get("locked", true) and not level.get("completed", false):
				_button("Continuar viaje · " + str(level.title), _select_level.bind(level))
				break
	_button("Leer el Libro de los Cantos", _show_story_book)
	_button("Ajustes y ayuda", _show_settings)
	for region in story.data.get("regions", []):
		body.add_child(_label(str(region.name), 28))
		_region(str(region.asset_key))
		for level in bootstrap.campaign.levels:
			if not _contains_id(region.levels, int(level.id)):
				continue
			var text := "%02d  ·  %s" % [int(level.id), str(level.title)]
			if level.get("completed", false):
				text += "  ·  %s estrellas" % int(level.get("best_stars", 0))
			elif level.get("locked", true):
				text += "\nCompleta el episodio anterior para abrirlo"
			else:
				text += "\nDisponible · Jugar"
			var button := _button(text, _select_level.bind(level))
			button.name = "Level%d" % int(level.id)
			button.disabled = bool(level.get("locked", true)) or has_active

func _show_collection() -> void:
	_clear("collection", "Tu colección")
	_button("Volver al mapa", _show_map)
	_button("Construir y equipar tablas", _show_workshop)
	if preview_mode:
		collection_repository.inventory = _fixture("collection_sealed")
	var view := CollectionView.new()
	body.add_child(view)
	view.configure(collection_repository, _texture_for_number, preview_mode)
	if not preview_mode:
		await collection_repository.load()
	else:
		_button("Inspeccionar apertura registrada · Solo lectura", func():
			var result := _fixture("pack_opened")
			collection_repository.opening = {"stage": "sealed", "index": -1, "copies": result.copies}
			collection_repository.updated.emit()
		)

func _show_practice_preview() -> void:
	_clear("practice", "Aprende a escuchar la mesa")
	var practice := PracticeView.new()
	body.add_child(practice)
	practice.configure(bootstrap.boards[0], cards, _card_image)

func _show_workshop() -> void:
	_clear("workshop", "Tu taller de tablas")
	_button("Volver al mapa", _show_map)
	var view := WorkshopView.new()
	body.add_child(view)
	view.custom_minimum_size.y = 0
	if not workshop_draft.is_empty() and not preview_mode: view.import_draft(workshop_draft)
	view.configure(workshop_repository, _texture_for_number, int(bootstrap.campaign.get("player_board_slots", 1)), preview_mode)
	if preview_mode:
		workshop_repository.inventory = _fixture("workshop_ready")
		workshop_repository.updated.emit()
	else:
		await workshop_repository.load()

func _refresh_equipment() -> void:
	var ticket := epoch
	var result := await api.request("/campaign-journey/bootstrap", HTTPClient.METHOD_POST)
	if ticket != epoch or not result.ok or not CampaignContract.validate_bootstrap(result.data).is_empty():
		return
	bootstrap = result.data
	_index_catalog()
	_apply_saved_loadout(workshop_repository.inventory)

func _apply_saved_loadout(inventory: Dictionary) -> void:
	var persistent: Array = inventory.get("loadout", [])
	var numeric: Array = []
	for id in persistent:
		for board in inventory.get("boards", []):
			if str(board.id) == str(id) and board.status == "active":
				numeric.append(int(board.player_board_id))
	if not numeric.is_empty():
		favorite_setup.board_ids = numeric
	else:
		favorite_setup.erase("board_ids")

func _show_story_book() -> void:
	story_reading_only = true
	story_level = {}
	_clear("story", "El Gran Libro de los Cantos")
	body.add_child(_label("Las páginas se revelan al avanzar. Puedes volver a leerlas sin repetir una partida."))
	for level in bootstrap.campaign.levels:
		var episode := story.episode(level)
		var chapter_button := _button("Episodio %d · %s%s" % [int(level.id), str(level.title), "\nCompleta el episodio anterior para leerlo" if level.get("locked", true) else "\nLeer episodio"], func(): _show_story(episode, level, {}, true))
		chapter_button.disabled = bool(level.get("locked", true))
	_button("Volver al mapa", _show_map)

func _show_story(episode: Dictionary, level: Dictionary, options: Dictionary, reading_only := false) -> void:
	story_reading_only = reading_only
	story_level = level
	_clear("story", str(level.title))
	var region_key := "region-manantial"
	for region in story.data.get("regions", []):
		if _contains_id(region.levels, int(level.id)):
			region_key = str(region.asset_key)
	_region(region_key)
	var row := HBoxContainer.new()
	body.add_child(row)
	row.add_child(story.portrait(str(episode.get("guardian_id", "")), "friendly", 160))
	row.add_child(_label("%s\n%s" % [str(episode.guardian.name), str(episode.guardian.species)], 26))
	for line in episode.get("prelude", []):
		body.add_child(_label(str(line), 26))
	if level.get("completed", false):
		body.add_child(_label(str(episode.get("victory", "")), 26))
	if episode.get("seal") is Dictionary:
		body.add_child(_label("Sello de " + str(episode.seal.name), 22))
	if reading_only or preview_mode:
		_button("Volver al libro", _show_story_book)
	else:
		_button("Comenzar partida", func():
			if ui_busy:
				return
			var ticket := epoch
			_set_ui_busy(true, "Preparando el encuentro…")
			var seen_id := str(episode.id) + "-intro"
			var acknowledged := await api.request("/campaign-journey/story-scenes/%s/seen" % seen_id.uri_encode(), HTTPClient.METHOD_POST)
			if ticket != epoch:
				return
			if acknowledged.ok:
				var seen: Array = bootstrap.get("seen_story_scenes", [])
				if not seen.has(seen_id): seen.append(seen_id)
				bootstrap.seen_story_scenes = seen
			_set_ui_busy(false)
			if acknowledged.ok: await _begin_match(options)
			else: _operation_failed(acknowledged)
		)
		_button("Volver al equipo", _select_level.bind(level))

func _begin_match(options: Dictionary) -> void:
	if ui_busy: return
	var ticket := epoch
	_set_ui_busy(true, "Preparando tu mesa…")
	favorite_setup = options.duplicate(true)
	var result := await match_session.start_session(options)
	if ticket != epoch: return
	_set_ui_busy(false)
	if not result.ok:
		_operation_failed(result)

func _show_today() -> void:
	_clear("today", "Hoy en Axolotto")
	_button("Volver al mapa", _show_map)
	var view := TodayView.new()
	body.add_child(view)
	view.authentication_required.connect(func(): _operation_failed({"status": 401, "error": "Vuelve a entrar para consultar tus actividades."}))
	view.play_requested.connect(func(daily: bool):
		if daily:
			await _start_daily()
		else:
			_show_map()
	)
	view.configure(api, config.web_base_url if not config.web_base_url.is_empty() else "https://axolot.to", _fixture("today_initial") if preview_mode else {})
	if not preview_mode:
		await view.load_today()

func _start_daily() -> void:
	if preview_mode:
		return
	if ui_busy: return
	var ticket := epoch
	_set_ui_busy(true, "Preparando el reto de hoy…")
	var result := await match_session.start_session({"mode": "daily", "level_id": 1, "board_ids": [], "powerups": [], "pace_mode": "comfortable" if favorite_setup.get("pace_mode") == "comfortable" else "normal"})
	if ticket != epoch: return
	_set_ui_busy(false)
	if not result.ok:
		_operation_failed(result)

func _texture_for_number(number: int) -> Texture2D:
	var path := str(assets.get(str(number), ""))
	if path.is_empty() or not ResourceLoader.exists(path):
		return null
	if not textures.has(path):
		textures[path] = load(path)
	return textures[path]

func _select_level(level: Dictionary) -> void:
	if not preview_mode and bootstrap.get("active_session_id") != null:
		_set_notice("Retoma tu partida en curso antes de preparar otra.")
		return
	_clear("setup", str(level.title))
	var setup := GameSetupView.new()
	body.add_child(setup)
	setup.configure(bootstrap, level, favorite_setup)
	setup.play_button.reparent(match_dock)
	match_dock.visible = true
	setup.play_requested.connect(func(options: Dictionary):
		var episode := story.episode(level)
		var seen: Array = bootstrap.get("seen_story_scenes", [])
		if not episode.is_empty() and not seen.has(str(episode.id) + "-intro"):
			_show_story(episode, level, options)
		else:
			await _begin_match(options)
	)
	_button("Volver al mapa", _show_map)

func _snapshot_changed(snapshot: Dictionary) -> void:
	if snapshot.is_empty():
		return
	received_at = Time.get_ticks_msec() / 1000.0
	if str(snapshot.id) != last_session_id:
		last_session_id = str(snapshot.id)
		last_card = -1
		selected_board = 0
		history_expanded = false
		pattern_variants.clear()
	poll_failed = false
	var visible_state := snapshot.duplicate(true)
	visible_state.erase("server_time")
	visible_state["highlight_visible"] = float(snapshot.get("highlight_until", 0)) > float(snapshot.server_time)
	visible_state["radar_visible"] = float(snapshot.get("radar_until", 0)) > float(snapshot.server_time)
	var signature := JSON.stringify(visible_state)
	if screen != "match" or signature != draw_signature:
		draw_signature = signature
		_show_match(snapshot)
	elif not ui_busy and match_session.pending.is_empty():
		_set_notice("")
	if voice_enabled and not preview_mode and int(snapshot.get("current_card_id", -1) if snapshot.get("current_card_id") != null else -1) != last_card:
		last_card = int(snapshot.get("current_card_id", -1) if snapshot.get("current_card_id") != null else -1)
		_speak(_card_name(last_card))

func _show_match(snapshot: Dictionary) -> void:
	var state_transition := rendered_match_status != str(snapshot.status)
	var retained_scroll := scroll.scroll_vertical if screen == "match" and not state_transition else 0
	var focused := get_viewport().gui_get_focus_owner()
	var retained_focus := str(focused.name) if focused != null and screen == "match" and not state_transition and (body.is_ancestor_of(focused) or match_dock.is_ancestor_of(focused)) else ""
	rendered_match_status = str(snapshot.status)
	_clear("match", str(snapshot.level.get("title", "Tu partida")))
	if preview_mode:
		var selector := OptionButton.new()
		for fixture_name in PREVIEW_FILES:
			selector.add_item(fixture_name.trim_prefix("session_"))
		selector.select(preview_index)
		selector.custom_minimum_size.y = 56
		selector.item_selected.connect(func(index: int):
			preview_index = index
			_show_match(_fixture(PREVIEW_FILES[index]))
		)
		body.add_child(selector)
	if snapshot.status == "finished": _render_result(snapshot)
	var opponent: Dictionary = snapshot.get("opponent", {})
	var rival_name := str(opponent.get("name", "Guardián"))
	var duel: Dictionary = snapshot.get("duel", {})
	var mood := "focused" if duel.get("leader") == "enemy" else "alarmed" if duel.get("player", {}).get("future_calls_needed", 9) <= 1 else "friendly"
	var rival_row := HBoxContainer.new()
	body.add_child(rival_row)
	rival_row.add_child(story.portrait(str(opponent.get("id", "")), mood, 64))
	rival_row.add_child(_label("%s\n%s" % [rival_name, str(opponent.get("species", ""))], 20))
	var phases: Array = snapshot.level.get("phases", [])
	var phase := mini(int(snapshot.get("phase", 0)), maxi(phases.size() - 1, 0))
	var pattern := str(phases[phase]) if not phases.is_empty() else "line"
	var objective := HBoxContainer.new()
	body.add_child(objective)
	var guide := PatternGuide.new()
	guide.configure(pattern)
	guide.variant_index = int(pattern_variants.get(pattern, 0))
	var guide_button := Button.new()
	guide_button.custom_minimum_size = Vector2(104, 104)
	guide_button.accessibility_name = "Ver otra forma válida de " + str(PATTERNS.get(pattern, "esta figura"))
	guide_button.tooltip_text = guide_button.accessibility_name
	guide_button.pressed.connect(func():
		guide.next_variant()
		pattern_variants[pattern] = guide.variant_index
	)
	guide_button.add_child(guide)
	guide.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	objective.add_child(guide_button)
	var rule_box := VBoxContainer.new()
	rule_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	objective.add_child(rule_box)
	rule_box.add_child(_label("Figura %d de %d · %s" % [phase + 1, maxi(phases.size(), 1), str(PATTERNS.get(pattern, "Figura"))], 26))
	rule_box.add_child(_label(str(PatternGuide.DESCRIPTIONS.get(pattern, "Sigue la figura de este nivel.")), 20))
	if PatternGuide.routes(pattern).size() > 1: rule_box.add_child(_label("Toca el esquema para ver otras formas.", 18))
	else: guide_button.disabled = true
	clock_label = _label(_state_name(str(snapshot.status)), 20)
	body.add_child(clock_label)
	var called: Variant = snapshot.get("current_card_id")
	var called_id := int(called) if called != null else -1
	var call_panel := HBoxContainer.new()
	call_panel.custom_minimum_size.y = 96
	body.add_child(call_panel)
	var call_image := _card_image(called_id, Vector2(72, 96))
	call_panel.add_child(call_image)
	var called_label := _label("Carta cantada\n" + (_card_name(called_id) if called != null else "Escucha la primera llamada"), 26)
	called_label.name = "CalledCardLabel"
	call_panel.add_child(called_label)
	if voice_enabled:
		var repeat := _button("Volver a escuchar esta carta", func(): _speak(_card_name(called_id)))
		repeat.disabled = called_id < 0
	var boards: Array = snapshot.player_boards
	selected_board = clampi(selected_board, 0, boards.size() - 1)
	if boards.size() > 1:
		var tabs := HBoxContainer.new()
		body.add_child(tabs)
		for index in range(boards.size()):
			var tab := _button("Tabla %d · %d marcas%s" % [index + 1, boards[index].get("marked_indices", []).size(), " · elegida" if index == selected_board else ""], func():
				selected_board = index
				_show_match(snapshot)
			, tabs)
			tab.name = "BoardTab%d" % index
			tab.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var active_board: Dictionary = boards[selected_board]
	body.add_child(_label(str(active_board.name), 20))
	var grid := GridContainer.new()
	board_grid = grid
	grid.name = "MatchBoard"
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	body.add_child(grid)
	for cell in range(16):
		var card_id := int(active_board.card_ids[cell])
		var card: Dictionary = cards.get(card_id, {})
		var marked: bool = _contains_id(active_board.get("marked_indices", []), cell)
		var button := Button.new()
		button.name = "Cell%d" % cell
		button.custom_minimum_size = Vector2(64, 134)
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.accessibility_name = "%s, %s" % [_card_name(card_id), "marcada" if marked else "sin marcar"]
		button.tooltip_text = button.accessibility_name
		button.pressed.connect(func(): await _act("mark", {"board_id": int(active_board.id), "cell": cell}))
		button.disabled = preview_mode or not snapshot.can_control or snapshot.status != "active" or marked
		button.set_meta("base_disabled", button.disabled)
		match_action_buttons.append(button)
		board_cells.append(button)
		grid.add_child(button)
		var face := VBoxContainer.new()
		face.add_theme_constant_override("separation", 2)
		face.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		face.mouse_filter = Control.MOUSE_FILTER_IGNORE
		button.add_child(face)
		var image := _card_image(card_id, Vector2(48, 64))
		image.size_flags_vertical = Control.SIZE_EXPAND_FILL
		face.add_child(image)
		var name_label := _label(("✓ " if marked else "") + str(int(card.get("number", 0))) + " · " + _card_name(card_id), 15)
		name_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		name_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
		face.add_child(name_label)
		if marked:
			button.add_theme_stylebox_override("disabled", _style(Color("326c53"), Color("dfcb91")))
		elif float(snapshot.get("highlight_until", 0)) > float(snapshot.server_time) and _contains_id(snapshot.drawn_card_ids, card_id):
			button.add_theme_stylebox_override("normal", _style(Color("435531"), Color("fff1b8")))
			button.accessibility_name += ", carta cantada resaltada"
		elif float(snapshot.get("radar_until", 0)) > float(snapshot.server_time) and int(duel.get("player", {}).get("board_id", -1)) == int(active_board.id) and _contains_id(duel.get("player", {}).get("target_cells", []), cell):
			button.add_theme_stylebox_override("normal", _style(Color("244654"), Color("8fe3e3")))
			button.accessibility_name += ", objetivo del radar"
	_resize_board()
	var progress := _label("%d de 16 cartas marcadas · %d errores" % [active_board.get("marked_indices", []).size(), int(snapshot.get("errors", 0))], 20)
	body.add_child(progress)
	if float(snapshot.get("highlight_until", 0)) > float(snapshot.server_time):
		body.add_child(_label("Destello activo · Las cartas cantadas brillan en amarillo.", 20))
	if float(snapshot.get("radar_until", 0)) > float(snapshot.server_time):
		body.add_child(_label("Radar activo · La ruta sugerida aparece en azul.", 20))
	_button("Ocultar cartas cantadas" if history_expanded else "Ver cartas cantadas (%d)" % snapshot.drawn_card_ids.size(), func():
		history_expanded = not history_expanded
		_show_match(snapshot)
	).name = "CalledHistoryButton"
	if history_expanded:
		var history := PackedStringArray()
		for card_id in snapshot.drawn_card_ids: history.append(_card_name(int(card_id)))
		body.add_child(_label("Aún no se ha cantado ninguna carta." if history.is_empty() else " · ".join(history), 20))
	status_label = _label(str(snapshot.get("notice", "") if snapshot.get("notice") != null else ""), 22)
	body.add_child(status_label)
	if preview_mode:
		body.add_child(_label("Snapshot generado por los servicios reales en una base de pruebas. Los botones no alteran datos.", 18))
		_restore_match_view.call_deferred(retained_scroll, retained_focus, rendering_generation)
		return
	if not snapshot.can_control and snapshot.status != "finished":
		body.add_child(_label("Esta partida está abierta en otro dispositivo. Toma el control aquí para poder jugar.", 22))
		_match_button("Continuar en este dispositivo", "takeover", match_dock)
	elif snapshot.status == "paused":
		_match_button("Reanudar partida", "resume", match_dock)
	elif snapshot.status == "phase":
		body.add_child(_label("¡Figura completada! Revisa el siguiente objetivo y continúa cuando estés listo.", 22))
		_match_button("Continuar a la siguiente figura", "continue", match_dock)
	elif snapshot.status in ["active", "enemy_buenas"]:
		var claim := _match_button("¡Buenas! · Completa la figura" if not snapshot.get("claim_ready", false) else "¡Buenas! · Canta ahora", "claim", match_dock)
		claim.name = "ClaimButton"
		claim.disabled = not bool(snapshot.get("claim_ready", false))
		claim.set_meta("base_disabled", claim.disabled)
		if snapshot.get("claim_ready", false):
			claim.add_theme_stylebox_override("normal", _style(Color("326c53"), Color("e7bc77")))
		if snapshot.status == "enemy_buenas":
			body.add_child(_label("El guardián cantó ¡Buenas! Si tu figura está lista, todavía puedes cantar ahora.", 22))
		for aid in snapshot.get("available_powerups", []) if snapshot.status == "active" else []:
			var charge := int(snapshot.get("charges", {}).get(aid, 0))
			if charge > 0:
				var aid_button := _match_button("%s · %d usos" % [str(GameSetupView.AID_NAMES.get(str(aid), "Ayuda")), charge], "powerup", body, {"powerup": aid})
				aid_button.tooltip_text = str(GameSetupView.AID_DESCRIPTIONS.get(str(aid), "Activa esta ayuda durante la partida."))
		if snapshot.status == "active":
			_match_button("Pausar partida", "pause")
	if snapshot.status == "finished":
		if snapshot.result == "victory" and snapshot.get("mode", "campaign") == "campaign" and int(snapshot.level.id) < 12:
			_button("Continuar al siguiente episodio", _play_after_result.bind(int(snapshot.level.id) + 1), match_dock)
		var retry_level: Dictionary = {}
		for level in bootstrap.get("campaign", {}).get("levels", []):
			if int(level.id) == int(snapshot.level.id): retry_level = level
		if not retry_level.is_empty() and snapshot.get("mode", "campaign") == "campaign":
			_button("Volver a jugar este episodio", _play_after_result.bind(int(snapshot.level.id)), match_dock)
		_button("Volver al mapa", func():
			match_session.stop()
			await _load_bootstrap()
		, match_dock)
	else:
		_button("Abandonar partida", _confirm_abandon)
	if not match_session.pending.is_empty():
		retry_button = _button("Comprobar y reintentar", func(): await match_session.retry_pending(), match_dock)
	_match_busy_changed(match_session.busy)
	_match_busy_changed.call_deferred(match_session.busy)
	_restore_match_view.call_deferred(retained_scroll, retained_focus, rendering_generation)

func _render_result(snapshot: Dictionary) -> void:
	var heading := _label(str(RESULT_NAMES.get(str(snapshot.result), "Partida terminada")), 32)
	heading.name = "ResultHeading"
	body.add_child(heading)
	if snapshot.result == "victory": body.add_child(_label("%d estrellas · Tu avance quedó guardado" % int(snapshot.stars), 24))
	elif snapshot.result == "defeat": body.add_child(_label("Puedes intentarlo otra vez. Tus cartas y tu compañero se conservan.", 22))
	else: body.add_child(_label("Tu colección se conserva. Puedes empezar otra partida cuando quieras.", 22))
	var episode := story.episode(snapshot.level)
	if not episode.is_empty() and snapshot.result in ["victory", "defeat"]:
		body.add_child(_label(str(episode.get(str(snapshot.result), "")), 24))
	for reward in snapshot.get("rewards", []) if snapshot.get("rewards") != null else []:
		body.add_child(_label(str(reward.get("title", "")), 22))

func _play_after_result(level_id: int) -> void:
	match_session.stop()
	await _load_bootstrap()
	if screen != "map": return
	for level in bootstrap.campaign.levels:
		if int(level.id) == level_id and not level.get("locked", true):
			_select_level(level)
			return
	_set_notice("Este episodio aún no está disponible. Continúa desde el mapa.")

func _act(action: String, fields: Dictionary = {}) -> void:
	if preview_mode or ui_busy:
		return
	_set_notice("Confirmando la acción…")
	var result := await match_session.action(action, fields)
	if result.ok:
		_set_notice("")
	else:
		_operation_failed(result)
	_match_busy_changed(match_session.busy)

func _confirm_abandon() -> void:
	var dialog := ConfirmationDialog.new()
	dialog.title = "Salir de esta partida"
	dialog.dialog_text = "La partida quedará abandonada. Tus cartas y tu colección se conservan."
	dialog.ok_button_text = "Dejar partida"
	dialog.cancel_button_text = "Seguir jugando"
	dialog.confirmed.connect(func(): await _act("abandon"))
	dialog.canceled.connect(dialog.queue_free)
	dialog.confirmed.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered(Vector2i(mini(550, int(get_viewport_rect().size.x) - 32), 250))

func _show_settings() -> void:
	_clear("settings", "A tu ritmo")
	body.add_child(_label("Estos ajustes se guardan en este dispositivo. Puedes practicarlos antes de entrar a una partida.", 22))
	var movement := CheckBox.new()
	movement.text = "Movimiento reducido"
	movement.button_pressed = reduced_motion
	movement.custom_minimum_size.y = 72
	movement.toggled.connect(func(value: bool):
		reduced_motion = value
		_save_preferences()
	)
	body.add_child(movement)
	var voice := CheckBox.new()
	voice.text = "Leer las cartas (voz del dispositivo)"
	voice.button_pressed = voice_enabled
	voice.custom_minimum_size.y = 72
	var voices := DisplayServer.tts_get_voices_for_language("es")
	voice.disabled = voices.is_empty()
	voice.toggled.connect(func(value: bool):
		voice_enabled = value
		_save_preferences()
		if not value: DisplayServer.tts_stop()
	)
	body.add_child(voice)
	body.add_child(_label("No encontramos una voz en español. Puedes seguir las cartas con su imagen y nombre." if voices.is_empty() else "La voz leerá cada carta cantada. Durante la partida puedes repetir la última llamada.", 20))
	if not voices.is_empty(): _button("Probar la voz", func(): _speak("Bienvenido a Axolotto. Completa la figura y canta ¡Buenas!"))
	_button("Practicar sin prisa", _show_practice_preview)
	_button("Leer las reglas", _show_help)
	_button("Leer el Libro de los Cantos", _show_story_book)
	_button("Cerrar sesión", _confirm_logout)
	_button("Volver al mapa", _show_map)

func _show_help() -> void:
	_clear("help", "Cómo jugar")
	body.add_child(_label("1. Escucha o lee la carta cantada. Busca esa carta en cualquiera de tus tablas. También puedes marcar cartas cantadas anteriormente."))
	body.add_child(_label("2. Toca la carta para marcarla. Si aún no fue cantada, contará como error. Las marcas se conservan entre figuras."))
	body.add_child(_label("3. Completa una figura entera en una sola tabla. No se combinan marcas de tablas distintas."))
	body.add_child(_label("4. Cuando ¡Buenas! se ilumine, tócalo para cantar. Si el episodio tiene más figuras, continúa hasta completarlas todas."))
	body.add_child(_label("Pausa para tomarte un descanso. Dejar una partida conserva tu colección, pero no cuenta como victoria."))
	for kind in PATTERNS:
		body.add_child(_label(str(PATTERNS[kind]), 28))
		body.add_child(_label(str(PatternGuide.DESCRIPTIONS[kind]), 22))
	_button("Practicar una línea", _show_practice_preview)
	_button("Volver a ajustes", _show_settings)

func _state_name(value: String) -> String:
	return str(STATE_NAMES.get(value, "Actualizando la partida"))

func _contains_id(values: Array, id: int) -> bool:
	return values.any(func(value): return int(value) == id)

func _friendly_error(result: Dictionary) -> String:
	var message := str(result.get("error", "No se pudo completar la acción."))
	if int(result.get("status", 0)) == 401: return "Tu acceso caducó. Vuelve a entrar para recuperar tu aventura."
	if int(result.get("status", 0)) == 429: return "Hay muchas solicitudes. Espera unos segundos y vuelve a intentarlo."
	if int(result.get("status", 0)) == 0 or int(result.get("status", 0)) >= 500:
		return "No pudimos confirmar la conexión. %s" % ("Comprueba y reintenta la acción pendiente; conservamos tu solicitud." if not match_session.pending.is_empty() else "Revisa tu conexión y vuelve a intentarlo.")
	return message

func _set_ui_busy(value: bool, message := "") -> void:
	ui_busy = value
	if value:
		busy_buttons.clear()
		for button in find_children("*", "Button", true, false):
			if not button.disabled:
				busy_buttons.append(button)
				button.disabled = true
		if not message.is_empty(): _set_notice(message)
	else:
		for button in busy_buttons:
			if is_instance_valid(button): button.disabled = false
		busy_buttons.clear()
		_match_busy_changed(match_session.busy)

func _match_button(text: String, action: String, parent: Node = null, fields: Dictionary = {}) -> Button:
	var button := _button(text, func(): await _act(action, fields), parent)
	button.set_meta("base_disabled", false)
	match_action_buttons.append(button)
	return button

func _match_busy_changed(_value: bool) -> void:
	var blocked := ui_busy or not match_session.pending.is_empty() or (match_session.busy and not match_session._polling)
	for button in match_action_buttons:
		if is_instance_valid(button): button.disabled = blocked or bool(button.get_meta("base_disabled", false))
	if is_instance_valid(retry_button):
		if match_session.pending.is_empty():
			retry_button.queue_free()
			retry_button = null
		else: retry_button.disabled = match_session.busy or ui_busy

func _resize_board() -> void:
	if not is_instance_valid(board_grid): return
	var available := maxf(256, scroll.size.x - 24)
	var cell_width := maxf(56, (available - 24) / 4)
	for cell in board_cells:
		if is_instance_valid(cell): cell.custom_minimum_size = Vector2(56, clampf(cell_width * 0.95, 100, 112))

func _restore_match_view(saved_position: int, focus_name: String, ticket: int) -> void:
	await get_tree().process_frame
	await get_tree().process_frame
	if ticket != rendering_generation or screen != "match": return
	if not focus_name.is_empty():
		var target: Control = body.find_child(focus_name, true, false)
		if target == null: target = match_dock.find_child(focus_name, true, false)
		if target is BaseButton and not target.disabled: target.grab_focus()
		elif focus_name.begins_with("Cell"):
			var start := int(focus_name.trim_prefix("Cell"))
			for offset in range(1, 17):
				var next: Button = body.find_child("Cell%d" % ((start + offset) % 16), true, false)
				if next != null and not next.disabled:
					next.grab_focus()
					break
	scroll.scroll_vertical = saved_position

func _navigate(section: String) -> void:
	match section:
		"map": _show_map()
		"collection": _show_collection()
		"workshop": _show_workshop()
		"today": _show_today()

func _recover_match() -> void:
	if ui_busy: return
	var ticket := epoch
	_set_ui_busy(true, "Recuperando tu partida…")
	var result := await match_session.resume_session(str(bootstrap.active_session_id))
	if ticket != epoch: return
	_set_ui_busy(false)
	if not result.ok: _operation_failed(result)

func _go_back() -> void:
	if ui_busy:
		_set_notice("Espera un momento: estamos guardando tu acción.")
		return
	match screen:
		"configuration": _show_login()
		"login", "map": _confirm_exit()
		"profile", "onboarding": _confirm_logout()
		"help", "practice": _show_settings()
		"story":
			if story_reading_only:
				if story_level.is_empty(): _show_map()
				else: _show_story_book()
			else: _select_level(story_level)
		"match":
			if preview_mode: _show_map()
			elif match_session.snapshot.get("status") == "finished":
				match_session.stop()
				await _load_bootstrap()
			else:
				if match_session.snapshot.get("status") == "active" and match_session.snapshot.get("can_control", false): await _act("pause")
				if not match_session.pending.is_empty():
					_set_notice("Comprueba la acción pendiente antes de salir de la partida.")
					return
				_confirm_exit()
		_: _show_map()

func _confirm_logout() -> void:
	var dialog := ConfirmationDialog.new()
	dialog.title = "Cerrar sesión"
	dialog.dialog_text = "Tu aventura seguirá guardada. Tendrás que volver a entrar para continuar."
	dialog.ok_button_text = "Cerrar sesión"
	dialog.cancel_button_text = "Quedarme aquí"
	dialog.confirmed.connect(func(): auth.logout())
	dialog.confirmed.connect(dialog.queue_free)
	dialog.canceled.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered(Vector2i(mini(520, int(get_viewport_rect().size.x) - 32), 240))

func _confirm_exit() -> void:
	var dialog := ConfirmationDialog.new()
	dialog.title = "Salir de Axolotto"
	dialog.dialog_text = "¿Cerrar la aplicación? Podrás recuperar tu aventura al volver a entrar."
	dialog.ok_button_text = "Cerrar aplicación"
	dialog.cancel_button_text = "Seguir aquí"
	dialog.confirmed.connect(func(): get_tree().quit())
	dialog.canceled.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered(Vector2i(mini(520, int(get_viewport_rect().size.x) - 32), 240))

func _load_preferences() -> void:
	var preferences := ConfigFile.new()
	if preferences.load("user://preferences.cfg") == OK:
		reduced_motion = bool(preferences.get_value("accessibility", "reduced_motion", false))
		voice_enabled = bool(preferences.get_value("accessibility", "voice", false))

func _save_preferences() -> void:
	var preferences := ConfigFile.new()
	preferences.set_value("accessibility", "reduced_motion", reduced_motion)
	preferences.set_value("accessibility", "voice", voice_enabled)
	if preferences.save("user://preferences.cfg") != OK: _set_notice("No pudimos guardar estos ajustes. Seguirán activos mientras juegas.")

func _speak(text: String) -> void:
	var voices := DisplayServer.tts_get_voices_for_language("es")
	if not voices.is_empty() and not text.is_empty():
		DisplayServer.tts_stop()
		DisplayServer.tts_speak(text, voices[0])

func _card_name(id: int) -> String:
	return str(cards.get(id, {}).get("name", ""))

func _card_image(id: int, minimum: Vector2) -> TextureRect:
	var image := TextureRect.new()
	image.custom_minimum_size = minimum
	image.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	image.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	image.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var number := str(int(cards.get(id, {}).get("number", 0)))
	var path := str(assets.get(number, ""))
	if not path.is_empty() and ResourceLoader.exists(path):
		if not textures.has(path):
			textures[path] = load(path)
		image.texture = textures[path]
	return image

func _region(region_key: String) -> void:
	var image := TextureRect.new()
	image.texture = load("res://assets/regions/" + region_key + ".webp")
	image.custom_minimum_size = Vector2(0, 260)
	image.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	image.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	body.add_child(image)

func _fixture(fixture_name: String) -> Dictionary:
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/" + fixture_name + ".json"))
	return parsed if parsed is Dictionary else {}

func _process(_delta: float) -> void:
	if is_instance_valid(clock_label) and not preview_mode and not match_session.snapshot.is_empty():
		var snapshot := match_session.snapshot
		var deadline: Variant = snapshot.get("deadline")
		if deadline != null and snapshot.status == "active":
			var elapsed := Time.get_ticks_msec() / 1000.0 - received_at
			clock_label.text = "Siguiente llamada: %.1f s · Turno %d" % [maxf(0.0, float(deadline) - float(snapshot.server_time) - elapsed), int(snapshot.turns)]
		else:
			if snapshot.status == "enemy_buenas" and snapshot.get("resolution_until") != null:
				var elapsed := Time.get_ticks_msec() / 1000.0 - received_at
				clock_label.text = "Última oportunidad de cantar: %.1f s" % maxf(0, float(snapshot.resolution_until) - float(snapshot.server_time) - elapsed)
			else: clock_label.text = _state_name(str(snapshot.status))

func _notification(what: int) -> void:
	if preview_mode or not is_instance_valid(match_session):
		return
	if what == NOTIFICATION_APPLICATION_PAUSED:
		if not match_session.busy and not match_session.snapshot.is_empty() and match_session.snapshot.get("status") == "active" and match_session.snapshot.get("can_control", false):
			match_session.action("pause")
		match_session.set_suspended(true)
		DisplayServer.tts_stop()
	elif what == NOTIFICATION_APPLICATION_RESUMED:
		match_session.set_suspended(false)
	elif what == NOTIFICATION_WM_GO_BACK_REQUEST:
		_go_back()
	elif what == NOTIFICATION_WM_CLOSE_REQUEST:
		if screen == "match": _go_back()
		else: _confirm_exit()

func _unhandled_key_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		_go_back()
		get_viewport().set_input_as_handled()

func _signed_out() -> void:
	epoch += 1
	_set_ui_busy(false)
	match_session.stop()
	collection_repository.reset()
	workshop_repository.reset()
	workshop_draft.clear()
	bootstrap.clear()
	favorite_setup.clear()
	cards.clear()
	last_card = -1
	last_session_id = ""
	rendered_match_status = ""
	otp_requested = false
	otp_email = ""
	_set_notice("")
	_show_login()
