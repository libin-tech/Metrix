export const diagnosisLabels: Record<'zh' | 'en', Record<string, string>> = {
  zh: {
    divergence: '连续两年净现比低于 0.8 倍。核查应收、存货及预付款占用。',
    inventoryRisk: '连续两次同期存货增长，周转天数同比增加超过 10 天。核查备货与跌价准备。',
    liquidity: '货币资金不足以覆盖短借和一年内到期的非流动负债。核查受限资金与续贷。',
    collection: '应收占营收至少 1%，且增速高出营收增速逾 20 个百分点。核查账龄与信用政策。',
    compression: '毛利率同比下降超过 3 个百分点。核查售价、成本和产品组合。',
    oneOff: '扣非归母利润不足正归母利润的 70%。核查非经常性收益来源。',
    impairment: '商誉超过期末净资产的 30%。核查减值假设。',
    investment: '连续三年简化自由现金流为负。核查扩产回报与资金来源。',
    leverage: 'ROE 上升，净利率贡献为负，正向杠杆贡献不低于周转贡献。',
    lag: '营收同比增长但归母利润未增长。核查成本和费用变化。',
  },
  en: {
    divergence: 'Cash conversion below 0.8× twice. Check receivables, inventory and prepayments.',
    inventoryRisk:
      'Inventory rose twice and holding time increased over 10 days YoY. Check stocking and write-downs.',
    liquidity: 'Cash is below short loans plus current maturities. Inspect restricted funds and refinancing.',
    collection:
      'Receivables are at least 1% of sales and outgrow sales by over 20 pp. Check aging and credit terms.',
    compression: 'Gross margin fell over 3 pp YoY. Check pricing, costs and product mix.',
    oneOff: 'Adjusted earnings below 70% of positive parent earnings. Inspect one-offs.',
    impairment: 'Goodwill exceeds 30% of equity. Review impairment assumptions.',
    investment:
      'Negative simplified free cash flow three years running. Check expansion returns and funding.',
    leverage: 'ROE rose despite margin pressure. Positive leverage contribution at least matched turnover.',
    lag: 'Revenue rose but parent earnings did not. Check cost and expense trends.',
  },
}
