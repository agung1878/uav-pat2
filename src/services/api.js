const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080';
export const WS_BASE_URL = import.meta.env.VITE_WS_BASE_URL || 'ws://localhost:8080';

async function parseJsonSafe(response) {
    return response.json().catch(() => ({}));
}

async function apiFetch(path, options = {}, requiresAuth = true) {
    const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {})
    };

    if (requiresAuth) {
        const token = localStorage.getItem('authToken');
        if (!token) throw new Error('No authentication token found');
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers
    });

    const data = await parseJsonSafe(response);
    if (!response.ok) {
        throw new Error(data.error || data.message || 'Request failed');
    }

    return data;
}

export const authService = {
    login: async (email, password) =>
        apiFetch(
            '/api/auth/login',
            {
                method: 'POST',
                body: JSON.stringify({ email, password })
            },
            false
        ),
    getCurrentUser: async () => apiFetch('/api/user')
};

export const uavService = {
    // New BE exposes a single drone stack. Keep shape expected by UI.
    getMyUavsDropdown: async () => [{ id: 1, name: 'Drone 1' }]
};

export const userService = {
    // This endpoint is not part of new BE contract.
    getUsers: async () => ({ items: [] })
};

export const telemetryService = {
    getSnapshot: async () => apiFetch('/api/telemetry')
};

export const missionService = {
    getMissions: async () => {
        const response = await apiFetch('/api/mission/schedule');
        const items = Array.isArray(response?.data)
            ? response.data
            : Array.isArray(response)
                ? response
                : [];
        return { items, total: items.length };
    },
    registerMission: async (missionData) => apiFetch('/api/mission/schedule', {
        method: 'POST',
        body: JSON.stringify(missionData)
    }),
    uploadMission: async (missionData) => apiFetch('/api/mission/upload', {
        method: 'POST',
        body: JSON.stringify(missionData)
    }),
    startMission: async () => apiFetch('/api/mission/start', { method: 'POST' }),
    getMissionProgress: async () => apiFetch('/api/mission/progress')
};
