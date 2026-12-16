import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import { clearStoredTokens } from '../api/client';

describe('App /register route guard', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearStoredTokens();
    window.history.pushState({}, '', '/register');
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('allows /register in open mode', async () => {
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

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Register New Kiln')).toBeInTheDocument();
    });
    expect(screen.queryByLabelText(/Invite Code|आमंत्रण कोड/)).not.toBeInTheDocument();
  });

  it('allows /register in invite mode and renders the invite-code field', async () => {
    global.fetch = vi.fn(async (url) => {
      if (String(url).endsWith('/config/public')) {
        return new Response(JSON.stringify({ success: true, data: { registrationMode: 'invite' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Register New Kiln')).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/Invite Code|आमंत्रण कोड/)).toBeInTheDocument();
  });

  it('blocks /register and redirects to /login in closed mode', async () => {
    global.fetch = vi.fn(async (url) => {
      if (String(url).endsWith('/config/public')) {
        return new Response(JSON.stringify({ success: true, data: { registrationMode: 'closed' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByText('Login').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('Register New Kiln')).not.toBeInTheDocument();
  });

  it('keeps /register blocked while /config/public is unresolved or fails', async () => {
    let resolveConfig;
    const pendingConfig = new Promise((r) => {
      resolveConfig = r;
    });

    global.fetch = vi.fn((url) => {
      if (String(url).endsWith('/config/public')) {
        return pendingConfig;
      }
      return Promise.resolve(
        new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    });

    const { unmount } = render(<App />);

    // Unresolved config keeps /register inaccessible (does not render RegisterKilnPage)
    expect(screen.queryByText('Register New Kiln')).not.toBeInTheDocument();
    resolveConfig(
      new Response(JSON.stringify({ success: true, data: { registrationMode: 'closed' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    await waitFor(() => {
      expect(screen.getAllByText('Login').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('Register New Kiln')).not.toBeInTheDocument();
    unmount();

    // Failed /config/public keeps /register blocked
    window.history.pushState({}, '', '/register');
    global.fetch = vi.fn(async (url) => {
      if (String(url).endsWith('/config/public')) {
        throw new TypeError('Network error');
      }
      return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByText('Login').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('Register New Kiln')).not.toBeInTheDocument();
  });
});
