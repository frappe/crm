import { useColorScheme } from 'frappe-ui'

// Open in light until the user picks a scheme. Read the saved choice before
// useColorScheme(): its first call saves 'system' when nothing is saved yet.
export function initColorScheme() {
  const savedScheme = localStorage.getItem('theme')
  const { setColorScheme } = useColorScheme()
  if (!savedScheme) {
    setColorScheme('light')
  }
}
