class_name CampaignSession
extends Node

signal snapshot_changed(snapshot: Dictionary)
signal campaign_changed(campaign: Dictionary)
signal operation_failed(result: Dictionary)
signal busy_changed(value: bool)

var api: ApiClient
var snapshot: Dictionary = {}
var campaign: Dictionary = {}
var pending: Dictionary = {}
var controller_id := ""
var busy := false
var generation := 0
var _poll_elapsed := 0.0
var suspended := false
var _polling := false
var _waiting_for_poll := false

func configure(client: ApiClient) -> void:
	api = client
	var path := "user://controller_id.txt"
	if FileAccess.file_exists(path):
		controller_id = FileAccess.get_file_as_string(path).strip_edges()
	if controller_id.length() != 32 or not controller_id.is_valid_hex_number(false):
		controller_id = new_request_id()
		var file := FileAccess.open(path, FileAccess.WRITE)
		if file != null:
			file.store_string(controller_id)

static func new_request_id() -> String:
	return Crypto.new().generate_random_bytes(16).hex_encode()

func _process(delta: float) -> void:
	_poll_elapsed += delta
	if api != null and not suspended and snapshot.get("status") != "finished" and api.has_identity() and not busy and pending.is_empty() and not snapshot.is_empty() and _poll_elapsed >= 1.0:
		_poll_elapsed = 0.0
		_poll()

func set_suspended(value: bool) -> void:
	suspended = value
	_poll_elapsed = 0.0

func stop() -> void:
	generation += 1
	snapshot = {}
	campaign = {}
	pending = {}
	# Old in-flight responses may complete, but cannot modify this generation.
	snapshot_changed.emit(snapshot)
	campaign_changed.emit(campaign)

func load_campaign() -> Dictionary:
	if busy:
		return ApiClient.failure(0, "Espera a que termine la solicitud actual.")
	var epoch := generation
	_set_busy(true)
	var result := await api.request("/campaign")
	_set_busy(false)
	if epoch != generation:
		return ApiClient.failure(0, "Solicitud cancelada.")
	if result.ok and result.data is Dictionary:
		campaign = result.data
		campaign_changed.emit(campaign)
	elif not result.ok:
		operation_failed.emit(result)
	return result

func start_session(options: Dictionary) -> Dictionary:
	var epoch := generation
	if busy and _polling and _waiting_for_poll:
		return ApiClient.failure(0, "Ya hay una acción esperando la conexión.")
	if busy and _polling:
		_waiting_for_poll = true
	while busy and _polling:
		await busy_changed
		if epoch != generation:
			_waiting_for_poll = false
			return ApiClient.failure(0, "Solicitud cancelada.")
	_waiting_for_poll = false
	if busy or not pending.is_empty():
		return ApiClient.failure(0, "Hay una solicitud pendiente. Reinténtala primero.")
	var body := options.duplicate(true)
	body["request_id"] = new_request_id()
	body["controller_id"] = controller_id
	pending = {"path": "/campaign/sessions", "body": body}
	return await retry_pending()

func action(action_name: String, fields: Dictionary = {}) -> Dictionary:
	var epoch := generation
	if busy and _polling and _waiting_for_poll:
		return ApiClient.failure(0, "Ya hay una acción esperando la conexión.")
	if busy and _polling:
		_waiting_for_poll = true
	while busy and _polling:
		await busy_changed
		if epoch != generation:
			_waiting_for_poll = false
			return ApiClient.failure(0, "Solicitud cancelada.")
	_waiting_for_poll = false
	if busy or not pending.is_empty() or snapshot.is_empty():
		return ApiClient.failure(0, "Espera o reintenta la solicitud pendiente.")
	if not action_name in ["mark", "claim", "pause", "resume", "abandon", "powerup", "takeover", "continue"]:
		return ApiClient.failure(0, "Acción inválida.")
	if not snapshot.get("can_control", false) and action_name != "takeover":
		return ApiClient.failure(409, "Esta partida está en otro dispositivo.")
	var body := fields.duplicate(true)
	body["action"] = action_name
	body["request_id"] = new_request_id()
	body["controller_id"] = controller_id
	pending = {"path": "/campaign/sessions/" + str(snapshot.id).uri_encode() + "/actions", "body": body}
	return await retry_pending()

func retry_pending() -> Dictionary:
	if busy or pending.is_empty():
		return ApiClient.failure(0, "No hay una solicitud disponible para reintentar.")
	var epoch := generation
	_set_busy(true)
	# Preserve the same operation body/id if the response is lost or times out.
	var result := await api.request(pending.path, HTTPClient.METHOD_POST, pending.body)
	_set_busy(false)
	if epoch != generation:
		return ApiClient.failure(0, "Solicitud cancelada.")
	if result.ok:
		result = _accept_snapshot(result)
		if result.ok:
			pending = {}
	else:
		# Retain ambiguous transport/5xx and auth failures until explicit retry.
		if result.status >= 400 and result.status < 500 and result.status not in [401, 408, 429]:
			pending = {}
		operation_failed.emit(result)
	return result

func resume_session(id: String) -> Dictionary:
	if busy or not pending.is_empty():
		return ApiClient.failure(0, "Hay una solicitud pendiente.")
	return await _poll(id)

func _poll(id: String = "") -> Dictionary:
	var target := id if not id.is_empty() else str(snapshot.get("id", ""))
	if target.is_empty():
		return ApiClient.failure(0, "No hay partida activa.")
	var epoch := generation
	_polling = true
	_set_busy(true)
	var result := await api.request("/campaign/sessions/" + target.uri_encode() + "?controller_id=" + controller_id.uri_encode())
	_polling = false
	if epoch != generation:
		_set_busy(false)
		return ApiClient.failure(0, "Solicitud cancelada.")
	if result.ok:
		result = _accept_snapshot(result)
	else:
		operation_failed.emit(result)
	_set_busy(false)
	return result

func _accept_snapshot(result: Dictionary) -> Dictionary:
	if CampaignContract.validate_session(result.data).is_empty():
		snapshot = result.data
		_poll_elapsed = 0.0
		snapshot_changed.emit(snapshot)
		return result
	else:
		var failure := ApiClient.failure(0, "La respuesta de partida no es válida. Reintenta la misma solicitud.")
		operation_failed.emit(failure)
		return failure

func _set_busy(value: bool) -> void:
	busy = value
	busy_changed.emit(value)
