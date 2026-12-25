export const brandLogos = {
  horizontal: {
    light: { src: '/Metrix-Horizontal-Light-Transparent.png', width: 858, height: 476 },
    dark: { src: '/Metrix-Horizontal-Dark-Transparent.png', width: 858, height: 452 },
  },
  vertical: {
    light: { src: '/Metrix-Vertical-Light-Transparent.png', width: 626, height: 476 },
    dark: { src: '/Metrix-Vertical-Dark-Transparent.png', width: 626, height: 452 },
  },
} as const

export type BrandLayout = keyof typeof brandLogos

export const brandIcons = {
  light: '/Metrix-Icon-Light.png',
  dark: '/Metrix-Icon-Dark.png',
} as const
