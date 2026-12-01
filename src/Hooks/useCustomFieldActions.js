import { useSyncExternalStore } from 'react'

/**
 * Whether Sequence Fields and Add Custom Field can be used, on the
 * Customised Fields tab:
 *
 *   const actionsEnabled = useCustomFieldActions()
 *
 * It is one localStorage value, read and never written by the app:
 *
 *   customFieldActions = true       both can be used
 *   anything else, or not there     both are disabled - the default
 *
 * It is meant to be changed by hand in the browser's DevTools, so it is kept
 * in plain text and NOT through secureStorage, whose values are scrambled.
 * Signing out clears localStorage (secureStorage.clearAll), and so puts both
 * back to disabled.
 *
 * It only decides what the screen offers - it is not a permission.
 */
const CUSTOM_FIELD_ACTIONS_KEY = 'customFieldActions'

/** How often the value is looked at, in milliseconds. */
const CHECK_EVERY = 1000

/** Stored values are text: only the text "true" is true - "false", "1" and nothing at all are not. */
const readFlag = () => {
  try {
    return window.localStorage.getItem(CUSTOM_FIELD_ACTIONS_KEY)?.trim().toLowerCase() === 'true'
  } catch {
    // Blocked storage: the default.
    return false
  }
}

/**
 * The browser's `storage` event tells a page about changes made in OTHER
 * tabs, not about localStorage changed from its own console - so the value is
 * also looked at every second while a screen is using it. React draws again
 * only when the answer is a different one.
 */
const subscribe = (listener) => {
  const timer = setInterval(listener, CHECK_EVERY)
  window.addEventListener('storage', listener)

  return () => {
    clearInterval(timer)
    window.removeEventListener('storage', listener)
  }
}

export const useCustomFieldActions = () => useSyncExternalStore(subscribe, readFlag)
