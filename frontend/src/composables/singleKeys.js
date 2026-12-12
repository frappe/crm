import { useStorage } from '@vueuse/core'

/**
 * Whether single-key shortcuts run: letters, digits, symbols and the G
 * sequences (Preferences › Single-key shortcuts; on by default). ⌘ / Ctrl
 * combos and Esc run either way. Kept in this browser, as the theme is.
 */
export const singleKeysOn = useStorage('crm-single-key-shortcuts', true)
