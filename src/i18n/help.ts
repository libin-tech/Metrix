import type {HelpArticleId} from '../data/helpArticles'

export interface HelpSection {
  heading: string
  paragraphs?: string[]
  steps?: string[]
}
export interface HelpArticleContent {
  title: string
  summary: string
  sections: HelpSection[]
}

const zhArticles: Record<HelpArticleId, HelpArticleContent> = {
  'getting-started': {
    title: '第一次使用 Metrix',
    summary: '配置行情数据和 AI 模型，完成首次同步，开始你的 A 股研究。',
    sections: [
      {heading: '首次配置', steps: [
        '进入设置 → 行情数据，添加同花顺 Fuyao API Key，启用并保存。',
        '打开标的数据，确认 A 股列表已完成同步。进入行情工作台，搜索股票代码或公司名称。',
        '如果需要问一问或财报分析，在 AI 模型设置中添加并启用兼容 OpenAI Chat Completions 或 Anthropic Messages 的模型。',
        '使用量化分析前，进入量化数据管理，按照策略需要同步历史数据并检查覆盖区间。',
      ]},
      {heading: '选择适合的研究入口', paragraphs: [
        '观察市场用行情工作台和行业轮动。缩小股票范围用多因子选股，再通过回测验证策略。深度研判用于查看公司财务和股东信息，问一问可用于继续探索研究问题。',
        '需要记录实际持仓时，先在券商账户中创建账户，再在我的持仓中录入股票、成本和数量。',
      ]},
    ],
  },
  'data-sync': {
    title: '量化数据初始化与同步',
    summary: '了解数据类型、日期覆盖、后台同步任务以及缺失数据的处理方式。',
    sections: [
      {heading: '同步历史数据', steps: [
        '进入设置 → 量化数据管理，确认数据源已配置。',
        '填写开始和结束日期。按需要选择日线、财务、股东、分钟行情和基础资料。股票代码留空表示全市场，指定代码可缩小同步范围。',
        '点击同步，在历史记录查看任务状态、进度与详情，完成后核对各数据类型的日期和标的覆盖。',
      ]},
      {heading: '按策略准备数据', paragraphs: [
        '趋势和动量选股通常需要足够长的日线历史，价值与质量选股还需要估值及财务数据，股东策略需要历史股东披露记录。尾盘选股要求当日及前 5 个交易日的分钟行情。',
        '回测开始日前也要留出指标计算所需的历史长度，例如使用 MA60 时需要更早的交易日行情。',
      ]},
      {heading: '排查覆盖不足', paragraphs: [
        '查看任务详情中的失败记录、数据类型和日期范围，按需重试或补齐。缺失因子的股票不会通过相应条件，基准或分钟数据不足也会影响回测结果。历史概念仅使用已同步时点的记录。',
      ]},
    ],
  },
  market: {
    title: '行情工作台与行业轮动',
    summary: '从市场热力图和资金流向定位观察对象，再查看个股行情、均线及估值。',
    sections: [
      {heading: '观察行业主线', steps: [
        '打开行业轮动，切换当日或近 5 日热力图。',
        '搜索行业、代码或领涨股，点击行业联动右侧资金排行。',
        '结合行业涨跌和主力净流入判断市场分化，注意报价与资金的采集时间。',
      ]},
      {heading: '分析单只股票', steps: [
        '进入行情工作台，通过代码、名称或右侧持仓打开标的。',
        '切换分时和日 K，查看均线、估值区间及最大回撤，核对行情时间。',
        '对感兴趣的标的，进入深度研判检查公司基本面及近期公告。',
      ]},
      {heading: '理解资金口径', paragraphs: [
        '行业主力净流入根据个股数据汇总，可能存在延迟。北向资金图展示沪股通与深股通成交额，成交额不能直接换算成净买入。单日资金变化应与多日走势结合观察。',
      ]},
    ],
  },
  'factor-filter': {
    title: '多因子选股使用指南',
    summary: '从精选策略入手，掌握 AND / OR 条件组、因子比较、评分权重与策略复用。',
    sections: [
      {heading: '运行第一套策略', steps: [
        '确认量化数据的日线和所需财务、股东等数据已完成同步。',
        '打开多因子选股，在精选策略选择一项，查看筛选结果及已评估的股票数量。13 套日线精选策略默认过滤 ST、*ST。',
        '点击股票名称后的综合得分，展开评分、因子权重和贡献。点击股票可进一步研究，结果也可导出 CSV。',
      ]},
      {heading: '构建自定义条件', paragraphs: [
        '展开自定义条件，添加条件或子组。AND 要求组内条件全部成立，OR 只要求至少一项成立。数值因子支持固定值、区间以及同类因子比较，例如收盘价大于 MA20。',
        '设置排序因子、方向、返回数量、市场与股票池。添加评分因子及权重，升序表示偏好较小的值，降序表示偏好较大的值。筛选条件决定入围范围，评分用于衡量入围股票。',
      ]},
      {heading: '保存与复用', paragraphs: [
        '运行筛选后使用另存策略，填写名称。通过我的策略 → 管理可再次加载、编辑、复制或回测。一套策略在不同市场阶段的表现可能很不相同，应通过多个区间验证。',
      ]},
    ],
  },
  backtest: {
    title: '策略回测与结果解读',
    summary: '设置回测区间、调仓频率和交易成本，比较净值、回撤和交易明细。',
    sections: [
      {heading: '创建回测任务', steps: [
        '选择精选策略或已保存的自定义策略，检查历史数据覆盖范围。',
        '展开参数，设置起止日期、基准、初始资金、调仓频率、持有天数、仓位和交易成本。',
        '点击开始回测，在历史记录等待任务完成，打开详情检查净值、月度收益、交易和调仓记录。',
      ]},
      {heading: '阅读绩效指标', paragraphs: [
        '累计收益表示回测期总体变化，年化收益将表现折算为每年水平。最大回撤衡量净值从阶段高点到后续低点的下跌幅度，夏普比率衡量单位波动对应的超额收益表现。胜率和盈亏比需要结合交易次数判断。',
        '基准覆盖不足时超额收益会留空。查看缺失日期和实际交易记录，确认结果是否覆盖预期的研究范围。',
      ]},
      {heading: '对比与稳健性', paragraphs: [
        '选择至少两条已完成记录进行回测对比。保持区间和交易假设一致比较策略，再使用不同区间检验稳定性。避免反复优化同一段历史以追求最高收益。',
      ]},
    ],
  },
  holders: {
    title: '主力持仓与股东数据',
    summary: '查询十大流通股东、观察增减持榜单，按股东类型与持仓变化筛选。',
    sections: [
      {heading: '查询关注的股东', steps: [
        '同步股东数据，打开主力持仓，选择报告期。',
        '在持仓查询中按股东名称或类型筛选，点击名称打开详情。',
        '查看持仓趋势和公告记录，添加关注或设置别名，便于下次查询。',
      ]},
      {heading: '使用榜单和高级筛选', paragraphs: [
        '聪明钱动向展示增持、新进、减持及其他榜单。高级筛选可组合股东类型、行业、变动、持股比例、持仓市值和股东数量，筛选结果支持导出。',
        '多因子选股也可使用增持股东家数、股东户数变化及机构持股占流通比构建条件。',
      ]},
      {heading: '理解披露时间', paragraphs: [
        '报告期与公告日期可能相隔数周。股东记录只能反映已披露的信息，退出前十也未必代表清仓。结合公司公告、价格和流动性进行核对。',
      ]},
    ],
  },
  'short-term': {
    title: '短线交易与交易计划',
    summary: '观察市场情绪、板块热度、候选及竞价信号，建立交易计划和复盘记录。',
    sections: [
      {heading: '观察市场状态', steps: [
        '打开短线交易并刷新，查看数据时间、涨停、炸板和市场情绪。',
        '结合题材强度、连板梯队与候选股票，查看设置中的策略模式。',
        '输入股票代码查询集合竞价，进一步核对量价和相关资讯。',
      ]},
      {heading: '计划、记录与复盘', paragraphs: [
        '从候选股票添加交易计划，设置目标仓位和纪律条件。实际交易发生后如实记录，随后结合日志和 AI 复盘审视执行情况。',
        '风控面板的连续亏损与月度回撤等数据依赖已录入、已匹配的交易。及时维护记录，实际风险也需结合账户和市场变化独立判断。',
      ]},
    ],
  },
  'tail-selection': {
    title: '尾盘选股策略与盘中跟踪',
    summary: '了解 14:30 自动筛选、默认量价条件、评分权重和后续收益。',
    sections: [
      {heading: '默认选股规则', paragraphs: [
        '流通市值 50～100 亿元、当日涨幅 2%～5%、高开不超过 3%、同时段量比 1.2～2、均线多头排列且多头放量上涨。默认过滤 ST、*ST，最多保留 5 只。',
        '综合评分包括量价配合、趋势、尾盘强度和放量程度四个维度。默认权重分别为 30、25、25、20，可在策略设置中调整。',
      ]},
      {heading: '运行与查看结果', steps: [
        '准备当日及前 5 个交易日的分钟行情。打开尾盘选股，展开配置，调整条件与权重并保存。',
        '启用后服务在交易日 14:30 起每分钟筛选，收盘确认并归档。也可手动运行。',
        '选择日期、时间或前后交易日查看结果，检查数据覆盖，展开分时图和评分明细。',
      ]},
      {heading: '验证信号', paragraphs: [
        '后续表现显示次日、3 日和 5 日收益，尚未到达对应日期或缺少数据时留空。可进入策略回测验证尾盘策略，留意分钟覆盖、交易成本和实际成交约束。',
      ]},
    ],
  },
  research: {
    title: '公司基本面与财报分析',
    summary: '通过公司资料、估值、盈利能力、现金流与 AI 财报报告开展深入研究。',
    sections: [
      {heading: '打开深度研判', steps: [
        '按股票代码、名称或简称搜索 A 股标的。',
        '从左侧目录查看公司概览、主营构成、行业地位、股东变动和估值分位。',
        '切换到财务分析，比较收入、利润、费用、现金流和资产结构的同期数据。',
      ]},
      {heading: '生成与复查报告', paragraphs: [
        '启用行情数据与 AI 模型后，进入财报分析，点击开始分析。系统获取近五年的合并财务报表。已生成报告会保留，可重新分析更新。',
        '将报告中的结论与原始财务指标、最新公告核对，重点关注利润与现金流是否一致、负债变化以及非经常性因素。',
      ]},
    ],
  },
  portfolio: {
    title: '账户与持仓管理',
    summary: '创建券商账户、批量添加持仓、刷新行情并设置止盈计划。',
    sections: [
      {heading: '录入持仓', steps: [
        '在设置 → 券商账户中创建账户。',
        '进入我的持仓，点击新增标的，选择账户并填写股票、成本和数量，可一次添加多只股票。',
        '点击刷新行情，核对持仓明细的价格、更新日期与盈亏。',
      ]},
      {heading: '管理计划和风险', paragraphs: [
        '按账户或关键词筛选持仓，查看当前列表对应的个股异动。顶部汇总按所选账户计算。',
        '在持仓明细编辑止盈计划，记录目标、比例与状态。计划供跟踪和提醒使用，券商交易由用户自行执行。删除账户会同时删除其持仓。',
      ]},
    ],
  },
  'ai-chat': {
    title: '如何使用问一问',
    summary: '配置兼容模型，围绕股票和研究问题提问，管理历史会话及生成结果。',
    sections: [
      {heading: '开始 AI 研究', steps: [
        '在设置 → AI 模型中添加并启用模型，确认行情数据可用。',
        '打开问一问，输入股票名称或代码和明确的问题，例如分析某公司最近 20 个交易日的走势。',
        '生成过程中可停止，完成后可复制或重新生成。通过历史会话继续追问。',
      ]},
      {heading: '让问题更具体', paragraphs: [
        '说明研究标的、时间范围和希望比较的指标，例如近三年营收增长、ROE 与经营现金流。要求模型指出所用数据和计算依据，再核对原始数据。',
        '相关市场与持仓上下文可能随问题发送给模型服务，请使用可信服务。',
      ]},
    ],
  },
  'stock-selection': {
    title: '从零建立选股研究流程',
    summary: '用市场范围、因子、回测和公司基本面建立可复查的选股工作流。',
    sections: [
      {heading: '定义研究目标', paragraphs: [
        '先确定投资期限和研究方向，例如估值、盈利质量、趋势或反转。再定义市场范围、流动性、数据覆盖与可承受的回撤。不同风格应使用对应的因子。',
      ]},
      {heading: '从条件到验证', steps: [
        '在多因子选股确定筛选条件和排序方向，建立初选股票池。',
        '检查入选原因和评分明细，核对缺失数据，保存策略。',
        '设置合理成本和调仓假设进行回测，使用不同区间比较收益、回撤与交易次数。',
        '打开深度研判，检查公司财务、估值、股东披露与近期公告，形成研究记录。',
      ]},
      {heading: '定期复查', paragraphs: [
        '随着市场变化重新检查因子表现、持仓集中度和策略适用范围。保留每次调整依据，历史回测和历史因子仅用于研究，未来市场表现存在不确定性。',
      ]},
    ],
  },
  'value-quality': {
    title: '价值、质量与股息选股策略',
    summary: '理解 PE、PB、ROE 和股息率，并掌握 Metrix 的价值、质量及高股息策略。',
    sections: [
      {heading: '读懂四个基本面因子', paragraphs: [
        'PE 是股价相对于每股盈利的倍数，TTM 指最近十二个月。PB 是股价相对于每股净资产的倍数。ROE 衡量净资产产生利润的能力，股息率衡量现金股息相对于价格的比例。',
        '低 PE 和 PB 需要结合盈利稳定性、资产质量与同行口径。高 ROE 可能受杠杆或一次性收益影响，股息率也可能因股价下跌而升高。',
      ]},
      {heading: '在精选策略中使用', paragraphs: [
        '「价值低估」要求 PE(TTM) 位于 0.1～15、PB 位于 0.1～2，偏好较低估值。',
        '「高ROE」要求 ROE ≥ 12%、净利润同比 ≥ 0%，偏好盈利能力和增长。「高股息」要求股息率 ≥ 3%、PE > 0，偏好高股息与较低 PE。',
      ]},
      {heading: '组合与核验', paragraphs: [
        '在自定义条件中可以用 AND 将价值条件与质量条件组合，并加入债务水平或营收增长要求。同步财务与估值历史后回测，再从深度研判检查现金流、分红记录和行业差异。',
      ]},
    ],
  },
  momentum: {
    title: '趋势、动量与量价选股策略',
    summary: '了解均线、量比、换手率和多种趋势突破规则的应用方法。',
    sections: [
      {heading: '常用技术与量能指标', paragraphs: [
        'MA 表示指定交易日数的移动平均价，近 N 日涨幅衡量价格动量。5 日量比反映成交量相对近期水平，换手率反映流通股交易活跃程度。',
        '放量上涨可能表明买卖活跃且价格走强，缩量回调可作为观察信号。结合价格位置、成交额和后续走势判断，单个指标无法确认趋势延续。',
      ]},
      {heading: '精选策略的实际条件', paragraphs: [
        '放量突破要求突破 20 日最高价且量比 ≥ 1.5。涨停放量要求涨幅 ≥ 9%、量比 ≥ 2。均线多头要求均线多头排列、收盘价 > MA20。',
        '「强势连阳」要求连续阳线 ≥ 3 日、近 5 日涨幅 ≥ 5%、BIAS6 ≤ 10、成交量 ≥ 5 日均量、量比 ≥ 1.5、换手率 ≥ 3%。「趋势多头回踩」要求多头排列、收盘价 ≥ MA20、近 60 日涨幅 ≥ 10%、换手率 ≥ 2%。',
      ]},
      {heading: '研究方法', paragraphs: [
        '先运行相应精选策略，查看入选股票涨幅、量比与综合评分。再对比不同调仓频率和成本的回测，观察高换手、追涨及流动性对结果的影响。',
      ]},
    ],
  },
  reversal: {
    title: '反转与股东变化选股策略',
    summary: '掌握 KDJ、MACD、底背离、回调放量与股东增持的精选规则。',
    sections: [
      {heading: '理解反转信号', paragraphs: [
        'KDJ 与 MACD 描述价格动量变化，金叉和底背离可能用于观察趋势转折。下跌过程也可能出现短暂反弹，应结合市场位置、成交量和风险评估。',
      ]},
      {heading: '精选策略的实际条件', paragraphs: [
        '「KDJ低位金叉」要求 KDJ 金叉且 K ≤ 30。「MACD低位金叉」要求 MACD 金叉且 DIF ≤ 0。「回调反包」要求近 5 日涨幅 ≤ -3%、当日涨幅 ≥ 3%、量比 ≥ 2。',
        '「底部背离反转」要求近 60 日涨幅 ≤ -30%、MACD 底背离、股东户数连续减少期数 ≥ 2。「主力增持」要求增持股东家数 ≥ 2。',
      ]},
      {heading: '组合验证', paragraphs: [
        '反转与股东变化策略需检查历史日线、公告日期和股东数据覆盖。对照趋势策略进行回测，观察连续下跌环境中的回撤和交易频率。股东变化需要结合实际披露、公司事件与流动性解释。',
      ]},
    ],
  },
}

