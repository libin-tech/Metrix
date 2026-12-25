export type PreviewVariant = 'zh-CN-light' | 'zh-CN-dark' | 'en-light' | 'en-dark'

export interface PreviewImage {
  src: string
  size: readonly [number, number]
  caption: string
}

// Intrinsic dimensions of the captured interface images keep the layout stable while loading.
export const productPreviewSizes = {
  'ai-settings': {'zh-CN-light': [1440, 820], 'zh-CN-dark': [1440, 820], 'en-light': [1440, 820], 'en-dark': [1440, 820]},
  'backtest-compare': {'zh-CN-light': [1440, 790], 'zh-CN-dark': [1440, 790], 'en-light': [1440, 790], 'en-dark': [1440, 790]},
  'backtest-history': {'zh-CN-light': [1440, 800], 'zh-CN-dark': [1440, 800], 'en-light': [1440, 800], 'en-dark': [1440, 800]},
  'backtest-params': {'zh-CN-light': [1440, 860], 'zh-CN-dark': [1440, 860], 'en-light': [1440, 860], 'en-dark': [1440, 860]},
  'backtest-report': {'zh-CN-light': [1440, 850], 'zh-CN-dark': [1440, 850], 'en-light': [1440, 850], 'en-dark': [1440, 850]},
  'capital-flows': {'zh-CN-light': [1440, 1320], 'zh-CN-dark': [1440, 1320], 'en-light': [1440, 1320], 'en-dark': [1440, 1320]},
  'chat-hero': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'data-sync': {'zh-CN-light': [1440, 1370], 'zh-CN-dark': [1440, 1370], 'en-light': [1440, 1370], 'en-dark': [1440, 1370]},
  'factor-editor': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'factor-filter': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'factor-score': {'zh-CN-light': [1440, 740], 'zh-CN-dark': [1440, 740], 'en-light': [1440, 740], 'en-dark': [1440, 740]},
  'financial-analysis': {'zh-CN-light': [1440, 830], 'zh-CN-dark': [1440, 830], 'en-light': [1440, 830], 'en-dark': [1440, 830]},
  'holders': {'zh-CN-light': [1440, 820], 'zh-CN-dark': [1440, 820], 'en-light': [1440, 820], 'en-dark': [1440, 820]},
  'holders-ranking': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'margin-flows': {'zh-CN-light': [1440, 1080], 'zh-CN-dark': [1440, 1080], 'en-light': [1440, 1080], 'en-dark': [1440, 1080]},
  'market': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'market-settings': {'zh-CN-light': [1440, 790], 'zh-CN-dark': [1440, 790], 'en-light': [1440, 790], 'en-dark': [1440, 790]},
  'momentum-rules': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'portfolio': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'portfolio-account': {'zh-CN-light': [1440, 700], 'zh-CN-dark': [1440, 700], 'en-light': [1440, 700], 'en-dark': [1440, 700]},
  'portfolio-add': {'zh-CN-light': [1440, 800], 'zh-CN-dark': [1440, 800], 'en-light': [1440, 800], 'en-dark': [1440, 800]},
  'price-spread': {'zh-CN-light': [1440, 1530], 'zh-CN-dark': [1440, 1530], 'en-light': [1440, 1530], 'en-dark': [1440, 1530]},
  'research': {'zh-CN-light': [1440, 900], 'zh-CN-dark': [1440, 900], 'en-light': [1440, 900], 'en-dark': [1440, 900]},
  'reversal-rules': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'rotation': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'short-plan': {'zh-CN-light': [1440, 850], 'zh-CN-dark': [1440, 850], 'en-light': [1440, 850], 'en-dark': [1440, 850]},
  'short-term': {'zh-CN-light': [1440, 1330], 'zh-CN-dark': [1440, 1330], 'en-light': [1440, 1330], 'en-dark': [1440, 1330]},
  'strategy-create': {'zh-CN-light': [1440, 730], 'zh-CN-dark': [1440, 730], 'en-light': [1440, 730], 'en-dark': [1440, 730]},
  'strategy-library': {'zh-CN-light': [1440, 750], 'zh-CN-dark': [1440, 750], 'en-light': [1440, 750], 'en-dark': [1440, 750]},
  'tail-performance': {'zh-CN-light': [1440, 1050], 'zh-CN-dark': [1440, 1050], 'en-light': [1440, 1050], 'en-dark': [1440, 1050]},
  'tail-selection': {'zh-CN-light': [1440, 1280], 'zh-CN-dark': [1440, 1280], 'en-light': [1440, 1280], 'en-dark': [1440, 1280]},
  'tail-settings': {'zh-CN-light': [1440, 850], 'zh-CN-dark': [1440, 850], 'en-light': [1440, 850], 'en-dark': [1440, 850]},
  'wyckoff': {'zh-CN-light': [1440, 1500], 'zh-CN-dark': [1440, 1500], 'en-light': [1440, 1500], 'en-dark': [1440, 1500]},
} as const satisfies Record<string, Record<PreviewVariant, readonly [number, number]>>

