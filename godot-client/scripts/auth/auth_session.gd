class_name AuthSession
extends Node

signal authenticated
signal signed_out

var api: ApiClient
var config: ClientConfig
var refresh_token := ""
var expires_at := 0
var generation := 0

func configure(client: ApiClient, settings: ClientConfig) -> void:
	api = client
	config = settings
	api.refresh_callback = refresh_session

func request_otp(email: String) -> Dictionary:
	return await _auth_request("/otp", {"email": email.strip_edges(), "create_user": true})

func login_local() -> Dictionary:
	if config == null or not config.permits_local_identity():
		return ApiClient.failure(403, "El acceso local solo está disponible en pruebas con backend local.")
	generation += 1
	var epoch := generation
	api.invalidate_identity()
	refresh_token = ""
	expires_at = 0
	var status := await api.request("/local/status")
	if epoch != generation:
		return ApiClient.failure(0, "La sesión fue cerrada.")
	if not status.ok:
		return status
	var marker: Variant = status.data
	if not marker is Dictionary or marker.get("local_development") != true or marker.get("auth_mode") != "local_development" or marker.get("database") != "sqlite" or marker.get("product_mode") != "non_gambling":
		return ApiClient.failure(403, "El servidor no confirmó el entorno local de pruebas.")
	var policy := await api.request("/product/policy")
	if epoch != generation:
		return ApiClient.failure(0, "La sesión fue cerrada.")
	if not policy.ok:
		return policy
	var data: Variant = policy.data
	if not data is Dictionary or data.get("product_mode") != "non_gambling" or not data.get("gameplay") is Dictionary or data.gameplay.get("free_play") != true:
		return ApiClient.failure(403, "La política no permite la campaña gratuita.")
	if not config.permits_local_identity():
		return ApiClient.failure(403, "La configuración local cambió.")
	api.dev_user = "local:campaign-player"
	authenticated.emit()
	return {"ok": true, "status": 200, "data": {}, "error": ""}

func verify_otp(email: String, code: String) -> Dictionary:
	generation += 1
	var epoch := generation
	var result := await _auth_request("/verify", {"email": email.strip_edges(), "token": code.strip_edges(), "type": "email"})
	return _accept(result, epoch, true)

func refresh_session() -> Dictionary:
	if refresh_token.is_empty():
		return ApiClient.failure(401, "Inicia sesión para continuar.")
	var epoch := generation
	var result := await _auth_request("/token?grant_type=refresh_token", {"refresh_token": refresh_token})
	return _accept(result, epoch)

func logout() -> void:
	generation += 1
	api.invalidate_identity()
	refresh_token = ""
	expires_at = 0
	api.token_expires_at = 0
	signed_out.emit()

func _auth_request(path: String, body: Dictionary) -> Dictionary:
	return await api.send_json(config.supabase_url + "/auth/v1" + path, HTTPClient.METHOD_POST, body,
		PackedStringArray(["Content-Type: application/json", "apikey: " + config.supabase_public_key]))

func _accept(result: Dictionary, epoch: int, notify: bool = false) -> Dictionary:
	if epoch != generation:
		return ApiClient.failure(0, "La sesión fue cerrada.")
	if result.ok:
		var data: Variant = result.data
		if not data is Dictionary or str(data.get("access_token", "")).is_empty() or str(data.get("refresh_token", "")).is_empty():
			return ApiClient.failure(0, "Respuesta de acceso incompleta.")
		if notify:
			api.invalidate_identity()
		api.access_token = data.access_token
		refresh_token = data.refresh_token
		expires_at = int(Time.get_unix_time_from_system()) + int(data.get("expires_in", 3600))
		api.token_expires_at = expires_at
		if notify:
			authenticated.emit()
		# Tokens remain only in this object, never returned to UI or written to disk.
		return {"ok": true, "status": result.status, "data": {}, "error": ""}
	return result
