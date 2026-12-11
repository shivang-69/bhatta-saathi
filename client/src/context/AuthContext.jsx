import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  apiRequest,
  getStoredTokens,
  setStoredTokens,
  clearStoredTokens,
} from '../api/client';
import { useDisplayMode } from './DisplayModeContext';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { setMode, resetMode } = useDisplayMode();
  const [user, setUser] = useState(null);
  const [activeKiln, setActiveKiln] = useState(null);
  const [activeRole, setActiveRole] = useState(null);
  const [memberships, setMemberships] = useState([]);
  const [loading, setLoading] = useState(true);

  const applySession = useCallback(
    (data) => {
      setUser(data.user);
      setActiveKiln(data.activeKiln);
      setActiveRole(data.activeRole);
      setMemberships(data.memberships || []);
      setMode(data.user?.displayMode || 'bilingual');
      if (data.accessToken || data.refreshToken || data.activeKiln?.id) {
        setStoredTokens({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          kilnId: data.activeKiln?.id,
        });
      }
    },
    [setMode]
  );

  useEffect(() => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setLoading(false);
      return;
    }
    apiRequest('/auth/me')
      .then(applySession)
      .catch(() => {
        clearStoredTokens();
        resetMode();
      })
      .finally(() => setLoading(false));
  }, [applySession, resetMode]);

  useEffect(() => {
    const onMustChangePin = () => {
      setUser((prev) => (prev ? { ...prev, mustChangePin: true } : prev));
    };
    window.addEventListener('bs:must-change-pin', onMustChangePin);
    return () => window.removeEventListener('bs:must-change-pin', onMustChangePin);
  }, []);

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
    const { refreshToken } = getStoredTokens();
    const data = await apiRequest('/auth/change-pin', {
      method: 'POST',
      body: JSON.stringify({ currentPin, newPin, refreshToken: refreshToken || undefined }),
    });
    setUser((prev) => (prev ? { ...prev, mustChangePin: false } : prev));
    return data;
  };

  const logout = async () => {
    const { refreshToken } = getStoredTokens();
    await apiRequest('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }).catch(() => {});
    clearStoredTokens();
    resetMode();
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
        login,
        registerKiln,
        changePin,
        logout,
        updateDisplayMode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
