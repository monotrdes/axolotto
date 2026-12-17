class_name TodayView
extends VBoxContainer
## Activities are read from the server; mutations do not grant progress locally.

signal authentication_required
signal play_requested(daily: bool)
var api: ApiClient
var data: Dictionary = {}
var busy := false
var readonly := false
var generation := 0
var notice := ""
var web_base_url := ""
var invitation_draft := ""
const INVITATION_STATES := {"pending": "Completa una actividad para continuar", "pending_activity": "Completa una actividad para continuar", "pending_review": "En revisión", "approved": "Verificada", "rejected": "No verificada"}

func configure(client: ApiClient, web_url: String, snapshot: Dictionary = {}) -> void:
	add_theme_constant_override("separation", 12)
	api = client
	web_base_url = web_url
	readonly = not snapshot.is_empty()
	if readonly:
		data = snapshot
		_render()

func load_today() -> Dictionary:
	if busy or readonly:
		return ApiClient.failure(0, "La consulta no está disponible.")
	busy = true
	_render()
	var epoch := generation
	var result := await api.request("/campaign-journey/today")
	if epoch != generation or not is_inside_tree():
		return ApiClient.failure(0, "Consulta cancelada.")
	busy = false
	if result.ok and _valid(result.data):
		data = result.data
		if notice == "Consultando actividades…":
			notice = ""
	else:
		if result.ok:
			result = ApiClient.failure(0, "La respuesta de actividades no es compatible.")
		notice = str(result.error)
		if result.status == 401:
			authentication_required.emit()
	_render()
	return result

static func _valid(value: Variant) -> bool:
	if not value is Dictionary:
		return false
	for key in ["date", "streak", "can_recover", "missions", "weekly", "lunar", "echoes", "referrals"]:
		if not value.has(key):
			return false
	if not value.date is String or not value.missions is Array or not value.can_recover is bool:
		return false
	for key in ["weekly", "lunar", "echoes", "referrals"]:
		if not value[key] is Dictionary:
			return false
	for mission in value.missions:
		if not mission is Dictionary or not mission.get("id") is String or not mission.get("title") is String or not mission.get("progress") is float and not mission.get("progress") is int or not mission.get("target") is float and not mission.get("target") is int:
			return false
	if not value.lunar.get("days") is Array:
		return false
	for day in value.lunar.days:
		if not day is Dictionary or not day.get("date") is String or not day.get("completed") is bool:
			return false
	return true

