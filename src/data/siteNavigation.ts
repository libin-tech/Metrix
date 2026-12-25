import {AppstoreOutlined, DotChartOutlined, LineChartOutlined, PieChartOutlined} from '@ant-design/icons-vue'

export const siteSections = {
  quant: {label: 'quant.title', icon: DotChartOutlined},
  trading: {label: 'landing.navigationTrading', icon: LineChartOutlined},
  research: {label: 'menu.deepResearch', icon: PieChartOutlined},
  features: {label: 'landing.navigationFeatures', icon: AppstoreOutlined},
} as const