const enArticles: Record<HelpArticleId, HelpArticleContent> = {
  'getting-started': {
    title: 'Get started with Metrix',
    summary: 'Configure quotes and AI models, sync your first datasets, and start researching A-shares.',
    sections: [
      {heading: 'Initial configuration', steps: [
        'Open Settings → Market data. Add your THS Fuyao API key, enable the provider and save.',
        'Check that the instrument list has synced. Open the Market Workbench and search for a stock code or company name.',
        'To use Ask Me or financial analysis, enable a model compatible with OpenAI Chat Completions or Anthropic Messages in AI model settings.',
        'Before quantitative research, open Quant data management, sync the necessary history, and check coverage.',
      ]},
      {heading: 'Choose a research tool', paragraphs: [
        'Use Market Workbench and Sector Rotation to explore the market. Narrow your universe with Factor Screening and validate rules with Backtesting. Use Deep Research for financial and shareholder data, and Ask Me to explore follow-up questions.',
        'To track actual holdings, create a brokerage account and add stocks, cost and quantity in Portfolio.',
      ]},
    ],
  },
  'data-sync': {
    title: 'Initialize and synchronize quant data',
    summary: 'Understand dataset types, date coverage, background sync tasks and missing data.',
    sections: [
      {heading: 'Sync historical data', steps: [
        'Open Settings → Quant data management and check the data source configuration.',
        'Choose start and end dates and the required daily prices, financials, holders, minute bars and metadata. Leave stock codes blank for the full market or specify a smaller universe.',
        'Start sync. Review task status, progress and details in History, then confirm the dates and instruments covered by each dataset.',
      ]},
      {heading: 'Prepare data for a strategy', paragraphs: [
        'Trend and momentum strategies require sufficient daily price history. Value and quality strategies also need valuation and financial data, and ownership strategies require disclosure history. Closing selection needs minute bars for the current and previous five sessions.',
        'Allow enough history before a backtest start date for indicator calculation. MA60, for example, needs earlier trading sessions.',
      ]},
      {heading: 'Troubleshoot incomplete coverage', paragraphs: [
        'Review failed records, dataset types and dates in task details, then retry or fill the gaps. Stocks with missing factors fail the corresponding conditions. Missing benchmark or minute data also affects backtests. Historical concepts use synced point-in-time records.',
      ]},
    ],
  },
  market: {
    title: 'Market Workbench and Sector Rotation',
    summary: 'Find areas of interest through sector heatmaps and flows, then explore stock prices, averages and valuation.',
    sections: [
      {heading: 'Explore sector leadership', steps: [
        'Open Sector Rotation and switch between daily and five-session heatmaps.',
        'Search by sector, code or leading stock. Select a sector to highlight its row in the flow ranking.',
        'Compare sector returns and net flows, paying attention to their respective data timestamps.',
      ]},
      {heading: 'Analyze a stock', steps: [
        'Open Market Workbench and choose an instrument by name, code or an existing holding.',
        'Switch between intraday and daily charts. Inspect moving averages, valuation ranges and drawdown, and check the quote timestamp.',
        'For interesting candidates, open Deep Research to examine fundamentals and recent disclosures.',
      ]},
      {heading: 'Understand fund-flow data', paragraphs: [
        'Sector net flows aggregate stock-level data and may be delayed. Stock Connect charts show traded value on the Shanghai and Shenzhen routes. Turnover cannot be converted directly into net buying. Compare daily flows with longer-term moves.',
      ]},
    ],
  },
  'factor-filter': {
    title: 'Multi-factor screening guide',
    summary: 'Use presets, AND / OR groups, factor comparisons, scoring weights and reusable strategies.',
    sections: [
      {heading: 'Run your first strategy', steps: [
        'Verify that daily prices and any required financial or ownership datasets have synced.',
        'Open Factor Screening and select a featured strategy. Review the results and number of stocks evaluated. The 13 daily presets exclude ST stocks by default.',
        'Select the aggregate score next to a stock name to inspect scores, weights and contributions. Open a stock for further research or export the results as CSV.',
      ]},
      {heading: 'Build custom conditions', paragraphs: [
        'Expand custom conditions and add clauses or subgroups. AND requires every condition in a group to match. OR requires at least one. Numeric factors support fixed values, ranges and comparisons with another factor of the same kind, such as close > MA20.',
        'Set the sort factor, direction, result limit, exchanges and stock universe. Add scoring factors and weights. Ascending prefers smaller values and descending prefers larger values. Conditions determine eligibility while scores evaluate qualifying stocks.',
      ]},
      {heading: 'Save and reuse', paragraphs: [
        'Use Save as strategy and enter a name after screening. Under My strategies → Manage, load, edit, copy or backtest the strategy. Test across multiple periods as performance may vary by market regime.',
      ]},
    ],
  },
  backtest: {
    title: 'Backtesting and interpreting results',
    summary: 'Set dates, rebalancing frequency and transaction costs, and compare equity, drawdown and trades.',
    sections: [
      {heading: 'Create a backtest', steps: [
        'Select a featured or saved custom strategy and check historical data coverage.',
        'Expand parameters and enter dates, benchmark, initial capital, rebalancing frequency, holding days, position sizing and costs.',
        'Start the backtest. Wait for completion in History and open details to inspect equity, monthly returns, trades and rebalances.',
      ]},
      {heading: 'Read performance metrics', paragraphs: [
        'Total return measures overall change. Annualized return expresses performance per year. Maximum drawdown measures the fall from an equity peak to a subsequent trough, while the Sharpe ratio describes excess return relative to volatility. Consider win rate and profit ratio alongside trade counts.',
        'Excess return is blank if the benchmark is missing. Check missing dates and actual trades to confirm the expected research period is covered.',
      ]},
      {heading: 'Compare and validate robustness', paragraphs: [
        'Select at least two completed jobs for comparison. Keep periods and trading assumptions consistent to compare strategies, then test other periods for stability. Avoid repeatedly optimizing the same period for the highest return.',
      ]},
    ],
  },
  holders: {
    title: 'Major holdings and shareholder data',
    summary: 'Search the top ten free-float shareholders, explore change rankings and filter by holder type.',
    sections: [
      {heading: 'Look up a shareholder', steps: [
        'Sync holder data, open Major Holdings and choose a reporting period.',
        'Search for a holder by name or type, then select the name to open details.',
        'Review holding trends and disclosure records. Follow a holder or set an alias for future searches.',
      ]},
      {heading: 'Use rankings and advanced screening', paragraphs: [
        'Smart Money shows increase, new, decrease and other rankings. Advanced screening combines holder type, industry, change, ownership ratio, value and count. Export the results for further review.',
        'Factor Screening also supports the number of increasing holders, shareholder count changes and the institutional share of the float.',
      ]},
      {heading: 'Understand disclosure dates', paragraphs: [
        'The reporting period and disclosure date may be weeks apart. Records represent disclosed data, and leaving the top ten does not necessarily mean selling an entire position. Review company filings, prices and liquidity.',
      ]},
    ],
  },
  'short-term': {
    title: 'Short-term trading and trade plans',
    summary: 'Review market sentiment, themes, candidates and auction signals, then plan and review trades.',
    sections: [
      {heading: 'Assess the market', steps: [
        'Open Short-term Trading and refresh. Check timestamps, limit-up and broken-limit activity and market sentiment.',
        'Review theme strength, limit-up ladders and candidates, and check the strategy mode in settings.',
        'Enter stock codes to check opening auction data, then review price-volume activity and related news.',
      ]},
      {heading: 'Plan, record and review', paragraphs: [
        'Add a trade plan from candidate stocks, including target sizing and discipline rules. Record actual trades and review execution with your journal and AI review.',
        'Consecutive losses and monthly drawdown in the risk panel depend on recorded, matched trades. Keep records up to date and assess actual risk against account and market conditions.',
      ]},
    ],
  },
  'tail-selection': {
    title: 'Closing selection and intraday tracking',
    summary: 'Understand automated screening from 14:30, default filters, score weights and subsequent returns.',
    sections: [
      {heading: 'Default selection rules', paragraphs: [
        'Float cap CNY 5–10 billion, daily change 2–5%, opening gap no more than 3%, same-time volume ratio 1.2–2, bullish moving averages and rising prices with rising volume. ST stocks are excluded and up to five candidates are retained.',
        'The score includes price-volume fit, trend, closing strength and volume intensity. Default weights are 30, 25, 25 and 20 respectively, and can be adjusted.',
      ]},
      {heading: 'Run and inspect results', steps: [
        'Prepare minute data for the current and previous five trading sessions. Open Closing Selection, expand settings, adjust rules and weights, then save.',
        'When enabled, the service screens every minute from 14:30 on trading days and archives the final results at close. You can also run manually.',
        'Choose a date and time or move between sessions. Review coverage, expand the intraday chart and inspect score details.',
      ]},
      {heading: 'Validate signals', paragraphs: [
        'Follow-up results show one-, three- and five-session returns. Values stay blank until the required session or data is available. Backtest the closing strategy, paying attention to minute coverage, costs and execution constraints.',
      ]},
    ],
  },
  research: {
    title: 'Company fundamentals and financial reports',
    summary: 'Explore company profiles, valuation, profitability and cash flow, and generate AI financial reports.',
    sections: [
      {heading: 'Open Deep Research', steps: [
        'Search A-share instruments by code, name or abbreviation.',
        'Use the sidebar to explore company overview, business composition, industry position, shareholder changes and valuation percentiles.',
        'Open Financial Analysis to compare revenue, profits, expenses, cash flow and asset structure across matching reporting periods.',
      ]},
      {heading: 'Generate and revisit reports', paragraphs: [
        'After configuring market data and an AI model, open Financial Statement Analysis and start a report. The system retrieves consolidated statements for the past five years. Saved reports can be regenerated.',
        'Check report conclusions against underlying metrics and recent disclosures. Examine whether profits and cash flow are consistent, changes in leverage and non-recurring items.',
      ]},
    ],
  },
  portfolio: {
    title: 'Accounts and portfolio management',
    summary: 'Create brokerage accounts, add holdings, refresh prices and set take-profit plans.',
    sections: [
      {heading: 'Enter holdings', steps: [
        'Create an account in Settings → Brokerage accounts.',
        'Open Portfolio, add instruments, choose an account and enter stocks, cost and quantity. Add several stocks in one operation if needed.',
        'Refresh quotes and check the prices, timestamps and returns in the holdings table.',
      ]},
      {heading: 'Manage plans and risk', paragraphs: [
        'Filter holdings by account or keyword to see unusual moves relevant to the current list. Top-level totals use the selected account.',
        'Edit take-profit plans in the holdings table to record targets, proportions and status. Plans are for tracking and reminders. Execute broker trades yourself. Deleting an account also deletes its holdings.',
      ]},
    ],
  },
  'ai-chat': {
    title: 'How to use Ask Me',
    summary: 'Configure a compatible model, ask research questions and manage conversations and generated responses.',
    sections: [
      {heading: 'Start AI research', steps: [
        'Add and enable a model in Settings → AI models, and verify market data access.',
        'Open Ask Me and enter a stock name or code and a specific question, such as reviewing price action over the last 20 sessions.',
        'Stop generation when needed, or copy or regenerate completed responses. Continue from your conversation history.',
      ]},
      {heading: 'Make questions specific', paragraphs: [
        'State the stock, time period and metrics, such as three years of revenue growth, ROE and operating cash flow. Ask for the data and calculation basis, then verify against the original figures.',
        'Market and portfolio context may be sent with your questions to your model provider. Choose a trusted service.',
      ]},
    ],
  },
  'stock-selection': {
    title: 'Build a stock selection workflow',
    summary: 'Create a reproducible process using a universe, factors, backtests and company fundamentals.',
    sections: [
      {heading: 'Define a research objective', paragraphs: [
        'Decide on a time horizon and research style, such as valuation, quality, trends or reversals. Then set universe, liquidity, data coverage and tolerable drawdown. Different styles call for different factors.',
      ]},
      {heading: 'From rules to validation', steps: [
        'Define conditions and sort direction in Factor Screening to build an initial universe.',
        'Inspect selection reasons and scores, check missing data and save your strategy.',
        'Backtest using realistic costs and rebalancing assumptions. Compare returns, drawdown and trade counts over multiple periods.',
        'Open Deep Research to review company financials, valuation, shareholder disclosures and announcements.',
      ]},
      {heading: 'Revisit regularly', paragraphs: [
        'Review factor performance, concentration and strategy suitability as the market changes. Keep a record of each adjustment. Historical factors and backtests support research, and future returns remain uncertain.',
      ]},
    ],
  },
  'value-quality': {
    title: 'Value, quality and dividend strategies',
    summary: 'Understand PE, PB, ROE and yield, and use the built-in value, quality and dividend rules.',
    sections: [
      {heading: 'Understand four fundamental factors', paragraphs: [
        'PE is price relative to earnings per share, with TTM referring to the trailing twelve months. PB is price relative to book value per share. ROE measures profitability relative to equity, and dividend yield measures cash dividends relative to price.',
        'Low PE and PB require context about earnings stability, asset quality and peers. High ROE can reflect leverage or one-off gains. Dividend yields may rise when a share price falls.',
      ]},
      {heading: 'Use the featured strategies', paragraphs: [
        'Undervaluation requires PE (TTM) between 0.1 and 15 and PB between 0.1 and 2, preferring lower valuations.',
        'High ROE requires ROE ≥ 12% and year-on-year profit growth ≥ 0%, preferring profitability and growth. High dividend requires yield ≥ 3% and PE > 0, favoring higher yield and lower PE.',
      ]},
      {heading: 'Combine and validate', paragraphs: [
        'Combine value and quality with AND groups in custom conditions, adding debt or revenue growth constraints as needed. Sync financial and valuation history before backtesting, then review cash flow, dividends and peer differences in Deep Research.',
      ]},
    ],
  },
  momentum: {
    title: 'Trend, momentum and price-volume strategies',
    summary: 'Learn moving averages, volume ratio, turnover, and the built-in trend and breakout rules.',
    sections: [
      {heading: 'Common technical and volume factors', paragraphs: [
        'MA is a moving average price over a specified number of trading days, while N-day return measures price momentum. The 5-day volume ratio compares volume with recent activity, and turnover measures trading activity relative to the free float.',
        'Rising prices with higher volume and pullbacks with lower volume can be useful observations. Consider price levels, turnover value and subsequent moves when assessing trend persistence.',
      ]},
      {heading: 'Featured strategy rules', paragraphs: [
        'Volume breakout requires a 20-day high breakout and volume ratio ≥ 1.5. Limit-up volume requires daily return ≥ 9% and volume ratio ≥ 2. Bullish alignment requires bullish moving averages and close > MA20.',
        'Strong bullish streak requires at least three bullish candles, five-day return ≥ 5%, BIAS6 ≤ 10, volume ≥ five-day average, volume ratio ≥ 1.5 and turnover ≥ 3%. Bullish trend pullback requires bullish alignment, close ≥ MA20, 60-day return ≥ 10% and turnover ≥ 2%.',
      ]},
      {heading: 'Research workflow', paragraphs: [
        'Run a relevant preset and inspect candidate returns, volume ratios and scores. Backtest different rebalancing frequencies and costs, observing how high turnover, chasing moves and liquidity affect results.',
      ]},
    ],
  },
  reversal: {
    title: 'Reversal and ownership strategies',
    summary: 'Explore the KDJ, MACD, divergence, pullback and holder-increase presets.',
    sections: [
      {heading: 'Understand reversal signals', paragraphs: [
        'KDJ and MACD describe changes in price momentum. Bullish crosses and divergences can help identify potential turning points. Downtrends can also produce brief rebounds, so assess market context, volume and risk.',
      ]},
      {heading: 'Featured strategy rules', paragraphs: [
        'KDJ reversal requires a bullish KDJ cross and K ≤ 30. MACD reversal requires a bullish MACD cross and DIF ≤ 0. Pullback reversal requires five-day return ≤ -3%, daily return ≥ 3% and volume ratio ≥ 2.',
        'Bullish divergence reversal requires 60-day return ≤ -30%, bullish MACD divergence and at least two consecutive reporting periods of declining shareholder counts. Major holder increases requires at least two holders with increases.',
      ]},
      {heading: 'Test in combination', paragraphs: [
        'Review daily history, disclosure dates and ownership coverage. Compare reversal strategies with trend strategies, inspecting drawdown and trading frequency in falling markets. Interpret ownership changes alongside disclosures, company events and liquidity.',
      ]},
    ],
  },
}

