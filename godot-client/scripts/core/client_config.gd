class_name ClientConfig
extends RefCounted

var api_base_url := ""
var supabase_url := ""
var supabase_public_key := ""
var web_base_url := ""
var allow_local_http := false
var auth_mode := "supabase"

func load_config() -> Dictionary:
	var path := "user://client_config.json" if FileAccess.file_exists("user://client_config.json") else "res://config.example.json"
	if not FileAccess.file_exists("user://client_config.json") and OS.has_feature("debug") and OS.has_feature("local_development"):
		path = "res://config.local.example.json"
	if not FileAccess.file_exists("user://client_config.json") and FileAccess.file_exists("res://config.local.json"):
		path = "res://config.local.json"
	if not FileAccess.file_exists(path):
		return {"ok": false, "error": "Falta la configuración pública del cliente."}
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not parsed is Dictionary:
		return {"ok": false, "error": "La configuración debe ser un objeto JSON."}
	api_base_url = str(parsed.get("api_base_url", "")).trim_suffix("/")
	supabase_url = str(parsed.get("supabase_url", "")).trim_suffix("/")
	supabase_public_key = str(parsed.get("supabase_public_key", parsed.get("public_key", "")))
	web_base_url = str(parsed.get("web_base_url", "")).trim_suffix("/")
	allow_local_http = OS.has_feature("debug") and parsed.get("allow_local_http", false) == true
	auth_mode = str(parsed.get("auth_mode", "supabase"))
	if not permits_url(api_base_url) or not api_base_url.ends_with("/api/v1"):
		return {"ok": false, "error": "API inválida: usa HTTPS y el sufijo /api/v1."}
	if auth_mode == "local_development":
		if permits_local_identity():
			return {"ok": true, "error": ""}
		return {"ok": false, "error": "El acceso local requiere una compilación de pruebas y API en loopback."}
	if not permits_url(supabase_url) or not permits_url(web_base_url) or supabase_public_key.is_empty():
		return {"ok": false, "error": "Completa las URLs y la clave pública de Supabase."}
	if not is_public_supabase_key(supabase_public_key):
		return {"ok": false, "error": "Usa exclusivamente una clave pública publishable o anon de Supabase."}
	return {"ok": true, "error": ""}

func permits_local_identity() -> bool:
	return OS.has_feature("debug") and allow_local_http and auth_mode == "local_development" and is_loopback_url(api_base_url) and permits_url(api_base_url) and api_base_url.ends_with("/api/v1")

static func is_loopback_url(url: String) -> bool:
	if not url.begins_with("http://") or url.contains("@") or url.contains("?") or url.contains("#"):
		return false
	return url.substr(7).split("/")[0].split(":")[0] in ["localhost", "127.0.0.1"]

static func is_public_supabase_key(key: String) -> bool:
	if key.begins_with("sb_publishable_"):
		return key.length() > "sb_publishable_".length()
	var parts := key.split(".")
	if parts.size() != 3:
		return false
	var encoded := parts[1].replace("-", "+").replace("_", "/")
	while encoded.length() % 4 != 0:
		encoded += "="
	var payload: Variant = JSON.parse_string(Marshalls.base64_to_utf8(encoded))
	return payload is Dictionary and payload.get("role", "") == "anon"

func permits_url(url: String) -> bool:
	if url.contains("@") or url.contains("?") or url.contains("#"):
		return false
	if url.begins_with("https://"):
		return url.substr(8).split("/")[0].length() > 0
	if not allow_local_http or not url.begins_with("http://"):
		return false
	var host := url.substr(7).split("/")[0].split(":")[0]
	return host in ["localhost", "127.0.0.1"]
