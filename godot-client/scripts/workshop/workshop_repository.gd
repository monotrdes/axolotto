class_name WorkshopRepository
extends RefCounted
signal updated
signal changed
signal authentication_required
var api: Variant
var inventory: Dictionary = {}
var stats: Dictionary = {}
var pending: Dictionary = {}
var busy := false
var error := ""
var _epoch := 0

func configure(client: Variant) -> void:
	reset()
	api = client

func reset() -> void:
	_epoch += 1
	inventory = {}; stats = {}; pending = {}; busy = false; error = ""
	updated.emit()

func _fail(result: Dictionary) -> void:
	error = str(result.get("error", "No se pudo completar la solicitud."))
	if int(result.get("status", 0)) == 401:
		authentication_required.emit()

func _valid_inventory(data: Variant) -> bool:
	if not data is Dictionary or not data.get("cards") is Array or not data.get("boards") is Array or not data.get("loadout") is Array: return false
	for card in data.cards:
		if not card is Dictionary or not card.has("number") or not card.has("name") or not card.get("copies") is Array: return false
		for copy in card.copies:
			if not copy is Dictionary or not copy.get("id") is String or not copy.has("status") or not copy.has("serial_number"): return false
	for board in data.boards:
		if not board is Dictionary or not board.get("id") is String or not board.has("name") or not board.has("status"): return false
	for id in data.loadout:
		if not id is String: return false
	return true

func load() -> Dictionary:
	if busy or api == null: return {}
	busy = true; error = ""; updated.emit()
	var epoch := _epoch
	var result: Dictionary = await api.request("/campaign-journey/collection-v2")
	if epoch != _epoch: return {}
	busy = false
	if result.get("ok", false) and _valid_inventory(result.get("data")):
		inventory = result.data.duplicate(true)
	else: _fail(result)
	updated.emit()
	return result

func available_copies() -> Array:
	var copies: Array = []
	for card in inventory.get("cards", []):
		for copy in card.get("copies", []):
			if copy.get("status") == "available":
				var item: Dictionary = copy.duplicate(true)
				item["number"] = int(card.number); item["name"] = str(card.name)
				copies.append(item)
	return copies

func create_board(board_name: String, copy_ids: Array) -> Dictionary:
	if busy or not pending.is_empty(): return {}
	var available: Dictionary = {}
	for copy in available_copies(): available[str(copy.id)] = int(copy.number)
	var identities: Dictionary = {}
	for id in copy_ids:
		if not id is String or not available.has(id) or identities.has(available[id]):
			error = "Selecciona 16 copias disponibles de identidades diferentes."; updated.emit(); return {}
		identities[available[id]] = true
	if copy_ids.size() != 16 or board_name.strip_edges().is_empty() or board_name.length() > 50:
		error = "Pon un nombre y selecciona 16 identidades diferentes."; updated.emit(); return {}
	pending = {"kind": "create", "request_id": Crypto.new().generate_random_bytes(16).hex_encode(), "name": board_name.strip_edges(), "copy_ids": copy_ids.duplicate()}
	return await _mutate(false)

func dismantle_board(board_id: String) -> Dictionary:
	if busy or not pending.is_empty(): return {}
	var valid := false
	for board in inventory.get("boards", []):
		if board.get("id") == board_id and board.get("status") == "active": valid = true
	if not valid: return {}
	pending = {"kind": "dismantle", "board_id": board_id}
	return await _mutate(false)

func set_loadout(board_ids: Array, slots: int = 1) -> Dictionary:
	if busy or not pending.is_empty(): return {}
	var active: Dictionary = {}; var selected: Dictionary = {}
	for board in inventory.get("boards", []):
		if board.get("status") == "active": active[str(board.id)] = true
	for id in board_ids:
		if not id is String or not active.has(id) or selected.has(id): return {}
		selected[id] = true
	if board_ids.is_empty() or board_ids.size() > mini(slots, 4): return {}
	pending = {"kind": "loadout", "board_ids": board_ids.duplicate(), "request_id": Crypto.new().generate_random_bytes(16).hex_encode()}
	return await _mutate(false)

func retry_pending() -> Dictionary:
	if busy or pending.is_empty(): return {}
	return await _mutate(true)

func _mutate(reconcile: bool) -> Dictionary:
	if api == null: return {}
	busy = true; error = ""; updated.emit()
	var epoch := _epoch
	var operation := pending.duplicate(true)
	# Recover a committed creation from its origin before issuing another write.
	if reconcile and operation.kind == "create":
		var current: Dictionary = await api.request("/campaign-journey/collection-v2")
		if epoch != _epoch: return {}
		if not current.get("ok", false) or not _valid_inventory(current.get("data")):
			busy = false; _fail(current); updated.emit(); return current
		inventory = current.data.duplicate(true)
		for board in inventory.boards:
			if board.get("origin") == "request:" + str(operation.request_id):
				pending = {}; busy = false; changed.emit(); updated.emit()
				return {"ok": true, "status": 200, "data": board}
	var path := "/campaign-journey/sealed-boards"
	var method := HTTPClient.METHOD_POST
	var body: Dictionary = {"request_id": operation.get("request_id"), "name": operation.get("name"), "copy_ids": operation.get("copy_ids")}
	if operation.kind == "dismantle":
		path += "/%s/dismantle" % operation.board_id; body = {}
	elif operation.kind == "loadout":
		path = "/campaign-journey/loadout"; method = HTTPClient.METHOD_PUT
		body = {"request_id": operation.request_id, "board_ids": operation.board_ids}
	var result: Dictionary = await api.request(path, method, body)
	if epoch != _epoch: return {}
	if not result.get("ok", false):
		busy = false; _fail(result)
		if int(result.get("status", 0)) in [400, 403, 404, 409, 422]: pending = {}
		updated.emit(); return result
	var data: Variant = result.get("data")
	if not data is Dictionary or (operation.kind != "loadout" and not data.get("id") is String) or (operation.kind == "loadout" and not data.get("board_ids") is Array):
		busy = false; error = "Respuesta incompleta. Recupera la solicitud pendiente."; updated.emit()
		return {"ok": false, "status": 0, "error": error}
	pending = {}
	var refreshed: Dictionary = await api.request("/campaign-journey/collection-v2")
	if epoch != _epoch: return {}
	busy = false
	if refreshed.get("ok", false) and _valid_inventory(refreshed.get("data")): inventory = refreshed.data.duplicate(true)
	else: _fail(refreshed)
	changed.emit(); updated.emit()
	return result

func load_stats(board_id: String) -> Dictionary:
	if busy or api == null: return {}
	busy = true; error = ""; updated.emit()
	var epoch := _epoch
	var result: Dictionary = await api.request("/campaign-journey/sealed-boards/%s/stats" % board_id.uri_encode())
	if epoch != _epoch: return {}
	busy = false
	if result.get("ok", false) and result.get("data") is Dictionary: stats = result.data.duplicate(true)
	else: _fail(result)
	updated.emit(); return result
