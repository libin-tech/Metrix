import {computed, readonly, ref} from 'vue'

const themeStorageKey = 'metrix-theme'
export const normalizeTheme = (value: unknown) => value === 'dark' ? 'dark' : 'light'
const currentTheme = ref('light')
const isDark = computed(() => currentTheme.value === 'dark')

const applyTheme = (value: unknown) => {
  currentTheme.value = normalizeTheme(value)
  document.documentElement.dataset.theme = currentTheme.value
  document.documentElement.style.colorScheme = currentTheme.value
  document.querySelector?.('meta[name="theme-color"]')?.setAttribute(
    'content', currentTheme.value === 'dark' ? '#181f2b' : '#fcfdff'
  )
}

export const setTheme = (value: unknown) => {
  applyTheme(value)
  try {
    localStorage.setItem(themeStorageKey, currentTheme.value)
  } catch {
    // Theme switching remains available when browser storage is disabled.
  }
}

export const initializeTheme = (defaultTheme = 'light') => {
  let savedTheme
  try {
    savedTheme = localStorage.getItem(themeStorageKey)
  } catch {
    // Use the default when browser storage is disabled.
  }
  applyTheme(savedTheme || defaultTheme)
}

export const useTheme = () => ({
  currentTheme: readonly(currentTheme),
  isDark,
  toggleTheme: () => setTheme(isDark.value ? 'light' : 'dark')
})
