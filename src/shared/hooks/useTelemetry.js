import { useState, useEffect, useRef, useCallback } from 'react';
import { WS_BASE_URL } from '../../services/api';

const RECONNECT_DELAY_MS = 3000;
const MAX_RECONNECT_ATTEMPTS = 10;
const normalizeBatteryPercent = (rawPercent) => {
    if (rawPercent == null || Number.isNaN(Number(rawPercent))) return null;
    const value = Number(rawPercent);
    // Accept both 0-1 and 0-100 backend formats.
    const scaled = value <= 1 ? value * 100 : value;
    return Math.max(0, Math.min(100, Math.round(scaled)));
};

/**
 * Custom hook to manage a telemetry WebSocket connection.
 *
 * Message format from server:
 * {
 *   "type": "publish",
 *   "uav_id": 2,
 *   "kind": "telemetry",
 *   "metric": "location" | "battery" | "vehicle_state" | "gps" | "attitude" | "link" | "mission_progress" | "mission_event",
 *   "payload": { ... }
 * }
 *
 * Telemetry state shape per UAV:
 * {
 *   [uav_id]: {
 *     vehicle_state: { armed, mode, landed_state },
 *     location: { latitude, longitude, altitude, ground_speed, heading, climb_rate },
 *     gps: { fix_type, fix_type_label, satellites, hdop, eph },
 *     attitude: { roll_deg, pitch_deg, yaw_deg, ... },
 *     battery: { percent, voltage, current, power },
 *     mission_progress: { current_waypoint },
 *     link: { rssi, source },
 *     mission_event: { history_id, event, message }
 *   }
 * }
 *
 * @param {number[]} uavIds - Array of UAV IDs to subscribe to.
 * @returns {{ telemetry: object, isConnected: boolean, error: string|null }}
 */
const MAX_TRAJECTORY_POINTS = 500;

