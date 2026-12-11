const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

const STORAGE_KEYS = {
  ACCESS: 'bs_access_token',
  REFRESH: 'bs_refresh_token',
  KILN_ID: 'bs_active_kiln_id',
};

export function getStoredTokens() {
  return {
    accessToken: localStorage.getItem(STORAGE_KEYS.ACCESS),
    refreshToken: localStorage.getItem(STORAGE_KEYS.REFRESH),
    kilnId: localStorage.getItem(STORAGE_KEYS.KILN_ID),
  };
}

export function setStoredTokens({ accessToken, refreshToken, kilnId }) {
  if (accessToken) localStorage.setItem(STORAGE_KEYS.ACCESS, accessToken);
  if (refreshToken) localStorage.setItem(STORAGE_KEYS.REFRESH, refreshToken);
  if (kilnId) localStorage.setItem(STORAGE_KEYS.KILN_ID, kilnId);
}

export function clearStoredTokens() {
  localStorage.removeItem(STORAGE_KEYS.ACCESS);
  localStorage.removeItem(STORAGE_KEYS.REFRESH);
  localStorage.removeItem(STORAGE_KEYS.KILN_ID);
}

async function rawRequest(path, options = {}) {
  const { accessToken, kilnId } = getStoredTokens();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  if (kilnId) {
    headers['X-Kiln-Id'] = kilnId;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  return { res, data };
}

export async function apiRequest(path, options = {}) {
  let { res, data } = await rawRequest(path, options);

  if (res.status === 401 && !options._retried) {
    const { refreshToken, kilnId } = getStoredTokens();
    if (refreshToken) {
      const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken, kilnId }),
      });
      const refreshData = await refreshRes.json().catch(() => ({}));
      if (refreshRes.ok && refreshData.data?.accessToken) {
        setStoredTokens({
          accessToken: refreshData.data.accessToken,
          refreshToken: refreshData.data.refreshToken,
        });
        ({ res, data } = await rawRequest(path, { ...options, _retried: true }));
      } else {
        clearStoredTokens();
      }
    }
  }

  if (!res.ok) {
    if (data?.error?.code === 'MUST_CHANGE_PIN' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bs:must-change-pin'));
    }
    const message = data?.error?.message || 'Request failed';
    const err = new Error(message);
    err.status = res.status;
    err.code = data?.error?.code;
    err.details = data?.error?.details;
    throw err;
  }

  return data.data;
}

export async function apiDownload(path) {
  const fetchFile = async () => {
    const { accessToken, kilnId } = getStoredTokens();
    const headers = {};
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (kilnId) headers['X-Kiln-Id'] = kilnId;
    return fetch(`${API_BASE}${path}`, { headers });
  };

  let res = await fetchFile();
  if (res.status === 401) {
    const { refreshToken, kilnId } = getStoredTokens();
    if (refreshToken) {
      const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken, kilnId }),
      });
      const refreshData = await refreshRes.json().catch(() => ({}));
      if (refreshRes.ok && refreshData.data?.accessToken) {
        setStoredTokens({
          accessToken: refreshData.data.accessToken,
          refreshToken: refreshData.data.refreshToken,
        });
        res = await fetchFile();
      } else {
        clearStoredTokens();
      }
    }
  }

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (data?.error?.code === 'MUST_CHANGE_PIN' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bs:must-change-pin'));
    }
    const err = new Error(data?.error?.message || 'Download failed');
    err.status = res.status;
    err.code = data?.error?.code;
    throw err;
  }

  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const match = disp.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : 'download';
  return { blob, filename };
}
