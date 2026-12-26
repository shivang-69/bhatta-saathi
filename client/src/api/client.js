const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

const STORAGE_KEYS = {
  LEGACY_ACCESS: 'bs_access_token',
  LEGACY_REFRESH: 'bs_refresh_token',
  KILN_ID: 'bs_active_kiln_id',
};

let memoryAccessToken = null;
let memoryCsrfToken = null;
let inFlightRefresh = null;

function clearLegacyTokenStorage() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEYS.LEGACY_ACCESS);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_REFRESH);
    sessionStorage.removeItem(STORAGE_KEYS.LEGACY_ACCESS);
    sessionStorage.removeItem(STORAGE_KEYS.LEGACY_REFRESH);
  } catch {
    // Ignore storage access errors
  }
}

export function getCsrfToken() {
  return memoryCsrfToken;
}

export function getStoredTokens() {
  let kilnId = null;
  if (typeof window !== 'undefined') {
    try {
      kilnId = localStorage.getItem(STORAGE_KEYS.KILN_ID);
    } catch {
      kilnId = null;
    }
  }
  return {
    accessToken: memoryAccessToken,
    csrfToken: memoryCsrfToken,
    kilnId,
  };
}

export function setStoredTokens({ accessToken, csrfToken, kilnId }) {
  clearLegacyTokenStorage();
  if (accessToken !== undefined) {
    memoryAccessToken = accessToken || null;
  }
  if (csrfToken !== undefined) {
    memoryCsrfToken = csrfToken || null;
  }
  if (kilnId && typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEYS.KILN_ID, kilnId);
    } catch {
      // Ignore storage access errors
    }
  }
}

export function clearStoredTokens() {
  memoryAccessToken = null;
  memoryCsrfToken = null;
  clearLegacyTokenStorage();
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEYS.KILN_ID);
    } catch {
      // Ignore storage access errors
    }
  }
}

export async function silentRefresh() {
  clearLegacyTokenStorage();
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    const { kilnId } = getStoredTokens();

    try {
      if (!memoryCsrfToken) {
        const csrfRes = await fetch(`${API_BASE}/auth/csrf`, {
          method: 'GET',
          credentials: 'include',
        });
        if (csrfRes.status === 401 || csrfRes.status === 403) {
          memoryAccessToken = null;
          memoryCsrfToken = null;
          return { ok: false, reason: 'unauthorized' };
        }
        if (!csrfRes.ok) {
          return { ok: false, reason: 'network' };
        }
        const csrfData = await csrfRes.json().catch(() => ({}));
        if (csrfData.data?.csrfToken) {
          memoryCsrfToken = csrfData.data.csrfToken;
        }
      }

      const headers = { 'Content-Type': 'application/json' };
      if (memoryCsrfToken) {
        headers['X-CSRF-Token'] = memoryCsrfToken;
      }

      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(kilnId ? { kilnId } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.data?.accessToken) {
        setStoredTokens({
          accessToken: data.data.accessToken,
          csrfToken: data.data.csrfToken,
          kilnId: data.data.activeKiln?.id,
        });
        return { ok: true, data: data.data };
      }
      if (res.status === 401 || res.status === 403) {
        memoryAccessToken = null;
        memoryCsrfToken = null;
        return { ok: false, reason: 'unauthorized' };
      }
      return { ok: false, reason: 'network' };
    } catch {
      return { ok: false, reason: 'network' };
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

async function rawRequest(path, options = {}) {
  const { accessToken, csrfToken, kilnId } = getStoredTokens();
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
  if ((path === '/auth/refresh' || path === '/auth/logout') && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  const data = await res.json().catch(() => ({}));
  return { res, data };
}

export async function apiRequest(path, options = {}) {
  let { res, data } = await rawRequest(path, options);

  if (res.status === 401 && !options._retried && path !== '/auth/refresh' && path !== '/auth/login') {
    const refreshed = await silentRefresh();
    if (refreshed.ok) {
      ({ res, data } = await rawRequest(path, { ...options, _retried: true }));
    } else if (refreshed.reason === 'unauthorized') {
      clearStoredTokens();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bs:session-expired'));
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
    return fetch(`${API_BASE}${path}`, { credentials: 'include', headers });
  };

  let res = await fetchFile();
  if (res.status === 401) {
    const refreshed = await silentRefresh();
    if (refreshed.ok) {
      res = await fetchFile();
    } else if (refreshed.reason === 'unauthorized') {
      clearStoredTokens();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bs:session-expired'));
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
