import { createContext, useContext, useState, useCallback } from 'react';

const STORAGE_KEY = 'bs_display_mode';
const VALID_MODES = ['bilingual', 'hi', 'en'];

const DisplayModeContext = createContext({
  mode: 'bilingual',
  setMode: () => {},
});

export function DisplayModeProvider({ children, initialMode }) {
  const [mode, setModeState] = useState(() => {
    if (initialMode && VALID_MODES.includes(initialMode)) return initialMode;
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved && VALID_MODES.includes(saved) ? saved : 'bilingual';
  });

  const setMode = useCallback((nextMode) => {
    if (!VALID_MODES.includes(nextMode)) return;
    setModeState(nextMode);
    localStorage.setItem(STORAGE_KEY, nextMode);
  }, []);

  return (
    <DisplayModeContext.Provider value={{ mode, setMode }}>
      {children}
    </DisplayModeContext.Provider>
  );
}

export function useDisplayMode() {
  return useContext(DisplayModeContext);
}
