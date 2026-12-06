const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:4000' : '');
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status, code, details = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body = null, headers = {}, timeoutMs = null } = {}) {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const reqHeaders = { ...headers };

  let payload = body;
  if (body !== null && !isFormData && typeof body === 'object') {
    reqHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const controller = typeof AbortController !== 'undefined' && timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      credentials: 'include',
      headers: reqHeaders,
      body: payload,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new ApiError(
        'Request timed out — the AI service may be waking up. Please retry or enter details manually.',
        504,
        'REQUEST_TIMEOUT'
      );
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }

  const text = await response.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!response.ok) {
    const errObj = json && json.error ? json.error : {};
    throw new ApiError(
      errObj.message || `Request failed with status ${response.status}`,
      response.status,
      errObj.code || 'REQUEST_FAILED',
      errObj.details || []
    );
  }

  return json ? json.data : null;
}

export const authApi = {
  register: (data) => request('/api/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/api/auth/login', { method: 'POST', body: data }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  me: () => request('/api/auth/me'),
};

export const productsApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)
    ).toString();
    return request(`/api/products${qs ? `?${qs}` : ''}`);
  },
  get: (id) => request(`/api/products/${id}`),
  create: (data) => request('/api/products', { method: 'POST', body: data }),
  update: (id, data) => request(`/api/products/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/api/products/${id}`, { method: 'DELETE' }),
  warranty: (id) => request(`/api/products/${id}/warranty`),
  documents: (id) => request(`/api/products/${id}/documents`),
  repairs: (id) => request(`/api/products/${id}/repairs`),
};

export const documentsApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)
    ).toString();
    return request(`/api/documents${qs ? `?${qs}` : ''}`);
  },
  upload: (formData) => request('/api/documents', { method: 'POST', body: formData }),
  update: (id, data) => request(`/api/documents/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/api/documents/${id}`, { method: 'DELETE' }),
  downloadUrl: (id) => `${API_BASE_URL}/api/documents/${id}/download`,
};

export const repairsApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)
    ).toString();
    return request(`/api/repairs${qs ? `?${qs}` : ''}`);
  },
  create: (data) => request('/api/repairs', { method: 'POST', body: data }),
  update: (id, data) => request(`/api/repairs/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/api/repairs/${id}`, { method: 'DELETE' }),
};

export const notificationsApi = {
  list: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)
    ).toString();
    return request(`/api/notifications${qs ? `?${qs}` : ''}`);
  },
  unreadCount: () => request('/api/notifications/unread-count'),
  markRead: (id) => request(`/api/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => request('/api/notifications/read-all', { method: 'PATCH' }),
};

export const aiApi = {
  extract: (formData) => request('/api/ai/extract', { method: 'POST', body: formData, timeoutMs: 110000 }),
  extractByDocumentId: (documentId) =>
    request('/api/ai/extract', { method: 'POST', body: { documentId }, timeoutMs: 110000 }),
  chat: (data) => request('/api/ai/chat', { method: 'POST', body: data }),
  getOpenRouterStatus: () => request('/api/ai/credentials/openrouter'),
  saveOpenRouterKey: (apiKey) =>
    request('/api/ai/credentials/openrouter', { method: 'PUT', body: { apiKey } }),
  deleteOpenRouterKey: () =>
    request('/api/ai/credentials/openrouter', { method: 'DELETE' }),
  verifyOpenRouterKey: (apiKey) =>
    request('/api/ai/credentials/openrouter/verify', {
      method: 'POST',
      body: apiKey ? { apiKey } : {},
    }),
};
