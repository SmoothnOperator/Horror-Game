extends Node
class_name HorrorBackendClient
## Lightweight REST + WebSocket client for the Co-op Horror Game Backend.
## Works on Windows, Linux, macOS, Android, iOS, and Web (HTML5) exports.

signal lobby_event(event_type: String, payload: Dictionary, sender_id: String)
signal socket_state_changed(connected: bool)

@export var base_url: String = "http://localhost:3000"
@export var ws_url: String = "ws://localhost:3000/ws"

var access_token: String = ""
var refresh_token: String = ""
var player_id: String = ""
var current_lobby_id: String = ""
var reconnect_token: String = ""

var _socket: WebSocketPeer = null
var _was_connected: bool = false
var _telemetry_queue: Array[Dictionary] = []
var _session_id: String = ""

func _ready() -> void:
	_session_id = "sess-%d-%d" % [Time.get_unix_time_from_system(), randi() % 99999]

func _process(_delta: float) -> void:
	if _socket == null:
		return
	_socket.poll()
	var state := _socket.get_ready_state()
	if state == WebSocketPeer.STATE_OPEN:
		if not _was_connected:
			_was_connected = true
			socket_state_changed.emit(true)
		while _socket.get_available_packet_count() > 0:
			var raw := _socket.get_packet().get_string_from_utf8()
			var parsed = JSON.parse_string(raw)
			if parsed is Dictionary:
				lobby_event.emit(
					String(parsed.get("type", "")),
					parsed.get("payload", {}),
					String(parsed.get("playerId", ""))
				)
	elif state == WebSocketPeer.STATE_CLOSED and _was_connected:
		_was_connected = false
		socket_state_changed.emit(false)

func _request_json(method: int, path: String, body: Variant = null, auth: bool = true) -> Dictionary:
	var http := HTTPRequest.new()
	add_child(http)

	var headers: PackedStringArray = ["Content-Type: application/json"]
	if auth and access_token != "":
		headers.append("Authorization: Bearer %s" % access_token)

	var payload_str := ""
	if body != null:
		payload_str = JSON.stringify(body)

	var err := http.request(base_url + path, headers, method, payload_str)
	if err != OK:
		http.queue_free()
		return {"ok": false, "status": 0, "data": {"error": "REQUEST_FAILED"}}

	var result: Array = await http.request_completed
	http.queue_free()

	var status_code: int = result[1]
	var response_bytes: PackedByteArray = result[3]
	var text := response_bytes.get_string_from_utf8()
	var data = JSON.parse_string(text)
	if not (data is Dictionary):
		data = {"raw": text}

	return {
		"ok": status_code >= 200 and status_code < 300,
		"status": status_code,
		"data": data,
	}

# --- Auth ---
func login_guest(display_name: String = "") -> Dictionary:
	var body := {}
	if display_name != "":
		body["displayName"] = display_name
	var res := await _request_json(HTTPClient.METHOD_POST, "/v1/auth/guest", body, false)
	if res.ok:
		access_token = res.data.get("accessToken", "")
		refresh_token = res.data.get("refreshToken", "")
		var player: Dictionary = res.data.get("player", {})
		player_id = player.get("id", "")
	return res

# --- Remote Config ---
func fetch_remote_config() -> Dictionary:
	return await _request_json(HTTPClient.METHOD_GET, "/v1/config", null, false)

# --- Cloud Saves ---
func save_slot(slot_index: int, state_payload: Dictionary, expected_revision: int = -1, unlocked_endings: Array[String] = []) -> Dictionary:
	var body := {
		"schemaVersion": 1,
		"statePayload": state_payload,
		"unlockedEndings": unlocked_endings,
	}
	if expected_revision >= 0:
		body["expectedRevision"] = expected_revision
	return await _request_json(HTTPClient.METHOD_PUT, "/v1/saves/%d" % slot_index, body)

func load_slot(slot_index: int) -> Dictionary:
	return await _request_json(HTTPClient.METHOD_GET, "/v1/saves/%d" % slot_index)

# --- Co-op Lobbies ---
func create_lobby(max_players: int = 4, region: String = "global") -> Dictionary:
	var res := await _request_json(HTTPClient.METHOD_POST, "/v1/lobbies", {
		"maxPlayers": max_players,
		"region": region,
	})
	if res.ok:
		var lobby: Dictionary = res.data.get("lobby", {})
		current_lobby_id = lobby.get("id", "")
		reconnect_token = res.data.get("reconnectToken", "")
	return res

func join_lobby_by_code(code: String) -> Dictionary:
	var res := await _request_json(HTTPClient.METHOD_POST, "/v1/lobbies/join", {
		"code": code.to_upper().strip_edges(),
	})
	if res.ok:
		var lobby: Dictionary = res.data.get("lobby", {})
		current_lobby_id = lobby.get("id", "")
		reconnect_token = res.data.get("reconnectToken", "")
	return res

func reconnect_lobby() -> Dictionary:
	if current_lobby_id == "" or reconnect_token == "":
		return {"ok": false, "status": 0, "data": {"error": "NO_RECONNECT_SESSION"}}
	return await _request_json(
		HTTPClient.METHOD_POST,
		"/v1/lobbies/%s/reconnect" % current_lobby_id,
		{"reconnectToken": reconnect_token}
	)

func set_ready(is_ready: bool) -> Dictionary:
	return await _request_json(
		HTTPClient.METHOD_POST,
		"/v1/lobbies/%s/ready" % current_lobby_id,
		{"isReady": is_ready}
	)

func start_lobby() -> Dictionary:
	return await _request_json(
		HTTPClient.METHOD_POST,
		"/v1/lobbies/%s/start" % current_lobby_id,
		{}
	)

func connect_lobby_socket() -> int:
	if current_lobby_id == "" or access_token == "":
		return ERR_UNCONFIGURED
	_socket = WebSocketPeer.new()
	var url := "%s?token=%s&lobbyId=%s" % [
		ws_url,
		access_token.uri_encode(),
		current_lobby_id.uri_encode(),
	]
	return _socket.connect_to_url(url)

func send_ws_state(payload: Dictionary) -> void:
	if _socket != null and _socket.get_ready_state() == WebSocketPeer.STATE_OPEN:
		_socket.send_text(JSON.stringify({"type": "state", "payload": payload}))

func send_ws_ping() -> void:
	if _socket != null and _socket.get_ready_state() == WebSocketPeer.STATE_OPEN:
		_socket.send_text(JSON.stringify({"type": "ping"}))

func disconnect_socket() -> void:
	if _socket != null:
		_socket.close()
		_socket = null
		_was_connected = false

# --- Telemetry (Batched / Offline-safe) ---
func queue_telemetry(scene_id: String, event_type: String, pos: Vector3, metadata: Dictionary = {}) -> void:
	_telemetry_queue.append({
		"sessionId": _session_id,
		"lobbyId": current_lobby_id if current_lobby_id != "" else null,
		"sceneId": scene_id,
		"eventType": event_type,
		"posX": pos.x,
		"posY": pos.y,
		"posZ": pos.z,
		"metadata": metadata,
	})

func flush_telemetry() -> Dictionary:
	if _telemetry_queue.is_empty():
		return {"ok": true, "status": 200, "data": {"accepted": 0}}
	var batch := _telemetry_queue.duplicate()
	var res := await _request_json(HTTPClient.METHOD_POST, "/v1/telemetry/batch", {"events": batch})
	if res.ok:
		_telemetry_queue.clear()
	return res
