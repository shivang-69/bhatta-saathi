import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import ProtectedRoute from '../components/ProtectedRoute';
import { apiRequest, setStoredTokens, clearStoredTokens } from '../api/client';

function SessionProbe() {
  const { user, loading, connectionError, registrationMode } = useAuth();
  if (loading) return <div>loading</div>;
  return (
    <div>
      <span data-testid="user">{user ? user.name : 'none'}</span>
      <span data-testid="conn-err">{String(connectionError)}</span>
      <span data-testid="reg-mode">{String(registrationMode)}</span>
    </div>
  );
}

describe('AuthSession, in-memory tokens & service worker safety', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearStoredTokens();
    document.cookie = 'bs_csrf_token=test-csrf-123; path=/';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('never stores access or refresh tokens in localStorage or sessionStorage and clears legacy keys', () => {
    localStorage.setItem('bs_access_token', 'old-access');
    localStorage.setItem('bs_refresh_token', 'old-refresh');
    sessionStorage.setItem('bs_access_token', 'old-session-access');

    setStoredTokens({ accessToken: 'mem-access-jwt', csrfToken: 'mem-csrf-token', kilnId: 'kiln-1' });

    expect(localStorage.getItem('bs_access_token')).toBeNull();
    expect(localStorage.getItem('bs_refresh_token')).toBeNull();
    expect(localStorage.getItem('bs_csrf_token')).toBeNull();
    expect(sessionStorage.getItem('bs_access_token')).toBeNull();
    expect(sessionStorage.getItem('bs_csrf_token')).toBeNull();
    expect(localStorage.getItem('bs_active_kiln_id')).toBe('kiln-1');
  });

  it('deduplicates concurrent 401 refreshes into a single /auth/refresh call with credentials and in-memory X-CSRF-Token (ignoring legacy cookie)', async () => {
    // Plant a stale legacy JS-readable cookie from an earlier build; client must ignore it
    document.cookie = 'bs_csrf_token=stale-legacy-cookie; path=/';
    setStoredTokens({ accessToken: 'expired-jwt', csrfToken: 'in-mem-csrf-123', kilnId: 'kiln-1' });
    let refreshCalls = 0;
    let currentJwt = 'expired-jwt';

    global.fetch = vi.fn(async (url, opts = {}) => {
      if (String(url).endsWith('/auth/refresh')) {
        refreshCalls += 1;
        expect(opts.credentials).toBe('include');
        expect(opts.headers['X-CSRF-Token']).toBe('in-mem-csrf-123');
        currentJwt = 'fresh-jwt';
        return new Response(
          JSON.stringify({ success: true, data: { accessToken: 'fresh-jwt', csrfToken: 'rotated-csrf-456' } }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }
      if (opts.headers?.Authorization === 'Bearer fresh-jwt' && currentJwt === 'fresh-jwt') {
        return new Response(JSON.stringify({ success: true, data: { ok: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const [r1, r2] = await Promise.all([apiRequest('/labour'), apiRequest('/stock/summary')]);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(refreshCalls).toBe(1);
  });

  it('silent refresh at startup: 401 sends user to unauthenticated state; network error shows bilingual retry banner', async () => {
    // 1. 401 -> no user, no connection error banner
    global.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ success: false, error: { code: 'INVALID_REFRESH_TOKEN' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const { unmount } = render(
      <DisplayModeProvider>
        <AuthProvider>
          <SessionProbe />
        </AuthProvider>
      </DisplayModeProvider>
    );

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
    expect(screen.getByTestId('conn-err')).toHaveTextContent('false');
    unmount();

    // 2. Network error -> bilingual connection alert + Retry button
    global.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });

    render(
      <DisplayModeProvider>
        <AuthProvider>
          <SessionProbe />
        </AuthProvider>
      </DisplayModeProvider>
    );

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent('No connection, try again');
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
  });

  it('ProtectedRoute redirects to /login only on 401 and shows network-error state when server is down at app start', async () => {
    // 1. Server returns 401 -> redirects to /login
    global.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ success: false, error: { code: 'INVALID_REFRESH_TOKEN' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const { unmount } = render(
      <DisplayModeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route path="/login" element={<div>Login Screen</div>} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <div>Protected Home</div>
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </DisplayModeProvider>
    );

    await waitFor(() => expect(screen.getByText('Login Screen')).toBeInTheDocument());
    unmount();

    // 2. Server down (network error) -> stays off /login and shows bilingual retry state
    global.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });

    render(
      <DisplayModeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route path="/login" element={<div>Login Screen</div>} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <div>Protected Home</div>
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </DisplayModeProvider>
    );

    await waitFor(() => expect(screen.getAllByText(/No connection, try again/i).length).toBeGreaterThan(0));
    expect(screen.queryByText('Login Screen')).not.toBeInTheDocument();
  });

  it('vite.config.js service worker config never caches /api or /auth routes', () => {
    const configSrc = fs.readFileSync(path.resolve(__dirname, '../../vite.config.js'), 'utf-8');
    expect(configSrc).toContain("handler: 'NetworkOnly'");
    expect(configSrc).toContain("url.pathname.startsWith('/api/')");
    expect(configSrc).toContain('navigateFallbackDenylist');
    expect(configSrc).toContain('/^\\/api/');
  });

  it('generate-vercel-config.mjs fails in production for non-https API URL and writes valid vercel.json for https origin', () => {
    const scriptPath = path.resolve(__dirname, '../../scripts/generate-vercel-config.mjs');
    const outPath = path.resolve(__dirname, '../../vercel.json');
    const hadOriginal = fs.existsSync(outPath);
    const originalContent = hadOriginal ? fs.readFileSync(outPath, 'utf-8') : null;

    try {
      expect(() =>
        execFileSync(process.execPath, [scriptPath], {
          env: { ...process.env, NODE_ENV: 'production', VITE_API_URL: 'http://api.example.com/api/v1' },
          stdio: 'pipe',
        })
      ).toThrow();

      execFileSync(process.execPath, [scriptPath], {
        env: { ...process.env, NODE_ENV: 'production', VITE_API_URL: 'https://api.example.com/api/v1' },
        stdio: 'pipe',
      });

      const parsed = JSON.parse(fs.readFileSync(outPath, 'utf-8'));
      const catchAll = parsed.headers.find((h) => h.source === '/(.*)').headers;
      const csp = catchAll.find((h) => h.key === 'Content-Security-Policy').value;
      const hsts = catchAll.find((h) => h.key === 'Strict-Transport-Security').value;
      expect(csp).toContain("connect-src 'self' https://api.example.com");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(hsts).toBe('max-age=300');
      expect(parsed.rewrites[0].source).toContain('assets/');
      expect(parsed.rewrites[0].source).toContain('sw');
    } finally {
      if (hadOriginal) {
        fs.writeFileSync(outPath, originalContent, 'utf-8');
      }
    }
  });

  it('treats registrationMode as closed before /config/public answers, updates on open/invite, and stays closed on failure or malformed response', async () => {
    let resolveConfig;
    const configPromise = new Promise((r) => {
      resolveConfig = r;
    });

    global.fetch = vi.fn((url) => {
      if (String(url).endsWith('/config/public')) {
        return configPromise;
      }
      return Promise.resolve(
        new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    });

    const { unmount } = render(
      <DisplayModeProvider>
        <AuthProvider>
          <SessionProbe />
        </AuthProvider>
      </DisplayModeProvider>
    );

    // Before /config/public resolves, registrationMode is already closed (no flicker)
    await waitFor(() => expect(screen.getByTestId('reg-mode')).toHaveTextContent('closed'));

    resolveConfig(
      new Response(JSON.stringify({ success: true, data: { registrationMode: 'invite' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    await waitFor(() => expect(screen.getByTestId('reg-mode')).toHaveTextContent('invite'));
    unmount();

    // When /config/public returns 'open', registrationMode updates to 'open'
    global.fetch = vi.fn(async (url) => {
      if (String(url).endsWith('/config/public')) {
        return new Response(JSON.stringify({ success: true, data: { registrationMode: 'open' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const openView = render(
      <DisplayModeProvider>
        <AuthProvider>
          <SessionProbe />
        </AuthProvider>
      </DisplayModeProvider>
    );
    await waitFor(() => expect(screen.getByTestId('reg-mode')).toHaveTextContent('open'));
    openView.unmount();

    // When /config/public returns an unknown/malformed mode, registrationMode stays closed
    global.fetch = vi.fn(async (url) => {
      if (String(url).endsWith('/config/public')) {
        return new Response(JSON.stringify({ success: true, data: { registrationMode: 'unexpected' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const malformedView = render(
      <DisplayModeProvider>
        <AuthProvider>
          <SessionProbe />
        </AuthProvider>
      </DisplayModeProvider>
    );
    await waitFor(() => expect(screen.getByTestId('reg-mode')).toHaveTextContent('closed'));
    malformedView.unmount();

    // When /config/public fails, registrationMode stays closed
    global.fetch = vi.fn(async (url) => {
      if (String(url).endsWith('/config/public')) {
        throw new TypeError('Network error');
      }
      return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <DisplayModeProvider>
        <AuthProvider>
          <SessionProbe />
        </AuthProvider>
      </DisplayModeProvider>
    );

    await waitFor(() => expect(screen.getByTestId('reg-mode')).toHaveTextContent('closed'));
  });

  it('redirects to /login when an authenticated apiRequest gets 401 and silentRefresh is unauthorized, and retries cleanly when silentRefresh succeeds', async () => {
    // Part 1: silentRefresh succeeds after 401 -> retries with new token and succeeds
    setStoredTokens({ accessToken: 'expired-tok', csrfToken: 'csrf-1', kilnId: 'k1' });
    let reportCalls = 0;
    global.fetch = vi.fn(async (url, opts) => {
      const u = String(url);
      if (u.endsWith('/auth/refresh')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              accessToken: 'fresh-tok',
              csrfToken: 'csrf-2',
              user: { id: 'u1', name: 'Owner', displayMode: 'bilingual' },
              activeKiln: { id: 'k1', name: 'Kiln' },
              activeRole: 'owner',
              memberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/reports/mitti/summary')) {
        reportCalls += 1;
        if (opts?.headers?.Authorization === 'Bearer fresh-tok') {
          return new Response(JSON.stringify({ success: true, data: { rows: [] } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ success: false, error: { code: 'INVALID_TOKEN', message: 'Invalid or expired access token' } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const refreshedData = await apiRequest('/reports/mitti/summary?from=2026-12-27&to=2026-12-27');
    expect(refreshedData).toEqual({ rows: [] });
    expect(reportCalls).toBe(2);

    // Part 2: authenticated user in AuthContext hits 401 and silentRefresh returns 401 -> redirects to /login
    global.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.endsWith('/config/public')) {
        return new Response(JSON.stringify({ success: true, data: { registrationMode: 'closed' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.endsWith('/auth/refresh')) {
        // Initial restoreSession succeeds
        if (global.fetch.mock.calls.filter((c) => String(c[0]).endsWith('/auth/refresh')).length === 1) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                accessToken: 'tok-init',
                csrfToken: 'csrf-init',
                user: { id: 'u1', name: 'Owner', displayMode: 'bilingual' },
                activeKiln: { id: 'k1', name: 'Kiln' },
                activeRole: 'owner',
                memberships: [],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        // Subsequent refresh fails with 401
        return new Response(
          JSON.stringify({ success: false, error: { code: 'INVALID_REFRESH_TOKEN', message: 'Invalid refresh token' } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    });

    function TriggerReportCall() {
      return (
        <button
          type="button"
          onClick={() => apiRequest('/reports/kachi-bharayee/daily?date=2026-12-27').catch(() => {})}
        >
          Load Report
        </button>
      );
    }

    render(
      <DisplayModeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/reports']}>
            <Routes>
              <Route path="/login" element={<div>Login Screen</div>} />
              <Route
                path="/reports"
                element={
                  <ProtectedRoute>
                    <TriggerReportCall />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </DisplayModeProvider>
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'Load Report' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Load Report' }));
    await waitFor(() => expect(screen.getByText('Login Screen')).toBeInTheDocument());
  });

  it('restores Owner and Munshi sessions across browser reload on /reports and /work, and blocks restoration after logout', async () => {
    function RoleRouteProbe({ label }) {
      const { user, activeRole, activeKiln, logout } = useAuth();
      return (
        <div>
          <span data-testid="probe-label">{label}</span>
          <span data-testid="probe-user">{user?.name}</span>
          <span data-testid="probe-role">{activeRole}</span>
          <span data-testid="probe-kiln">{activeKiln?.id}</span>
          <button type="button" onClick={logout}>
            Logout
          </button>
        </div>
      );
    }

    // Simulate persistent HttpOnly cookies in the browser across reloads
    let hasSessionCookies = true;
    let currentRole = 'owner';
    let currentUserName = 'Owner User';

    global.fetch = vi.fn(async (url, opts = {}) => {
      const u = String(url);
      if (u.endsWith('/config/public')) {
        return new Response(JSON.stringify({ success: true, data: { registrationMode: 'closed' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.endsWith('/auth/csrf')) {
        expect(opts.credentials).toBe('include');
        if (!hasSessionCookies) {
          return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ success: true, data: { csrfToken: 'cookie-csrf-1' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.endsWith('/auth/refresh')) {
        expect(opts.credentials).toBe('include');
        expect(opts.headers['X-CSRF-Token']).toBe('cookie-csrf-1');
        if (!hasSessionCookies) {
          return new Response(JSON.stringify({ success: false, error: { code: 'INVALID_REFRESH_TOKEN' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              accessToken: `access-${currentRole}`,
              csrfToken: 'cookie-csrf-2',
              user: { id: 'u1', name: currentUserName, displayMode: 'bilingual' },
              activeKiln: { id: 'kiln-99', name: 'Bharat Kiln' },
              activeRole: currentRole,
              memberships: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.endsWith('/auth/logout')) {
        hasSessionCookies = false;
        return new Response(JSON.stringify({ success: true, data: { loggedOut: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    // 1. Owner reloads on /reports -> memory cleared, restored via /auth/csrf + /auth/refresh
    clearStoredTokens();
    const ownerView = render(
      <DisplayModeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/reports/kachi-mitti']}>
            <Routes>
              <Route path="/login" element={<div>Login Screen</div>} />
              <Route
                path="/reports/kachi-mitti"
                element={
                  <ProtectedRoute allowedRoles={['owner', 'accountant']}>
                    <RoleRouteProbe label="Reports Page" />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </DisplayModeProvider>
    );

    await waitFor(() => expect(screen.getByTestId('probe-label')).toHaveTextContent('Reports Page'));
    expect(screen.getByTestId('probe-role')).toHaveTextContent('owner');
    expect(screen.getByTestId('probe-kiln')).toHaveTextContent('kiln-99');
    expect(screen.queryByText('Login Screen')).not.toBeInTheDocument();
    ownerView.unmount();

    // 2. Munshi reloads on /work -> memory cleared, restored with munshi role
    clearStoredTokens();
    currentRole = 'munshi';
    currentUserName = 'Munshi User';
    const munshiView = render(
      <DisplayModeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/work']}>
            <Routes>
              <Route path="/login" element={<div>Login Screen</div>} />
              <Route
                path="/work"
                element={
                  <ProtectedRoute>
                    <RoleRouteProbe label="Work Page" />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </DisplayModeProvider>
    );

    await waitFor(() => expect(screen.getByTestId('probe-label')).toHaveTextContent('Work Page'));
    expect(screen.getByTestId('probe-role')).toHaveTextContent('munshi');
    expect(screen.getByTestId('probe-user')).toHaveTextContent('Munshi User');

    // 3. Logout clears session cookies -> subsequent reload redirects to /login
    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
    await waitFor(() => expect(screen.getByText('Login Screen')).toBeInTheDocument());
    munshiView.unmount();

    clearStoredTokens();
    render(
      <DisplayModeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/work']}>
            <Routes>
              <Route path="/login" element={<div>Login Screen</div>} />
              <Route
                path="/work"
                element={
                  <ProtectedRoute>
                    <RoleRouteProbe label="Work Page" />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </DisplayModeProvider>
    );

    await waitFor(() => expect(screen.getByText('Login Screen')).toBeInTheDocument());
  });
});
