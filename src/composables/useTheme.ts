import {computed, readonly, ref} from 'vue'
import {brandLogos} from '../data/brandLogos'

const themeStorageKey = 'metrix-theme'
export const normalizeTheme = (value: unknown) => value === 'dark' ? 'dark' : 'light'
const currentTheme = ref('light')
const isDark = computed(() => currentTheme.value === 'dark')

const applyTheme = (value: unknown) => {
  const theme = normalizeTheme(value)
  currentTheme.value = theme
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme
  document.querySelector?.('meta[name="theme-color"]')?.setAttribute(
    'content', theme === 'dark' ? '#181f2b' : '#fcfdff'
  )
  document.querySelector?.('link[rel="icon"]')?.setAttribute('href', brandLogos.vertical[theme].src)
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
