import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import i18n from '../i18n';

const STORAGE_KEY = 'bs_display_mode';
const VALID_MODES = ['bilingual', 'hi', 'en'];

function syncI18nLanguage(mode) {
  const targetLng = mode === 'en' ? 'en' : 'hi';
  if (i18n.language !== targetLng) {
    i18n.changeLanguage(targetLng);
  }
}

const DisplayModeContext = createContext({
  mode: 'bilingual',
  setMode: () => {},
  resetMode: () => {},
});

export function DisplayModeProvider({ children, initialMode }) {
  const [mode, setModeState] = useState(() => {
    const resolved =
      initialMode && VALID_MODES.includes(initialMode)
        ? initialMode
        : (() => {
            const saved = localStorage.getItem(STORAGE_KEY);
            return saved && VALID_MODES.includes(saved) ? saved : 'bilingual';
          })();
    syncI18nLanguage(resolved);
    return resolved;
  });

  useEffect(() => {
    syncI18nLanguage(mode);
  }, [mode]);

  const setMode = useCallback((nextMode) => {
    if (!VALID_MODES.includes(nextMode)) return;
    setModeState(nextMode);
    syncI18nLanguage(nextMode);
    localStorage.setItem(STORAGE_KEY, nextMode);
  }, []);

  const resetMode = useCallback(() => {
    setModeState('bilingual');
    syncI18nLanguage('bilingual');
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  return (
    <DisplayModeContext.Provider value={{ mode, setMode, resetMode }}>
      {children}
    </DisplayModeContext.Provider>
  );
}

export function useDisplayMode() {
  return useContext(DisplayModeContext);
}