func _render() -> void:
	for child in get_children():
		remove_child(child)
		child.queue_free()
	if busy:
		_label("Consultando actividades…")
	if not notice.is_empty():
		_label(notice)
	if data.is_empty():
		_label("Cargando tus actividades…" if busy else "No pudimos cargar tus actividades. Tu progreso está guardado; vuelve a intentarlo.")
		_button("Volver a consultar", load_today)
		return
	_label("Tus actividades de hoy · %s" % str(data.date))
	_label("El día cambia según la hora de Ciudad de México.")
	_label("%d días de aventura" % int(data.streak))
	_label("Completa una actividad para sumar un día a tu racha.")
	var recovery := _button("Recuperar un día", func(): await mutate("/campaign-journey/recover-streak"))
	recovery.disabled = readonly or busy or not data.can_recover
	if not data.can_recover:
		_label("No tienes un día pendiente de recuperar.")
	_label("Reto diario · Una partida diferente cada día")
	_label("Todos juegan con la misma tabla y equipo prestado. Tu equipo habitual no cambia.")
	_button("Jugar reto diario", func(): play_requested.emit(true))
	for mission in data.missions:
		_label("%s · %d/%d\n%s" % [str(mission.title), int(mission.progress), int(mission.target), str(mission.get("reward", ""))])
		if int(mission.progress) >= int(mission.target):
			_label("✓ Actividad completada")
		else:
			_button("Ir al reto" if mission.id == "daily" else "Jugar un nivel", func(): play_requested.emit(mission.id == "daily"))
	var weekly: Dictionary = data.weekly
	_label("Meta semanal · %d/%d victorias\n%s" % [int(weekly.get("progress", 0)), int(weekly.get("target", 5)), "Marco obtenido" if weekly.get("claimed", false) else str(weekly.get("reward", ""))])
	_label(str(data.lunar.get("theme", "Calendario lunar")))
	for day in data.lunar.days:
		var day_state := "Completado" if day.completed else ("Próximamente" if str(day.date) > str(data.date) else ("Hoy · Completa una actividad" if str(day.date) == str(data.date) else "Sin actividad"))
		_label(str(day.date) + " · " + day_state)
	var echoes: Dictionary = data.echoes
	_label("Ecos del cenote · Fase %d\n%d exploradores hoy. Avanzamos juntos para descubrir nuevos relatos." % [int(echoes.get("phase", 1)), int(echoes.get("progress", 0))])
	var referrals: Dictionary = data.referrals
	_label("Invita a la aventura · Código %s\n%d pendientes · %d verificados" % [str(referrals.get("code", "")), int(referrals.get("pending", 0)), int(referrals.get("completed", 0))])
	_label("Cuando tu invitado complete una actividad y se verifique la invitación, podrán obtener una apariencia.")
	var copy_link := _button("Copiar enlace de invitación", func():
		DisplayServer.clipboard_set(web_base_url + "/play/campaign?ref=" + str(referrals.get("code", "")).uri_encode())
		notice = "Enlace copiado."
		_render()
	)
	copy_link.disabled = readonly or busy or web_base_url.is_empty() or str(referrals.get("code", "")).is_empty()
	if web_base_url.is_empty():
		_label("El enlace para invitar aún no está disponible.")
	if not referrals.get("applied", false):
		var code := LineEdit.new()
		code.placeholder_text = "Código de quien te invitó"
		code.accessibility_name = code.placeholder_text
		code.max_length = 16
		code.custom_minimum_size.y = 64
		code.text = invitation_draft
		code.text_changed.connect(func(value: String): invitation_draft = value)
		code.editable = not readonly and not busy
		add_child(code)
		_button("Aplicar invitación", func():
			if code.text.strip_edges().is_empty():
				notice = "Escribe un código de invitación."
				_render()
			else:
				await mutate("/campaign-journey/referrals", {"code": code.text.strip_edges()})
		)
	else:
		_label("Invitación registrada · " + str(INVITATION_STATES.get(str(referrals.get("eligibility", "")), "Pendiente de verificación")))
	_button("Actualizar actividades", load_today)

func mutate(path: String, body: Dictionary = {}) -> Dictionary:
	if busy or readonly:
		return ApiClient.failure(0, "Espera a la consulta actual.")
	busy = true
	notice = "Guardando tu solicitud…"
	_render()
	var epoch := generation
	var result := await api.request(path, HTTPClient.METHOD_POST, body)
	if epoch != generation or not is_inside_tree():
		return ApiClient.failure(0, "Acción cancelada.")
	busy = false
	if result.status == 401:
		authentication_required.emit()
	# These endpoints do not use mutation IDs. Reconcile once; never blindly retry
	# a timed-out POST or grant a reward locally.
	notice = "Actividad confirmada. Consultando tu progreso…" if result.ok else "No se pudo confirmar la solicitud. Revisamos el estado guardado; no la repetimos automáticamente."
	await load_today()
	return result

func _label(text: String) -> Label:
	var label := Label.new()
	label.text = text
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	add_child(label)
	return label

func _button(text: String, callback: Callable) -> Button:
	var button := Button.new()
	button.text = text
	button.accessibility_name = text
	button.custom_minimum_size.y = 64
	button.disabled = readonly or busy
	button.pressed.connect(callback)
	add_child(button)
	return button

func _exit_tree() -> void:
	generation += 1
