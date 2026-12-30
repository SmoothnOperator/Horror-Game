# Godot 4 Integration Guide

1. Copy `HorrorBackendClient.gd` into your Godot 4 project (for example `res://scripts/HorrorBackendClient.gd`).
2. Add it as an **Autoload** (`Project -> Project Settings -> Autoload`) named `Backend`, or attach it to a root `Node`.
3. Set `base_url` and `ws_url`:
   - Local laptop testing: `http://localhost:3000` and `ws://localhost:3000/ws`
   - Android emulator: `http://10.0.2.2:3000` and `ws://10.0.2.2:3000/ws`
   - Production (all devices): `https://your-domain.com` and `wss://your-domain.com/ws`

## Quick Usage Example

```gdscript
func _ready() -> void:
	Backend.lobby_event.connect(_on_lobby_event)

	var auth := await Backend.login_guest("Alice")
	if not auth.ok:
		push_error("Login failed: %s" % str(auth.data))
		return

	var cfg := await Backend.fetch_remote_config()
	print("Scare cooldown:", cfg.data.values.scareCooldownSeconds)

	var created := await Backend.create_lobby(4)
	print("Share room code:", created.data.lobby.code)
	Backend.connect_lobby_socket()

	Backend.queue_telemetry("basement_01", "jumpscare", Vector3(4.2, 0.0, -7.8), {"scareId": "locker_slam"})
	await Backend.flush_telemetry()

func _on_lobby_event(event_type: String, payload: Dictionary, sender_id: String) -> void:
	print("[%s] from %s -> %s" % [event_type, sender_id, str(payload)])
```

> **Note for Web (HTML5) Exports**: Always serve the backend over HTTPS/WSS in production so browsers allow requests without mixed-content blocks.