export const zhHelp = {
  title: '帮助中心',
  description: '了解 Metrix 的使用方法，从数据准备到选股、策略验证与公司研究。',
  menu: '帮助',
  search: '搜索功能、指标或策略',
  all: '全部文档',
  categories: {start: '快速上手', tools: '功能使用', strategies: '选股策略指南'},
  results: '共 {count} 篇文档',
  read: '阅读指南',
  empty: '没有找到匹配的文档',
  clear: '清除筛选',
  contents: '本文目录',
  openTool: '打开相关工具',
  back: '返回帮助中心',
  next: '继续阅读',
  notFound: '未找到这篇文档',
  articles: zhArticles,
}

export const enHelp = {
  title: 'Help Center',
  description: 'Learn how to use Metrix, from data preparation to stock screening, strategy validation and company research.',
  menu: 'Help',
  search: 'Search features, indicators or strategies',
  all: 'All guides',
  categories: {start: 'Getting started', tools: 'Feature guides', strategies: 'Stock selection strategies'},
  results: '{count} guides',
  read: 'Read guide',
  empty: 'No matching guides',
  clear: 'Clear filters',
  contents: 'On this page',
  openTool: 'Open related tool',
  back: 'Back to Help Center',
  next: 'Continue reading',
  notFound: 'Guide not found',
  articles: enArticles,
}
