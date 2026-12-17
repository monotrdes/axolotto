class_name ApiClient
extends Node

var access_token := ""
var dev_user := ""
var config: ClientConfig
var refresh_callback: Callable
var token_expires_at := 0
var _refreshing := false
var _last_refresh: Dictionary = {}
var identity_generation := 0
signal refresh_completed

func configure(value: ClientConfig) -> void:
	config = value

func invalidate_identity() -> void:
	identity_generation += 1
	access_token = ""
	dev_user = ""
	token_expires_at = 0

func has_identity() -> bool:
	return not access_token.is_empty() or (config != null and config.permits_local_identity() and dev_user == "local:campaign-player")

func _backend_headers() -> PackedStringArray:
	var headers := PackedStringArray(["Content-Type: application/json", "Cache-Control: no-store, no-cache", "Pragma: no-cache"])
	if not access_token.is_empty():
		headers.append("Authorization: Bearer " + access_token)
	elif config != null and config.permits_local_identity() and dev_user == "local:campaign-player":
		headers.append("X-Dev-User: " + dev_user)
	return headers

func request(path: String, method: int = HTTPClient.METHOD_GET, body: Dictionary = {}) -> Dictionary:
	if config == null or not path.begins_with("/") or path.begins_with("//"):
		return failure(0, "Solicitud inválida.")
	var epoch := identity_generation
	if not access_token.is_empty() and token_expires_at > 0 and Time.get_unix_time_from_system() >= token_expires_at - 30:
		var refreshed := await _refresh_access()
		if epoch != identity_generation:
			return failure(0, "La cuenta cambió. Solicitud cancelada.")
		if not refreshed.ok:
			return refreshed
	var used_token := access_token
	var result := await _backend_request(path, method, body)
	if epoch != identity_generation:
		return failure(0, "La cuenta cambió. Solicitud cancelada.")
	if result.status == 401 and not access_token.is_empty() and refresh_callback.is_valid():
		if access_token != used_token:
			return await _retry_same_identity(path, method, body, epoch)
		var refreshed := await _refresh_access()
		if epoch != identity_generation:
			return failure(0, "La cuenta cambió. Solicitud cancelada.")
		if refreshed.ok:
			return await _retry_same_identity(path, method, body, epoch)
		return refreshed
	return result

func _retry_same_identity(path: String, method: int, body: Dictionary, epoch: int) -> Dictionary:
	var result := await _backend_request(path, method, body)
	if epoch != identity_generation:
		return failure(0, "La cuenta cambió. Solicitud cancelada.")
	return result

func _backend_request(path: String, method: int, body: Dictionary) -> Dictionary:
	return await send_json(config.api_base_url + path, method, body, _backend_headers())

func _refresh_access() -> Dictionary:
	if not refresh_callback.is_valid():
		return failure(401, "Vuelve a iniciar sesión.")
	if _refreshing:
		await refresh_completed
		return _last_refresh
	_refreshing = true
	_last_refresh = await refresh_callback.call()
	if not _last_refresh.ok and _last_refresh.get("status", 0) in [400, 401, 403]:
		_last_refresh = failure(401, "Tu acceso necesita renovarse. Vuelve a entrar a tu cuenta.")
	_refreshing = false
	refresh_completed.emit()
	return _last_refresh

func send_json(url: String, method: int, body: Dictionary, headers: PackedStringArray) -> Dictionary:
	if config == null or not config.permits_url(url.split("?")[0]):
		return failure(0, "La conexión requiere una URL segura.")
	var http := HTTPRequest.new()
	http.timeout = 15.0
	http.max_redirects = 0 # Do not forward credentials across redirects.
	http.body_size_limit = 4 * 1024 * 1024
	add_child(http)
	var payload := "" if method == HTTPClient.METHOD_GET else JSON.stringify(body)
	var started := http.request(url, headers, method, payload)
	if started != OK:
		http.queue_free()
		return failure(0, "No se pudo iniciar la conexión.")
	var response: Array = await http.request_completed
	http.queue_free()
	var status := int(response[1])
	if int(response[0]) != HTTPRequest.RESULT_SUCCESS:
		return failure(status, "Conexión interrumpida. Puedes reintentar.")
	var data: Variant = JSON.parse_string((response[3] as PackedByteArray).get_string_from_utf8())
	if status >= 200 and status < 300 and (data != null or status == 204):
		return {"ok": true, "status": status, "data": data, "error": ""}
	# Never surface server payloads that might contain identifiers or secrets.
	var message := "El servidor rechazó la solicitud (%s)." % status
	if status == 401:
		message = "La sesión expiró. Vuelve a iniciar sesión."
	elif status == 409:
		message = "La partida cambió o está controlada desde otro dispositivo."
	elif status == 429:
		message = "Demasiados intentos. Espera antes de reintentar."
	return failure(status, message)

static func failure(status: int, message: String) -> Dictionary:
	return {"ok": false, "status": status, "data": null, "error": message}
