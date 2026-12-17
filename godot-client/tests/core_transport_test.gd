extends SceneTree

class FakeApi extends ApiClient:
	var replies: Array = []
	var calls: Array = []
	var delay_next := false
	func request(path: String, method: int = HTTPClient.METHOD_GET, body: Dictionary = {}) -> Dictionary:
		calls.append({"path": path, "method": method, "body": body.duplicate(true)})
		if delay_next:
			delay_next = false
			await get_tree().process_frame
		return replies.pop_front()

class IdentityChangingApi extends ApiClient:
	var attempts := 0
	func _backend_request(_path: String, _method: int, _body: Dictionary) -> Dictionary:
		attempts += 1
		invalidate_identity()
		access_token = "new-account-token"
		return failure(401, "old response")

var refresh_calls := 0
var first_refresh_finished := false

func _fake_refresh() -> Dictionary:
	refresh_calls += 1
	await process_frame
	return {"ok": true, "status": 200, "data": {}, "error": ""}

func _start_refresh(api: ApiClient) -> void:
	await api._refresh_access()
	first_refresh_finished = true

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var config := ClientConfig.new()
	assert(config.permits_url("https://example.org/api/v1"))
	assert(not config.permits_url("http://example.org/api/v1"))
	assert(not config.permits_url("https://user@example.org/api/v1"))
	config.allow_local_http = true
	assert(config.permits_url("http://localhost:8001/api/v1"))
	assert(not config.permits_url("http://localhost.evil.org/api/v1"))
	config.api_base_url = "http://127.0.0.1:8012/api/v1"
	config.auth_mode = "local_development"
	assert(config.permits_local_identity() == OS.has_feature("debug"))
	var local_api := FakeApi.new()
	root.add_child(local_api)
	local_api.configure(config)
	assert(not local_api.has_identity())
	var local_auth := AuthSession.new()
	root.add_child(local_auth)
	local_auth.configure(local_api, config)
	local_api.replies.append({"ok": true, "status": 200, "data": {"local_development": true, "auth_mode": "local_development", "database": "sqlite", "product_mode": "non_gambling"}, "error": ""})
	local_api.replies.append({"ok": true, "status": 200, "data": {"product_mode": "non_gambling", "gameplay": {"free_play": true}}, "error": ""})
	var local_login := await local_auth.login_local()
	assert(local_login.ok and local_api.has_identity() and local_api.access_token.is_empty())
	assert(local_api._backend_headers().has("X-Dev-User: local:campaign-player"))
	config.api_base_url = "https://example.org/api/v1"
	assert(not local_api.has_identity())
	assert(not local_api._backend_headers().has("X-Dev-User: local:campaign-player"))
	config.api_base_url = "http://localhost.evil.org/api/v1"
	assert(not config.permits_local_identity())
	config.api_base_url = "http://127.0.0.1:8012/api/v1"
	config.allow_local_http = false
	assert(not config.permits_local_identity())
	config.allow_local_http = true
	local_auth.logout()
	assert(not local_api.has_identity() and local_api.dev_user.is_empty())
	local_api.replies.append({"ok": true, "status": 200, "data": {"auth_mode": "local_development"}, "error": ""})
	var rejected_local := await local_auth.login_local()
	assert(not rejected_local.ok and not local_api.has_identity())
	local_api.delay_next = true
	local_api.replies.append({"ok": true, "status": 200, "data": {"local_development": true, "auth_mode": "local_development", "database": "sqlite", "product_mode": "non_gambling"}, "error": ""})
	_cancel_local_login(local_auth)
	local_auth.logout()
	await process_frame
	assert(not local_api.has_identity())
	assert(ClientConfig.is_public_supabase_key("sb_publishable_test"))
	assert(not ClientConfig.is_public_supabase_key("sb_secret_test"))
	var anon_payload := Marshalls.utf8_to_base64('{"role":"anon"}').trim_suffix("=").trim_suffix("=")
	var secret_payload := Marshalls.utf8_to_base64('{"role":"service_role"}').trim_suffix("=").trim_suffix("=")
	assert(ClientConfig.is_public_supabase_key("e30." + anon_payload + ".signature"))
	assert(not ClientConfig.is_public_supabase_key("e30." + secret_payload + ".signature"))
	var crossing := IdentityChangingApi.new()
	root.add_child(crossing)
	crossing.configure(config)
	crossing.access_token = "old-account-token"
	crossing.refresh_callback = _fake_refresh
	var canceled := await crossing.request("/campaign/sessions", HTTPClient.METHOD_POST, {"request_id": "old-operation"})
	assert(not canceled.ok and crossing.attempts == 1 and refresh_calls == 0)
	_start_refresh(crossing)
	var joined := await crossing._refresh_access()
	await process_frame
	assert(joined.ok and refresh_calls == 1 and first_refresh_finished)
	var api := FakeApi.new()
	root.add_child(api)
	var session := CampaignSession.new()
	root.add_child(session)
	session.configure(api)
	api.replies.append(ApiClient.failure(0, "timeout"))
	var first := await session.start_session({"level_id": 1})
	assert(not first.ok and not session.pending.is_empty())
	var request_id: String = session.pending.body.request_id
	var fixture: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/session_started.json"))
	api.replies.append({"ok": true, "status": 200, "data": fixture, "error": ""})
	var retried := await session.retry_pending()
	assert(retried.ok and session.pending.is_empty())
	assert(api.calls[1].body.request_id == request_id)
	assert(api.calls[0].body == api.calls[1].body)
	assert(session.snapshot.id == fixture.id)
	var malformed := session._accept_snapshot({"data": {"id": "malformed"}})
	assert(not malformed.ok)
	assert(session.snapshot.id == fixture.id)
	api.delay_next = true
	api.replies.append({"ok": true, "status": 200, "data": fixture.duplicate(true), "error": ""})
	api.replies.append({"ok": true, "status": 200, "data": fixture.duplicate(true), "error": ""})
	session._poll()
	var waited := await session.action("pause")
	assert(waited.ok and api.calls[-2].method == HTTPClient.METHOD_GET and api.calls[-1].body.action == "pause")
	api.replies.append({"ok": true, "status": 200, "data": {"id": "malformed"}, "error": ""})
	var malformed_action := await session.action("pause")
	assert(not malformed_action.ok and not session.pending.is_empty())
	session.pending = {}
	api.access_token = "test-token"
	session.snapshot.status = "finished"
	var before := api.calls.size()
	session._process(2.0)
	assert(api.calls.size() == before)
	session.snapshot.status = "active"
	session.set_suspended(true)
	session._process(2.0)
	assert(api.calls.size() == before)
	session.snapshot.can_control = false
	var denied := await session.action("mark", {"board_id": 1, "cell": 0})
	assert(denied.status == 409 and api.calls.size() == before)
	session.stop()
	assert(session.snapshot.is_empty() and session.pending.is_empty())
	print("PASS: URL/key guards, stable retries, identity cancellation, single-flight refresh, DTO rejection, suspension/finished polling, authority and logout")
	quit(0)

func _cancel_local_login(auth: AuthSession) -> void:
	var result := await auth.login_local()
	assert(not result.ok)
