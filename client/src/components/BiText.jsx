import { useTranslation } from 'react-i18next';
import { useDisplayMode } from '../context/DisplayModeContext';

/**
 * Renders Hindi as primary (>=16px) and English as secondary (>=13px, high contrast)
 * on the same screen, respecting the user's 3 display modes:
 * 'bilingual' | 'hi' | 'en'
 */
export default function BiText({
  k,
  values,
  layout = 'stack',
  className = '',
  hiClassName = 'text-base font-bold leading-tight',
  enClassName = 'text-[13px] font-semibold leading-tight opacity-90',
}) {
  const { t } = useTranslation();
  const { mode } = useDisplayMode();

  const hiText = t(k, { lng: 'hi', ...(values || {}) });
  const enText = t(k, { lng: 'en', ...(values || {}) });

  if (mode === 'hi') {
    return <span className={`${hiClassName} ${className}`}>{hiText}</span>;
  }

  if (mode === 'en') {
    return <span className={`${hiClassName} ${className}`}>{enText}</span>;
  }

  if (layout === 'inline') {
    return (
      <span className={`inline-flex flex-wrap items-baseline gap-1.5 ${className}`}>
        <span className={hiClassName}>{hiText}</span>
        <span className={enClassName}>{enText}</span>
      </span>
    );
  }

  return (
    <span className={`inline-flex flex-col ${className}`}>
      <span className={hiClassName}>{hiText}</span>
      <span className={enClassName}>{enText}</span>
    </span>
  );
}
