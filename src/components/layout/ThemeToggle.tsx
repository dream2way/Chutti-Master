'use client';

import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ColorSchemeSetting = 'system' | 'light' | 'dark';

function readStoredScheme(): ColorSchemeSetting {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = localStorage.getItem('color-scheme');
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

export function applyColorScheme(setting: ColorSchemeSetting) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const content = setting === 'system' ? 'light dark' : setting;
  if (meta) {
    meta.setAttribute('content', content);
  }
  try {
    if (setting === 'system') {
      localStorage.removeItem('color-scheme');
    } else {
      localStorage.setItem('color-scheme', setting);
    }
  } catch {
    // Ignore storage access errors
  }
  window.dispatchEvent(new CustomEvent('chutti-theme-change', { detail: setting }));
}

export function ThemeToggle() {
  const [setting, setSetting] = useState<ColorSchemeSetting>('system');
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    setSetting(readStoredScheme());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);

    const onMediaChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    const onThemeSync = () => setSetting(readStoredScheme());
    mq.addEventListener('change', onMediaChange);
    window.addEventListener('chutti-theme-change', onThemeSync);
    window.addEventListener('storage', onThemeSync);
    return () => {
      mq.removeEventListener('change', onMediaChange);
      window.removeEventListener('chutti-theme-change', onThemeSync);
      window.removeEventListener('storage', onThemeSync);
    };
  }, []);

  const renderedDark = setting === 'dark' || (setting === 'system' && systemDark);

  function handleToggle() {
    const target: 'light' | 'dark' = renderedDark ? 'light' : 'dark';
    const systemMatchesTarget = (target === 'dark') === systemDark;
    const next: ColorSchemeSetting = systemMatchesTarget ? 'system' : target;
    setSetting(next);
    applyColorScheme(next);
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={renderedDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--blue-soft)] cursor-pointer"
    >
      {renderedDark ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}

export function ThemePreferenceControl() {
  const [setting, setSetting] = useState<ColorSchemeSetting>('system');
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    setSetting(readStoredScheme());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    const onThemeSync = () => setSetting(readStoredScheme());
    mq.addEventListener('change', onChange);
    window.addEventListener('chutti-theme-change', onThemeSync);
    window.addEventListener('storage', onThemeSync);
    return () => {
      mq.removeEventListener('change', onChange);
      window.removeEventListener('chutti-theme-change', onThemeSync);
      window.removeEventListener('storage', onThemeSync);
    };
  }, []);

  function selectSetting(next: ColorSchemeSetting) {
    setSetting(next);
    applyColorScheme(next);
  }

  const options: { id: ColorSchemeSetting; label: string; icon: React.ReactNode }[] = [
    {
      id: 'system',
      label: `System (${systemDark ? 'Currently dark' : 'Currently light'})`,
      icon: <Monitor size={15} />,
    },
    { id: 'light', label: 'Light', icon: <Sun size={15} /> },
    { id: 'dark', label: 'Dark', icon: <Moon size={15} /> },
  ];

  return (
    <fieldset className="rounded-xl border border-[var(--line)] p-3">
      <legend className="px-1 text-xs font-bold text-[var(--text)]">
        Appearance theme
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((opt) => {
          const active = setting === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => selectSetting(opt.id)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                active
                  ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                  : 'border-[var(--line)] bg-[var(--bg)] text-[var(--muted)]'
              }`}
            >
              {opt.icon}
              {opt.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
