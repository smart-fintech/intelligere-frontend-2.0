import { useSyncExternalStore } from 'react'

import { CUSTOM_FIELD_KEY } from '@/Library/secureStorage'

/**
 * Whether Sequence Fields and Add Custom Field can be used, on the
 * Customised Fields tab:
 *
 *   const actionsEnabled = useCustomFieldActions()
 *
 * It is one localStorage value for the two of them - `custom_field`, the
 * earlier app's own key:
 *
 *   localStorage.setItem('custom_field', 'true')    both can be used
 *   anything else, or not there                     both are disabled - the default
 *
 * It is meant to be changed by hand in the browser's DevTools, so it is kept
 * in plain text. Every sign-in sets it to "false" (resetCustomFieldFlag in
 * secureStorage) and logout clears it with everything else. In between it is
 * whatever was set by hand - a reload never changes it.
 *
 * It only decides what the screen offers - it is not a permission.
 */

/** How often the value is looked at, in milliseconds. */
const CHECK_EVERY = 1000

/** Stored values are text: only exactly "true" is true - "false", "TRUE", "1" and nothing at all are not. */
const readFlag = () => {
  try {
    return window.localStorage.getItem(CUSTOM_FIELD_KEY) === 'true'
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
