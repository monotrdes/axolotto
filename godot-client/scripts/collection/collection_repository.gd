class_name CollectionRepository
extends RefCounted
## Account-scoped inventory. Only explicit retries replay a pending idempotent action.
signal updated
signal authentication_required
var api: Variant
var inventory: Dictionary = {}
var opening: Dictionary = {}
var pending: Dictionary = {}
var busy := false
var error := ""
var _epoch := 0
var _opened: Dictionary = {}

func configure(client: Variant) -> void:
	reset()
	api = client

func reset() -> void:
	_epoch += 1
	inventory = {}; opening = {}; pending = {}; _opened = {}
	busy = false; error = ""
	updated.emit()

func load() -> void:
	if busy or api == null:
		return
	busy = true; error = ""; updated.emit()
	var epoch := _epoch
	var result: Dictionary = await api.request("/campaign-journey/collection-v2")
	if epoch != _epoch:
		return
	busy = false
	_accept_inventory(result)
	updated.emit()

func _accept_inventory(result: Dictionary) -> void:
	if result.get("ok", false) and _valid_inventory(result.get("data")):
		inventory = result.data.duplicate(true)
	else:
		_fail(result)

func _valid_inventory(data: Variant) -> bool:
	if not data is Dictionary or not data.get("cards") is Array or not data.get("packs") is Array or not data.get("coins") is Dictionary:
		return false
	for card in data.cards:
		if not card is Dictionary:
			return false
		for key in ["number", "name", "total", "available", "locked", "discovered", "copies"]:
			if not card.has(key):
				return false
		if not card.copies is Array:
			return false
		for copy in card.copies:
			if not copy is Dictionary or not copy.has("serial_number") or not copy.has("status"):
				return false
	for pack in data.packs:
		if not pack is Dictionary or not pack.has("id") or not pack.has("status") or not pack.has("title") or not pack.has("card_count"):
			return false
	for key in ["balance", "pack_cost"]:
		if not data.coins.get(key) is float and not data.coins.get(key) is int:
			return false
	return true

func _valid_copies(data: Variant) -> bool:
	if not data is Dictionary or not data.get("copies") is Array or data.copies.is_empty():
		return false
	var ids: Dictionary = {}
	for copy in data.copies:
		if not copy is Dictionary:
			return false
		for key in ["identity_number", "name", "serial_number"]:
			if not copy.has(key):
				return false
		if copy.get("transfer_class") != "playbound":
			return false
		if not copy.get("id") is String or ids.has(copy.id):
			return false
		ids[copy.id] = true
		if int(copy.identity_number) < 1 or int(copy.identity_number) > 54 or int(copy.serial_number) < 1:
			return false
	return true

func _fail(result: Dictionary) -> void:
	error = str(result.get("error", "No se pudo cargar tu colección."))
	if int(result.get("status", 0)) == 401:
		authentication_required.emit()

func open_pack(grant_id: String) -> void:
	if busy or not pending.is_empty() or not opening.is_empty() or _opened.has(grant_id):
		return
	if not grant_id.is_valid_filename() or grant_id.length() > 36:
		return
	var before: Dictionary = {}
	for card in inventory.get("cards", []):
		before[int(card.number)] = {"discovered": card.get("discovered", false), "total": card.get("total", 0)}
	pending = {"kind": "open", "grant_id": grant_id, "before": before}
	await _mutate()

func buy_pack() -> void:
	if busy or not pending.is_empty() or not opening.is_empty() or not can_obtain_pack():
		return
	var bytes := Crypto.new().generate_random_bytes(16)
	pending = {"kind": "buy", "request_id": bytes.hex_encode()}
	await _mutate()

func can_obtain_pack() -> bool:
	var coins: Dictionary = inventory.get("coins", {})
	return int(coins.get("pack_cost", 0)) > 0 and int(coins.get("balance", 0)) >= int(coins.get("pack_cost", 0))

func retry_pending() -> void:
	if not busy and not pending.is_empty():
		await _mutate()

func _mutate() -> void:
	if api == null:
		return
	busy = true; error = ""; updated.emit()
	var epoch := _epoch
	var operation := pending.duplicate(true)
	var path := "/campaign-journey/packs/buy/base" if operation.kind == "buy" else "/campaign-journey/packs/%s/open" % operation.grant_id
	var body: Dictionary = {"request_id": operation.request_id} if operation.kind == "buy" else {}
	var result: Dictionary = await api.request(path, HTTPClient.METHOD_POST, body)
	if epoch != _epoch:
		return
	if not result.get("ok", false):
		busy = false
		_fail(result)
		# A lost response is ambiguous; retain the exact request id/grant for recovery.
		if int(result.get("status", 0)) in [400, 403, 404, 409, 422]:
			pending = {}
		updated.emit()
		return
	if operation.kind == "buy":
		var purchase: Variant = result.get("data")
		if not purchase is Dictionary or not purchase.get("pack") is Dictionary or not purchase.pack.has("id"):
			busy = false; error = "La respuesta del sobrecito no es válida. Reintenta para recuperarlo."; updated.emit()
			return
	if operation.kind == "open":
		var data: Variant = result.get("data")
		if not _valid_copies(data):
			busy = false; error = "La respuesta del sobrecito no es válida. Reintenta para recuperarlo."; updated.emit()
			return
		var copies: Array = []
		var seen: Dictionary = {}
		for copy in data.copies:
			var item: Dictionary = copy.duplicate(true)
			var number := int(item.identity_number)
			var previous: Dictionary = operation.before.get(number, {})
			item["is_new"] = not previous.get("discovered", false) and not seen.has(number)
			item["owned_before"] = int(previous.get("total", 0)) + int(seen.get(number, 0))
			seen[number] = int(seen.get(number, 0)) + 1
			copies.append(item)
		opening = {"stage": "sealed", "index": -1, "copies": copies}
		_opened[operation.grant_id] = true
	pending = {}
	var refreshed: Dictionary = await api.request("/campaign-journey/collection-v2")
	if epoch != _epoch:
		return
	busy = false
	_accept_inventory(refreshed)
	updated.emit()

func advance_opening() -> void:
	if opening.is_empty():
		return
	if opening.stage == "sealed":
		opening.stage = "revealing"; opening.index = 0
	elif opening.stage == "revealing":
		if opening.index + 1 < opening.copies.size():
			opening.index += 1
		else:
			opening.stage = "summary"
	updated.emit()

func summarize_opening() -> void:
	if not opening.is_empty():
		opening.stage = "summary"; updated.emit()

func close_opening() -> void:
	if opening.get("stage") == "summary":
		opening = {}; updated.emit()
