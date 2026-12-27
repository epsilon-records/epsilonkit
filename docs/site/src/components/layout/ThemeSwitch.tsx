'use client'

import { useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'

const STORAGE_KEY = 'epsilon-docs-theme'
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function isDark() {
  return document.documentElement.dataset.theme === 'dark'
}

// Why: the brand kit keys colours off data-theme, while Fumadocs and Tailwind's
// dark variant key off the .dark class, so both are set together.
function applyTheme(dark: boolean) {
  const root = document.documentElement
  root.dataset.theme = dark ? 'dark' : 'light'
  root.classList.toggle('dark', dark)
  try {
    localStorage.setItem(STORAGE_KEY, dark ? 'dark' : 'light')
  } catch {
    // Storage can be blocked; the choice then lasts for this page only.
  }
  for (const listener of listeners) {
    listener()
  }
}

/** Runs before first paint so a stored dark choice never flashes light. */
export const themeInitScript = `try{if(localStorage.getItem('${STORAGE_KEY}')==='dark'){var r=document.documentElement;r.dataset.theme='dark';r.classList.add('dark')}}catch(e){}`

export function ThemeSwitch() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false)
  return (
    <button
      type="button"
      onClick={() => applyTheme(!dark)}
      aria-pressed={dark}
      aria-label="Dark theme"
      title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="brand-button brand-button-quiet inline-flex size-8 shrink-0 items-center justify-center"
    >
      {dark ? (
        <Sun className="size-4" aria-hidden="true" />
      ) : (
        <Moon className="size-4" aria-hidden="true" />
      )}
    </button>
  )
}
