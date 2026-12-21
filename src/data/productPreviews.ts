export type PreviewVariant = 'zh-CN-light' | 'zh-CN-dark' | 'en-light' | 'en-dark'

// Intrinsic dimensions of the captured interface images keep the layout stable while loading.
export const productPreviewSizes = {
  'ai-settings': {'zh-CN-light': [543, 606], 'zh-CN-dark': [537, 600], 'en-light': [537, 639], 'en-dark': [545, 649]},
  'backtest-compare': {'zh-CN-light': [1233, 606], 'zh-CN-dark': [1244, 606], 'en-light': [1244, 631], 'en-dark': [1244, 631]},
  'backtest-history': {'zh-CN-light': [1203, 361], 'zh-CN-dark': [1259, 361], 'en-light': [1259, 385], 'en-dark': [1259, 374]},
  'backtest-params': {'zh-CN-light': [1233, 362], 'zh-CN-dark': [1259, 362], 'en-light': [1259, 362], 'en-dark': [1259, 362]},
  'backtest-report': {'zh-CN-light': [1233, 615], 'zh-CN-dark': [1244, 616], 'en-light': [1244, 616], 'en-dark': [1244, 616]},
  'chat-hero': {'zh-CN-light': [1440, 680], 'zh-CN-dark': [1440, 680], 'en-light': [1440, 680], 'en-dark': [1440, 680]},
  'data-sync': {'zh-CN-light': [1233, 1050], 'zh-CN-dark': [1259, 1050], 'en-light': [1259, 1050], 'en-dark': [1259, 1050]},
  'factor-editor': {'zh-CN-light': [1233, 638], 'zh-CN-dark': [1244, 637], 'en-light': [1244, 637], 'en-dark': [1244, 637]},
  'factor-filter': {'zh-CN-light': [1230, 820], 'zh-CN-dark': [1244, 820], 'en-light': [1244, 820], 'en-dark': [1244, 820]},
  'factor-score': {'zh-CN-light': [704, 325], 'zh-CN-dark': [703, 324], 'en-light': [703, 343], 'en-dark': [703, 343]},
  'financial-analysis': {'zh-CN-light': [1280, 720], 'zh-CN-dark': [1291, 720], 'en-light': [1291, 720], 'en-dark': [1291, 720]},
  'holders': {'zh-CN-light': [1233, 811], 'zh-CN-dark': [1259, 765], 'en-light': [1259, 765], 'en-dark': [1259, 765]},
  'holders-ranking': {'zh-CN-light': [1233, 750], 'zh-CN-dark': [1259, 750], 'en-light': [1259, 750], 'en-dark': [1259, 750]},
  'market': {'zh-CN-light': [1366, 796], 'zh-CN-dark': [1366, 796], 'en-light': [1366, 796], 'en-dark': [1366, 796]},
  'market-settings': {'zh-CN-light': [545, 566], 'zh-CN-dark': [545, 567], 'en-light': [540, 561], 'en-dark': [545, 566]},
  'momentum-rules': {'zh-CN-light': [1244, 725], 'zh-CN-dark': [1244, 725], 'en-light': [1244, 725], 'en-dark': [1244, 725]},
  'portfolio': {'zh-CN-light': [1366, 796], 'zh-CN-dark': [1366, 796], 'en-light': [1366, 796], 'en-dark': [1366, 796]},
  'portfolio-account': {'zh-CN-light': [545, 435], 'zh-CN-dark': [545, 435], 'en-light': [526, 420], 'en-dark': [545, 435]},
  'portfolio-add': {'zh-CN-light': [785, 351], 'zh-CN-dark': [785, 351], 'en-light': [785, 351], 'en-dark': [785, 351]},
  'research': {'zh-CN-light': [1280, 880], 'zh-CN-dark': [1291, 880], 'en-light': [1291, 880], 'en-dark': [1291, 880]},
  'reversal-rules': {'zh-CN-light': [1244, 681], 'zh-CN-dark': [1244, 681], 'en-light': [1244, 681], 'en-dark': [1244, 681]},
  'rotation': {'zh-CN-light': [1366, 796], 'zh-CN-dark': [1366, 796], 'en-light': [1366, 796], 'en-dark': [1366, 796]},
  'short-plan': {'zh-CN-light': [545, 495], 'zh-CN-dark': [545, 495], 'en-light': [545, 495], 'en-dark': [545, 495]},
  'short-term': {'zh-CN-light': [1233, 950], 'zh-CN-dark': [1244, 830], 'en-light': [1244, 848], 'en-dark': [1244, 848]},
  'tail-selection': {'zh-CN-light': [1233, 767], 'zh-CN-dark': [1244, 767], 'en-light': [1244, 802], 'en-dark': [1244, 802]},
  'tail-settings': {'zh-CN-light': [1233, 429], 'zh-CN-dark': [1244, 428], 'en-light': [1244, 428], 'en-dark': [1244, 428]},
} as const satisfies Record<string, Record<PreviewVariant, readonly [number, number]>>

export type ProductPreviewId = keyof typeof productPreviewSizes