export default function useTelemetry(uavIds = []) {
    const [telemetry, setTelemetry] = useState({});
    const [isConnected, setIsConnected] = useState(false);
    const [error, setError] = useState(null);

    // Track position history (trajectory) and home position per UAV
    const positionHistoryRef = useRef({}); // { [uav_id]: [[lat, lng], ...] }
    const homePositionRef = useRef({});    // { [uav_id]: [lat, lng] }
    const [positionHistory, setPositionHistory] = useState({});
    const [homePositions, setHomePositions] = useState({});

    const wsRef = useRef(null);
    const reconnectAttempts = useRef(0);
    const reconnectTimeout = useRef(null);
    const uavIdsRef = useRef(uavIds);
    const isMounted = useRef(true);

    // Keep uavIdsRef in sync
    useEffect(() => {
        uavIdsRef.current = uavIds;
    }, [JSON.stringify(uavIds)]);

    const connect = useCallback(async () => {
        // Don't connect if no UAV IDs
        if (!uavIdsRef.current || uavIdsRef.current.length === 0) {
            console.log('[Telemetry] Skipping connect — no UAV IDs yet');
            return;
        }
        console.log('[Telemetry] Starting connect flow with UAV IDs:', uavIdsRef.current);

        // Close existing connection
        if (wsRef.current) {
            wsRef.current.onclose = null;
            wsRef.current.close();
            wsRef.current = null;
        }

        try {
            setError(null);

            // Connect directly to telemetry stream in new backend structure
            const wsUrl = `${WS_BASE_URL}/ws/telemetry`;
            console.log('[Telemetry] Connecting to:', wsUrl);

            const ws = new WebSocket(wsUrl);
            wsRef.current = ws;

            ws.onopen = () => {
                if (!isMounted.current) return;
                console.log('[Telemetry] Connected');
                setIsConnected(true);
                setError(null);
                reconnectAttempts.current = 0;

                console.log('[Telemetry] Connected to telemetry stream');
            };

            ws.onmessage = (event) => {
                if (!isMounted.current) return;
                try {
                    const msg = JSON.parse(event.data);
                    console.log('[Telemetry] Raw message:', msg);

                    // New backend sends a flat telemetry payload.
                    if (!msg || typeof msg !== 'object') return;

                    const uav_id = 1;

                    // Backward compatibility for old ws format.
                    if (msg.uav_id && msg.metric) {
                        const { metric, payload } = msg;
                        setTelemetry(prev => ({
                            ...prev,
                            [msg.uav_id]: {
                                ...(prev[msg.uav_id] || {}),
                                [metric]: payload
                            }
                        }));
                        return;
                    }

                    const mappedTelemetry = {
                        location: {
                            latitude: msg.lat,
                            longitude: msg.lon,
                            altitude: msg.rel_alt,
                            heading: msg.heading_deg,
                            ground_speed: Math.hypot(msg.vel_north || 0, msg.vel_east || 0),
                            climb_rate: -(msg.vel_down || 0)
                        },
                        battery: {
                            percent: normalizeBatteryPercent(msg.battery_pct),
                            voltage: msg.battery_v
                        },
                        gps: {
                            fix_type_label: msg.gps_fix_type,
                            satellites: msg.gps_num_satellites
                        },
                        vehicle_state: {
                            armed: msg.armed,
                            mode: msg.flight_mode,
                            landed_state: msg.in_air ? 'IN_AIR' : 'ON_GROUND'
                        },
                        mission_progress: {
                            current_waypoint: msg.mission_current,
                            total_waypoints: msg.mission_total
                        }
                    };

                    // Track trajectory and home position from location updates
                    if (mappedTelemetry.location.latitude != null && mappedTelemetry.location.longitude != null) {
                        const pos = [mappedTelemetry.location.latitude, mappedTelemetry.location.longitude];

                        // Set home position (first known location)
                        if (!homePositionRef.current[uav_id]) {
                            homePositionRef.current[uav_id] = pos;
                            setHomePositions(prev => ({ ...prev, [uav_id]: pos }));
                        }

                        // Append to trajectory history
                        if (!positionHistoryRef.current[uav_id]) {
                            positionHistoryRef.current[uav_id] = [];
                        }
                        const history = positionHistoryRef.current[uav_id];
                        // Only add if moved (avoid duplicate points)
                        const last = history[history.length - 1];
                        if (!last || last[0] !== pos[0] || last[1] !== pos[1]) {
                            history.push(pos);
                            // Cap the history size
                            if (history.length > MAX_TRAJECTORY_POINTS) {
                                history.shift();
                            }
                            setPositionHistory(prev => ({ ...prev, [uav_id]: [...history] }));
                        }
                    }

                    setTelemetry(prev => ({
                        ...prev,
                        [uav_id]: {
                            ...(prev[uav_id] || {}),
                            ...mappedTelemetry
                        }
                    }));
                } catch (parseErr) {
                    console.warn('[Telemetry] Failed to parse message:', event.data, parseErr);
                }
            };

            ws.onerror = (event) => {
                console.error('[Telemetry] WebSocket error:', event);
                if (!isMounted.current) return;
                setError('WebSocket connection error');
            };

            ws.onclose = (event) => {
                if (!isMounted.current) return;
                console.log('[Telemetry] Disconnected. Code:', event.code, 'Reason:', event.reason);
                setIsConnected(false);
                wsRef.current = null;

                // Auto-reconnect
                if (reconnectAttempts.current < MAX_RECONNECT_ATTEMPTS) {
                    reconnectAttempts.current += 1;
                    const delay = RECONNECT_DELAY_MS * Math.min(reconnectAttempts.current, 5);
                    console.log(`[Telemetry] Reconnecting in ${delay}ms (attempt ${reconnectAttempts.current}/${MAX_RECONNECT_ATTEMPTS})`);
                    reconnectTimeout.current = setTimeout(connect, delay);
                } else {
                    setError('Max reconnection attempts reached');
                }
            };

        } catch (err) {
            console.error('[Telemetry] Connection setup failed:', err);
            if (!isMounted.current) return;
            setError(err.message);
            setIsConnected(false);

            if (reconnectAttempts.current < MAX_RECONNECT_ATTEMPTS) {
                reconnectAttempts.current += 1;
                const delay = RECONNECT_DELAY_MS * Math.min(reconnectAttempts.current, 5);
                reconnectTimeout.current = setTimeout(connect, delay);
            }
        }
    }, []);

    // Connect/disconnect lifecycle
    useEffect(() => {
        isMounted.current = true;
        console.log('[Telemetry] useEffect triggered — uavIds:', uavIds);

        if (uavIds && uavIds.length > 0) {
            connect();
        } else {
            console.log('[Telemetry] useEffect — uavIds empty, not connecting');
        }

        return () => {
            isMounted.current = false;
            clearTimeout(reconnectTimeout.current);
            if (wsRef.current) {
                wsRef.current.onclose = null;
                wsRef.current.close();
                wsRef.current = null;
            }
        };
    }, [connect, JSON.stringify(uavIds)]);

    return { telemetry, isConnected, error, positionHistory, homePositions };
}
