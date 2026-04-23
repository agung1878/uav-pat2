# Drone Management Backend

A Go backend for controlling drones via [MAVSDK](https://mavsdk.mavlink.io/) over gRPC, exposing REST APIs and WebSocket streams for telemetry and mission management.

## Architecture

```
┌──────────────┐     gRPC      ┌───────────────┐     MAVLink     ┌───────┐
│  This Server │ ◄──────────►  │  mavsdk_server │ ◄────────────►  │ Drone │
│  (Go :8080)  │    :50051     │               │                 │       │
└──────┬───────┘               └───────────────┘                 └───────┘
       │
       │  HTTP / WebSocket
       ▼
   Frontend
```

## Prerequisites

- **Go** 1.24+
- **mavsdk_server** running on `127.0.0.1:50051` (or configure via `.env`)
- A connected drone (hardware or SITL simulator)

## Quick Start

```bash
# Clone and enter the project
cd be/

# Copy and configure environment
cp .env.example .env

# Install dependencies
go mod tidy

# Run
go run main.go
```

## Configuration

All settings are loaded from environment variables (`.env` file auto-loaded):

| Variable | Default | Description |
|----------|---------|-------------|
| `MAVSDK_HOST` | `127.0.0.1` | MAVSDK gRPC server host |
| `MAVSDK_PORT` | `50051` | MAVSDK gRPC server port |
| `HTTP_PORT` | `8080` | HTTP server listen port |
| `TELEMETRY_RATE_MS` | `250` | WebSocket broadcast interval (ms) |
| `CORS_ORIGIN` | `*` | Allowed CORS origin |
| `LOG_LEVEL` | `info` | Log level: `debug`, `info`, `warn`, `error` |
| `DB_HOST` | `localhost` | PostgreSQL host |
| `DB_USER` | `postgres` | PostgreSQL user |
| `DB_PASSWORD` | `postgres` | PostgreSQL password |
| `DB_NAME` | `drone_db` | PostgreSQL database name |
| `DB_PORT` | `5432` | PostgreSQL port |
| `GOOGLE_CLIENT_ID` | | Google OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | | Google OAuth Client Secret |
| `SESSION_SECRET` | `very-secret-key` | JWT signing key |
| `AUTH_CALLBACK_URL` | | Redirect URL for Google OAuth |

## Project Structure

```
be/
├── main.go                          # Entry point
├── .env / .env.example              # Environment config
└── internal/
    ├── config/config.go             # Env-based configuration
    ├── drone/drone.go               # MAVSDK gRPC connection + plugins
    ├── telemetry/
    │   ├── data.go                  # Thread-safe telemetry store
    │   └── streamer.go              # Telemetry subscription goroutines
    ├── ws/hub.go                    # WebSocket hub (fan-out)
    ├── db/db.go                     # GORM PostgreSQL connection + models
    ├── auth/auth.go                 # JWT & OAuth logic
    ├── scheduler/scheduler.go       # Autonomous mission scheduling
    ├── handler/handler.go           # HTTP + WS route handlers
    └── server/server.go             # Server, routing, middleware
```

## Authentication

This API uses **JWT (JSON Web Tokens)** for authentication.

1. **Register**: `POST /api/auth/register`
2. **Login**: `POST /api/auth/login` (returns a token)
3. **Authorized Requests**: Include the token in the header of all subsequent requests:
   `Authorization: Bearer <your_token>`

Google OAuth is also supported via `/auth/google`.

## API Reference

### Health

| Endpoint | Method | Description | Protected? |
|----------|--------|-------------|------------|
| `/api/health` | GET | Server health check | No |
| `/api/auth/register` | POST | Register new user | No |
| `/api/auth/login` | POST | Email/Password login | No |
| `/auth/google` | GET | Start Google OAuth | No |
| `/api/user` | GET | Get current user profile | **Yes** |

### Telemetry

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/telemetry` | GET | Latest telemetry snapshot (JSON) |
| `/ws/telemetry` | WebSocket | Real-time telemetry stream (~4 Hz) |

<details>
<summary>Telemetry JSON shape</summary>

```json
{
  "lat": -6.26079,
  "lon": 106.96003,
  "abs_alt": 50.12,
  "rel_alt": 20.00,
  "vel_north": 1.5,
  "vel_east": 0.3,
  "vel_down": -0.1,
  "battery_v": 12.6,
  "battery_pct": 0.85,
  "armed": true,
  "in_air": true,
  "flight_mode": "FLIGHT_MODE_MISSION",
  "gps_num_satellites": 14,
  "gps_fix_type": "FIX_TYPE_3D_FIX",
  "heading_deg": 270.5,
  "mission_current": 2,
  "mission_total": 5,
  "timestamp": "2026-04-16T09:00:00.000Z"
}
```

</details>

### Drone Commands

All command endpoints are **POST** with no request body.

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/arm` | POST | Arm the drone |
| `/api/disarm` | POST | Disarm the drone (must be landed) |
| `/api/takeoff` | POST | Take off and hover |
| `/api/land` | POST | Land at current position |
| `/api/rtl` | POST | Return to launch position |
| `/api/hold` | POST | Hold/loiter at current position |
| `/api/kill` | POST | Emergency kill — motors off immediately |

<details>
<summary>Response shape</summary>

```json
{
  "success": true,
  "message": "Arm command sent"
}
```

```json
{
  "success": false,
  "message": "Arm failed",
  "error": "rpc error: code = Unknown desc = Arm rejected"
}
```

</details>

### Mission

| Endpoint | Method | Description | Protected? |
|----------|--------|-------------|------------|
| `/api/mission/upload` | POST | Upload waypoints to the drone | **Yes** |
| `/api/mission/start` | POST | Start the uploaded mission | **Yes** |
| `/api/mission/pause` | POST | Pause the active mission | **Yes** |
| `/api/mission/clear` | POST | Clear mission from the drone | **Yes** |
| `/api/mission/progress` | GET | Get current mission progress | **Yes** |
| `/api/mission/history` | GET | List mission history from DB | **Yes** |
| `/api/mission/schedule` | POST | Schedule a mission for later | **Yes** |
| `/ws/mission/progress` | WebSocket | Real-time progress stream | No |
<details>
<summary>Upload request body</summary>

```json
{
  "rtl_after_mission": true,
  "waypoints": [
    {
      "lat": -6.26079,
      "lon": 106.96003,
      "rel_alt": 20,
      "speed": 5,
      "is_fly_through": true,
      "gimbal_pitch_deg": -45,
      "gimbal_yaw_deg": 0,
      "loiter_time_s": 0,
      "acceptance_radius_m": 2,
      "yaw_deg": 0
    }
  ]
}
```

</details>

<details>
<summary>Schedule request body</summary>

```json
{
  "scheduled_at": "2026-04-21T10:30:00+07:00",
  "schedule_type": "daily",
  "takeoff_altitude": 30,
  "rtl_after_mission": true,
  "waypoints": [
    {
      "frame": 3,
      "command": 16,
      "x": -62612760, 
      "y": 1069605450,
      "z": 20
    }
  ]
}
```

> **Note:** `schedule_type` supports `once`, `daily`, `weekly`, and `monthly`. 
> Coordinates in `mission_raw` format (used for scheduling) must be multiplied by **10^7**.

</details>

### Mission Workflow

```
1. POST /api/mission/upload    ← upload waypoints
2. POST /api/mission/start     ← auto arms + takes off + starts mission
3. WS   /ws/mission/progress   ← monitor progress in real-time
4. POST /api/mission/pause     ← (optional) pause mid-flight
5. Drone auto-RTLs if rtl_after_mission was set
```

> **Note:** `POST /api/mission/start` handles the full sequence automatically:
> 1. Arms the drone (if not already armed)
> 2. Takes off and waits for safe altitude (if on ground)
> 3. Starts the mission
>
> This works reliably with both **ArduPilot** and **PX4**.

## Development

```bash
# Build
go build ./...

# Vet
go vet ./...

# Run with debug logging
LOG_LEVEL=debug go run main.go
```

## Graceful Shutdown

The server handles `SIGINT` (Ctrl+C) and `SIGTERM` gracefully:
1. Stops accepting new HTTP connections
2. Drains in-flight requests (5s timeout)
3. Cancels all telemetry streams
4. Closes the gRPC connection to mavsdk_server

## License

MIT
