export const brandLogos = {
  horizontal: {
    light: { src: '/Metrix-Horizontal-Light.png', width: 858, height: 476 },
    dark: { src: '/Metrix-Horizontal-Dark.png', width: 858, height: 452 },
  },
  vertical: {
    light: { src: '/Metrix-Vertical-Light.png', width: 626, height: 476 },
    dark: { src: '/Metrix-Vertical-Dark.png', width: 626, height: 452 },
  },
} as const

export type BrandLayout = keyof typeof brandLogos
