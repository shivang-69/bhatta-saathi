import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  apiRequest,
  silentRefresh,
  setStoredTokens,
  clearStoredTokens,
} from '../api/client';
import { useDisplayMode } from './DisplayModeContext';

const VALID_REGISTRATION_MODES = new Set(['open', 'invite', 'closed']);

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { setMode, resetMode } = useDisplayMode();
  const [user, setUser] = useState(null);
  const [activeKiln, setActiveKiln] = useState(null);
  const [activeRole, setActiveRole] = useState(null);
  const [memberships, setMemberships] = useState([]);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [registrationMode, setRegistrationMode] = useState('closed');
  const [configLoading, setConfigLoading] = useState(true);

  const applySession = useCallback(
    (data) => {
      setConnectionError(false);
      setUser(data.user);
      setActiveKiln(data.activeKiln);
      setActiveRole(data.activeRole);
      setMemberships(data.memberships || []);
      setMode(data.user?.displayMode || 'bilingual');
      if (data.accessToken || data.csrfToken || data.activeKiln?.id) {
        setStoredTokens({
          accessToken: data.accessToken,
          csrfToken: data.csrfToken,
          kilnId: data.activeKiln?.id,
        });
      }
    },
    [setMode]
  );

  const restoreSession = useCallback(async () => {
    setLoading(true);
    setConnectionError(false);
    const result = await silentRefresh();
    if (result.ok) {
      applySession(result.data);
    } else if (result.reason === 'network') {
      setConnectionError(true);
    } else {
      clearStoredTokens();
      resetMode();
    }
    setLoading(false);
  }, [applySession, resetMode]);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    let cancelled = false;
    apiRequest('/config/public')
      .then((d) => {
        if (!cancelled) {
          const modeValue = d?.registrationMode;
          setRegistrationMode(
            VALID_REGISTRATION_MODES.has(modeValue) ? modeValue : 'closed'
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRegistrationMode('closed');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setConfigLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onMustChangePin = () => {
      setUser((prev) => (prev ? { ...prev, mustChangePin: true } : prev));
    };
    const onSessionExpired = () => {
      clearStoredTokens();
      resetMode();
      setConnectionError(false);
      setUser(null);
      setActiveKiln(null);
      setActiveRole(null);
      setMemberships([]);
    };
    window.addEventListener('bs:must-change-pin', onMustChangePin);
    window.addEventListener('bs:session-expired', onSessionExpired);
    return () => {
      window.removeEventListener('bs:must-change-pin', onMustChangePin);
      window.removeEventListener('bs:session-expired', onSessionExpired);
    };
  }, [resetMode]);

  const login = async (payload) => {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    applySession(data);
    return data;
  };

  const registerKiln = async (payload) => {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    applySession(data);
    return data;
  };

  const updateDisplayMode = async (displayMode) => {
    setMode(displayMode);
    if (user) {
      const data = await apiRequest('/auth/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ displayMode }),
      });
      setUser(data.user);
    }
  };

  const changePin = async (currentPin, newPin) => {
    const data = await apiRequest('/auth/change-pin', {
      method: 'POST',
      body: JSON.stringify({ currentPin, newPin }),
    });
    setUser((prev) => (prev ? { ...prev, mustChangePin: false } : prev));
    return data;
  };

  const logout = async () => {
    await apiRequest('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    }).catch(() => {});
    clearStoredTokens();
    resetMode();
    setConnectionError(false);
    setUser(null);
    setActiveKiln(null);
    setActiveRole(null);
    setMemberships([]);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        activeKiln,
        activeRole,
        memberships,
        loading,
        connectionError,
        registrationMode,
        configLoading,
        retrySession: restoreSession,
        login,
        registerKiln,
        changePin,
        logout,
        updateDisplayMode,
      }}
    >
      {connectionError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-xs font-bold text-ink border-b border-amber"
        >
          <span>कोई इंटरनेट कनेक्शन नहीं, कृपया पुनः प्रयास करें / No connection, try again</span>
          <button
            type="button"
            onClick={restoreSession}
            className="rounded-lg bg-forest px-3 py-1 text-white hover:opacity-90"
          >
            पुनः प्रयास करें / Retry
          </button>
        </div>
      )}
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