export type ProductPreviewId = keyof typeof productPreviewSizes

export type PreviewBounds = readonly [left: number, top: number, right: number, bottom: number]

type LocalizedBounds = { zh: PreviewBounds; en?: PreviewBounds }
const wide = (top: number, bottom: number): PreviewBounds => [28, top, 1398, bottom]

// Focus masks for the original screenshots. The viewer can still display the complete image.
const previewFocus = {
  'ai-settings': {zh: [450, 108, 990, 714], en: [450, 90, 990, 733]},
  'backtest-compare': {zh: wide(130, 722), en: wide(120, 724)},
  'backtest-history': {zh: wide(380, 742), en: wide(430, 795)},
  'backtest-params': {zh: wide(220, 570), en: wide(272, 630)},
  'backtest-report': {zh: wide(65, 675)},
  'capital-flows': {zh: wide(425, 1318), en: wide(475, 1318)},
  'chat-hero': {zh: [282, 72, 1398, 976]},
  'data-sync': {zh: wide(135, 1220), en: wide(135, 1260)},
  'factor-editor': {zh: wide(65, 678)},
  'factor-filter': {zh: wide(220, 930), en: wide(272, 1000)},
  'factor-score': {zh: [370, 90, 1070, 411], en: [370, 90, 1070, 430]},
  'financial-analysis': {zh: [300, 184, 1398, 715]},
  'holders': {zh: wide(270, 815), en: wide(320, 815)},
  'holders-ranking': {zh: wide(270, 820), en: wide(320, 875)},
  'margin-flows': {zh: wide(65, 1010)},
  'market': {zh: wide(177, 1017)},
  'market-settings': {zh: [450, 108, 990, 677]},
  'momentum-rules': {zh: wide(78, 795)},
  'portfolio': {zh: wide(82, 848)},
  'portfolio-account': {zh: [450, 135, 990, 568]},
  'portfolio-add': {zh: [328, 90, 1112, 440]},
  'price-spread': {zh: wide(490, 1518), en: wide(540, 1528)},
  'research': {zh: wide(184, 860)},
  'reversal-rules': {zh: wide(78, 795)},
  'rotation': {zh: wide(158, 1017)},
  'short-plan': {zh: [448, 90, 992, 581]},
  'short-term': {zh: wide(218, 1265), en: wide(270, 1328)},
  'strategy-create': {zh: [210, 90, 1230, 451]},
  'strategy-library': {zh: wide(220, 650), en: wide(272, 749)},
  'tail-performance': {zh: [148, 204, 1292, 846], en: [148, 135, 1292, 920]},
  'tail-selection': {zh: wide(220, 795), en: wide(272, 885)},
  'tail-settings': {zh: wide(220, 609), en: wide(272, 670)},
  'wyckoff': {zh: wide(450, 1497), en: wide(500, 1497)},
} satisfies Record<ProductPreviewId, LocalizedBounds>

// The smaller landing-page cards use tighter 8:5 crops around each tool's primary result.
const compactFocus: Partial<Record<ProductPreviewId, LocalizedBounds>> = {
  'capital-flows': {zh: [32, 425, 1392, 1275], en: [32, 470, 1392, 1320]},
  'chat-hero': {zh: [288, 92, 1392, 782]},
  'data-sync': {zh: [32, 170, 1392, 1020]},
  'holders': {zh: [32, 270, 896, 810], en: [32, 320, 832, 820]},
  'market': {zh: [32, 188, 1056, 828]},
  'portfolio': {zh: [32, 80, 1392, 930]},
  'price-spread': {zh: [32, 490, 1392, 1340], en: [32, 540, 1392, 1390]},
  'rotation': {zh: [32, 186, 1360, 1016]},
  'wyckoff': {zh: [32, 450, 1392, 1300], en: [32, 500, 1392, 1350]},
}

export function getPreviewBounds(view: ProductPreviewId, variant: PreviewVariant, compact = false): PreviewBounds {
  const bounds: LocalizedBounds = (compact ? compactFocus[view] : undefined) ?? previewFocus[view]
  return variant.startsWith('en-') ? bounds.en ?? bounds.zh : bounds.zh
}
