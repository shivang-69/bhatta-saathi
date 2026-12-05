import { Delete } from 'lucide-react';
import BiText from './BiText';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'];

export default function NumericKeypad({ value, onChange }) {
  const handleKey = (key) => {
    const str = String(value || '');
    if (key === '.') {
      if (str.includes('.')) return;
      onChange(str ? `${str}.` : '0.');
      return;
    }
    if (str.includes('.')) {
      const [, dec] = str.split('.');
      if (dec.length >= 2) return;
    }
    if (str === '0' && key !== '.') {
      onChange(key);
      return;
    }
    if (str.length >= 9) return;
    onChange(`${str}${key}`);
  };

  const handleBackspace = () => {
    const str = String(value || '');
    onChange(str.slice(0, -1));
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => handleKey(key)}
            className="flex min-h-[54px] items-center justify-center rounded-xl border-2 border-slate-300 bg-white text-2xl font-extrabold text-slate-900 active:bg-slate-200"
          >
            {key}
          </button>
        ))}
        <button
          type="button"
          onClick={handleBackspace}
          aria-label="Backspace"
          className="flex min-h-[54px] items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-100 text-slate-800 active:bg-slate-200"
        >
          <Delete className="h-6 w-6" />
        </button>
      </div>
      <button
        type="button"
        onClick={() => onChange('')}
        className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-slate-300 bg-slate-100 text-slate-700"
      >
        <BiText k="common.clear" layout="inline" hiClassName="text-sm font-bold" />
      </button>
    </div>
  );
}
