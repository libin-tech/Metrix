import type {HelpArticleId} from '../data/helpArticles'
import type {PreviewImage} from '../data/productPreviews'
import {enTopics, zhTopics} from './helpTopics'
import {enMainPlayerIntent, zhMainPlayerIntent} from './mainPlayerIntent'

export interface HelpBlock {
  heading: string
  figure?: PreviewImage
  paragraphs?: string[]
  steps?: string[]
  bullets?: string[]
  formulas?: string[]
  table?: {
    headers: string[]
    rows: string[][]
  }
}
export interface HelpSection extends HelpBlock {
  subsections?: HelpBlock[]
}
export interface HelpArticleContent {
  title: string
  summary: string
  sections: HelpSection[]
}

const zhArticles: Record<HelpArticleId, HelpArticleContent> = {
  ...zhTopics,
  'main-player-intent': zhMainPlayerIntent,
  'getting-started': {
    title: '第一次使用 Metrix',
    summary: '配置行情数据和 AI 模型，完成首次同步，开始你的 A 股研究。',
    sections: [
      {heading: '首次配置', steps: [
        '进入设置 → 行情数据，添加同花顺 Fuyao API Key，启用并保存。',
        '打开标的数据，确认 A 股列表已完成同步。进入行情工作台，搜索股票代码或公司名称。',
        '如果需要智能投研、AI 财报解读或 AI 研判，在 AI 模型设置中添加并启用兼容 OpenAI Chat Completions 或 Anthropic Messages 的模型。',
        '使用量化分析前，进入量化数据管理，按照策略需要同步历史数据并检查覆盖区间。启用自动日线同步前先完成日线初始化。',
      ]},
      {heading: '选择适合的研究入口', paragraphs: [
        '观察市场用行情工作台和行业轮动。缩小股票范围用多因子选股，在策略库保存研究条件，再通过回测验证策略。价差分析、威科夫量价分析和资金动向分别用于相对价格、量价结构与资金数据研究。深度研判用于查看公司财务和股东信息，智能投研可用于继续探索研究问题。',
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
      {heading: '自动同步与重试', paragraphs: [
        '行情源已启用且历史日线已初始化后，服务启动时检查缺失的历史交易日，交易日18:00后自动同步当日数据。数据源故障、风控或限流后按随机递增间隔自动重试，遵守数据源要求的暂停时间。页面顶部显示下次自动同步时间和当前状态，交易日历覆盖不足时显示预计时间。',
        '初始化及缺失数据仍可按需使用手动同步。自动同步默认同步日线。手动发起包含日线的任务后，使用最近一次此类配置的股票范围及非分钟数据类型执行。',
      ]},
      {heading: '扩展因子所需的历史数据', paragraphs: [
        '技术指标需要足够的历史日线；1/3/5/8/10 年价格、PE 与 PB 分位需将日线同步起点提前至研究或回测开始日期之前的相应年限。估值历史由可用行情及当时已披露的财报计算。',
        '最近3年、5年最低 ROE 和静态 PE 依赖连续年报和市值，财务任务会提前同步用于计算年报盈利及权益的历史期。股东数据分位和前10期变化依赖连续报告期的公开记录。同步标的属性可获得当前企业性质快照。',
        '缺失样本不会作为零值参与筛选。查看结果的因子完整数，并按策略所需的日线、财务、股东与元数据范围补充同步。',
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
        '打开多因子选股，在 13 套日线精选模板中选择一项，或从「进阶及专题策略」选择 20 套进阶及 2 套专题模板，查看结果和已评估的股票数量。精选、进阶、专题及自定义策略默认过滤 ST、*ST 和状态未确认的股票。自定义条件中的股票池过滤选项可按需要修改。',
        '点击股票名称后的综合得分，展开评分、因子权重和贡献。点击股票可进一步研究，结果也可导出 CSV。',
      ]},
      {heading: '构建自定义条件', paragraphs: [
        '展开自定义条件，添加条件或子组。AND 要求组内条件全部成立，OR 只要求至少一项成立。数值因子支持固定值、区间以及同类因子比较，例如收盘价大于 MA20。',
        '设置排序因子、方向、返回数量、市场与股票池。添加评分因子及权重，升序表示偏好较小的值，降序表示偏好较大的值。筛选条件决定入围范围，评分用于衡量入围股票。',
      ]},
      {heading: '保存与复用', paragraphs: [
        '运行筛选后使用另存策略，填写名称和描述。也可以在策略库的「精选策略」或「进阶及专题策略」标签页点击模板，或通过自定义条件、自然语言新建策略，确认条件后保存，再次筛选、编辑、复制或回测。一套策略在不同市场阶段的表现可能很不相同，应通过多个区间验证。',
      ]},
      {heading: '条件类型速查', table: {headers: ['类型', '示例'], rows: [
        ['固定数值', 'PE(TTM) > 0'], ['区间', '总市值在 100～500 亿元'],
        ['因子比较', '价格 > MA20；MA20 > MA60'], ['布尔信号', 'MACD 金叉 = 是'],
        ['文本条件', '行业包含 银行'],
      ]}, paragraphs: ['例如在 AND 根组设置换手率 ≥ 2%，再添加包含 MACD 金叉和 KDJ 金叉的 OR 子组，就可以筛选交易较活跃且至少有一种金叉信号的股票。']},
      {heading: '常用组合示例', bullets: [
        '估值与分红：正 PE(TTM) ≤ 15、正 PB ≤ 1.5、股息率 ≥ 3%。',
        '趋势：价格 > MA20、MA20 > MA60、MA60 > MA250，使用三条因子比较条件。',
        '放量突破：价格 > BOLL 上轨、成交量 > 5 日均量、量比 ≥ 1.5。',
      ], paragraphs: ['运行筛选后检查结果中的数据日期、评估总数与评分。估值、股东与长均线因子依赖相应的历史数据覆盖。']},
      {heading: '因子目录与数据单位', paragraphs: ['在条件编辑器中按分类或关键词查找因子。日线策略依据最近可用日线及当时可获得的财务、股东数据计算，请在结果区核对数据日期及评估覆盖。'], table: {headers: ['因子类别', 'Metrix 常用字段与含义'], rows: [
        ['基本信息', '市场、行业、证监会历史行业、概念、企业性质、上市年限、ST；总市值与流通市值以亿元为单位'],
        ['行情与收益', '收盘价、开盘价、最高最低价、涨跌幅、开盘涨幅、振幅、5/10/20/60 日收益'],
        ['估值及财务', 'PE(TTM)、PB、PS(TTM)、PCF(TTM)、股息率；ROE、毛利率、净利率、营收及利润增速、负债率'],
        ['均线', 'MA5/10/20/30/60/90/120/250、EMA5/10/12/20/30/60/90/250；EMA 对较近期价格赋予更多权重'],
        ['技术指标', 'MACD DIF、DEA 与柱值，KDJ 的 K、D、J，RSI6/12/24，BOLL 上中下轨，BIAS6'],
        ['技术信号及形态', 'MACD/KDJ/RSI 金叉死叉及顶底背离、均线多空排列、布林带突破与触及、连续上涨/下跌、阳线/阴线、高位/低位天数'],
        ['成交与流动性', '成交量（股）、成交额（亿元）、换手率（%）、5 日量比、5/10/20 日均量'],
        ['股东数据', '股东户数及前10期变化、连续减少期数、机构持股占流通比、增持家数、十大流通股东合计占比、长期资金增持类别数'],
        ['盘中因子', '同时段量比、尾盘涨幅、量价和趋势评分；在尾盘策略中使用'],
      ]}},
      {heading: '扩展研究指标的含义', table: {headers: ['指标', '解释与获得方式'], rows: [
        ['其他均线与动量', 'MA90、EMA12/30/90/250、EXPMA12/50、MTM(12) 及其6日均线，统一使用复权价格计算，价格类指标换算为当日原始股价口径'],
        ['多周期乖离', 'BIAS12/24 =（收盘价 ÷ 对应周期均线 − 1）× 100%'],
        ['历史分位', '价格、PE、PB、股东户数的 1/3/5/8/10 年相对排名，0～1；越低表示越接近历史低位'],
        ['其他信号与形态', '金叉、死叉、顶底背离及 60 日变体，连续涨跌、缩放量、低位或高位天数，布林带触及及突破，均需明确算法窗口和信号口径'],
        ['其他股东与属性', '选择前1～10期户数变化、5/10/20 日均换手率、企业性质（央企子公司、地方国有企业等公开分类）'],
      ]}, paragraphs: ['这些字段均可以直接用于选股和回测。历史日线分位采用正价格及正PE/PB的有效样本，要求至少180个有效样本/年且起点邻近选定年份，股东户数分位要求至少3个可比报告期/年及覆盖区间起点。企业性质使用同步时点的公开快照，不向更早日期回填。','RSI 金叉以 RSI6 上穿 RSI12 判断，KDJ 以 K 上穿 D 判断，死叉为相反方向。背离使用已确认的价格高低点和指标方向，KDJ/RSI 的常规窗口为30日，60日变体使用60日；MACD 原有底背离使用60日窗口。低位和高位天数分别按最近60日价格范围中的下30%或上30%连续统计，MTM 为12日前价格差。']},
      {heading: '操作条件树与结果列表', steps: [
        '在根条件组选择 AND 或 OR。添加具体条目时依次选因子、比较符、右侧类型和值。数字比较有 ≥、≤、>、<、=、≠ 和区间；文本可用包含，布尔信号可直接选是或否。',
        '使用区间条件时填写下限与上限，保证下限小于或等于上限。比较不同因子时选因子模式，例如价格 > BOLL 中轨、成交量 > 5 日均量、DIF > DEA。链式比较需拆成多条 AND 条件。',
        '可以在 AND 根组中设置市值 ≥ 100 亿元及换手率 ≥ 3%，嵌套 OR 子组选择 MACD 金叉或 KDJ 金叉。若需组合多个独立 OR 组，将它们放在同一个 AND 根组中。当前服务端支持最多 5 层条件树（含根组）及 100 个条件/子组条目。',
        '市场、指定股票列表可限定候选范围；行业和上市年限可以添加到条件树。清空 AND 组可查看所选股票池的未加条件结果，保存策略时仍需至少一项有效条件。',
        '默认按成交额降序取前 100 条，返回数量可配置至 1000。表格默认每页 20 条，可切换页大小。检查代码、名称、行业、价格、涨幅、PE、PB、流通市值、量比、评分及筛选中使用的因子。',
        '保存时填写名称与描述，策略库保存条件、股票池、排序、评分等参数。可从已有策略进入编辑并复查结果，使用复制建立变体，用删除操作清理废弃策略，并导出已返回的股票列表。',
      ]},
      {heading: '四套完整的条件组合示例', table: {headers: ['研究方向', '参数'], rows: [
        ['低估值股息', '0 < PE(TTM) ≤ 15；0 < PB ≤ 1.5；股息率 ≥ 3%；总市值 ≥ 100 亿元'],
        ['多头与金叉', '价格 > MA20 > MA60 > MA250；MACD 金叉 = 是；换手率 ≥ 2%'],
        ['低位背离', '近一年价格分位 ≤ 0.3；OR 子组：MACD、KDJ、RSI 中至少一个底背离'],
        ['上轨放量', '价格 > BOLL 上轨；成交量 > 5 日均量；5 日收益 ≥ 5%；连续阳线 ≥ 3 日'],
      ]}, paragraphs: ['低位背离例可以直接建立 AND 根组和包含 MACD、KDJ、RSI 底背离的 OR 子组。通过「进阶及专题策略」标签页或策略库可以直接载入完整模板。']},
    ],
  },
  'strategy-library': {
    title: '策略库与 AI 自然语言创建策略',
    summary: '管理已保存策略，从模板、自定义条件或自然语言创建可回测的研究策略。',
    sections: [
      {heading: '从模板创建策略', steps: [
        '进入量化分析 → 策略库。在精选策略中选择模板（含尾盘策略），或切换进阶及专题策略选择 20 套进阶研究及两套专题模板。',
        '核对预填的名称、描述和条件，按研究需求调整股票池、筛选条件、排序及评分权重。',
        '点击保存，策略会出现在列表中。',
      ]},
      {heading: '自定义条件与自然语言', steps: [
        '点击新建策略，选择自定义条件或自然语言。手工方式可直接构建 AND/OR 条件树。',
        '自然语言方式需在设置中启用 AI 模型。描述筛选条件、数字单位、排序及返回数量，例如排除 ST、ROE 大于15%、价格高于 MA20、按成交额降序取前10只。',
        '点击 AI 解析条件，检查生成的日线策略名称、描述及条件表单，修改后再保存。解析结果应由使用者核对。',
      ]},
      {heading: '管理及验证策略', paragraphs: [
        '从列表点击名称或编辑进入条件表单，点击复制可创建变体。日线策略可直接跳转至多因子选股，所有已保存策略均可进入回测。删除不再使用的策略前核对名称。使用覆盖充足的历史区间验证结果。',
      ]},
    ],
  },
  'price-spread': {
    title: '价差分析使用指南',
    summary: '对齐两只股票的历史日线，比较价格差、价格比和相对历史水平。',
    sections: [
      {heading: '创建两股对比', steps: [
        '进入价差分析，按股票名称或代码选择不同的股票 A 和 B，也可加载招商银行与平安银行的示例组合。',
        '选择近3月、6月、1年、3年、5年或自定义日期，再选择前复权或不复权。点击开始对比。',
        '两股的统计使用共同交易日。可交换 A、B，修改区间后重新对比。',
      ]},
      {heading: '阅读统计结果', formulas: ['价格差 = A − B（元）', '价格比 = A ÷ B（倍）', 'Z 分数 =（最新值 − 区间均值）÷ 样本标准差'], paragraphs: [
        'Z 分数绝对值超过1为偏离，超过2为显著偏离。样本不足或标准差为0时留空。价差与价格比可随分红、公司经营及市场环境变化，历史偏离仅用于观察相对价格。',
        '图表可缩放并查看各日期价格、价差和价格比，支持 CSV 导出。',
      ]},
      {heading: '核对历史数据与复权口径', paragraphs: [
        '优先读取本地历史日线并按需补充。查看每只股票的实际覆盖起止日期、交易日数量及数据来源。前复权价格归一至最后一个有效共同交易日的收盘价，除权除息事件覆盖不足时使用行情源复权价格，并显示口径提示。',
      ]},
    ],
  },
  wyckoff: {
    title: '威科夫量价分析使用指南',
    summary: '借助复权 K 线、交易区间、成交量和事件观察研究个股价格结构。',
    sections: [
      {heading: '开始量价分析', steps: [
        '进入威科夫量价分析，选择股票和日期范围，点击开始分析。',
        '至少需要101个有效交易日才能判断阶段。检查实际历史覆盖及复权来源，查看支撑、阻力、区间相对位置、前期收益、区间宽度和成交量指标。',
        '缩放复权 K 线与成交量图表，定位事件日，按需要导出事件观察表。',
      ]},
      {heading: '阶段与事件', table: {headers: ['观察项目', '含义'], rows: [
        ['阶段', '吸筹、派发、再吸筹、再派发、阶段未确认或样本不足'],
        ['春天与上冲回落', '下探支撑后回升或上冲阻力后回落'],
        ['强势突破与弱势跌破', '价格向上突破或向下跌破参考区间'],
        ['潜在买卖高潮', '结合价格及成交量特征识别的潜在高潮事件'],
      ]}, paragraphs: ['系统使用当前日前60个交易日高低点建立区间，结合此前40日趋势、近20日上涨与下跌成交量差、区间位置及事件判断阶段。事件则参考前40日高低点和前20日成交量、振幅。价格结构变化时需要重新验证。']},
    ],
  },
  'capital-flows': {
    title: '资金动向与融资融券查询',
    summary: '查看北向成交及历史净买入、市场或个股融资融券数据与变化趋势。',
    sections: [
      {heading: '查询北向资金', steps: [
        '进入资金动向并选择日期范围，点击筛选。留空两融标的时同时查看市场两融数据。',
        '在北向资金切换市场合计、沪市或深市，查看成交额、历史买卖额及净买入。图表和明细支持 CSV 导出。',
        '点击查看披露调整前的历史数据，加载历史观察区间。2024年8月19日起北向日度买卖成交额调整披露，之后的净买入留空；成交额与净买入使用各自的公开口径。',
      ]},
      {heading: '查看融资融券', paragraphs: [
        '两融市场数据可以切换合计、沪市、深市和有披露的北交所。选择具体股票后查询该股的融资余额、融券余额、两融余额、融资买入额、偿还额、净买入及融券余量。金额单位为亿元，融券余量采用股或对应证券交易单位。',
        '融资净买入反映融资买入与偿还差额。市场汇总与个股明细结合日期和实际覆盖解读。缺失值保留为空，查询失败时可以重试。',
      ]},
    ],
  },
  backtest: {
    title: '策略回测与结果解读',
    summary: '设置回测区间、调仓频率和交易成本，比较净值、回撤和交易明细。',
    sections: [
      {heading: '创建回测任务', steps: [
        '从精选（包括尾盘策略）、进阶及专题策略或已保存的自定义策略中选择，检查历史数据覆盖范围。',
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
    summary: '追踪知名投资者（大佬持仓），查询十大流通股东、观察增减持榜单，按股东类型与持仓变化筛选。',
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
      {heading: '知名投资者持仓字段', table: {headers: ['字段', '阅读方法'], rows: [
        ['持股数量', '结合上一报告期核对持股增减'],
        ['持仓市值', '受股价与持股数量共同影响'],
        ['占流通比', '观察该笔持仓相对流通盘的规模'],
        ['持仓趋势', '比较报告期内披露的股票与行业分布'],
      ]}, paragraphs: ['公开前十大流通股东记录只能呈现投资者被披露的部分持仓，实际组合、成交成本和全部交易时间需要额外资料核实。']},
      {heading: '三个入口与数据口径', table: {headers: ['入口', '研究用途'], rows: [
        ['持仓查询', '按报告期查看特定股东持有哪些股票，搜索股东名称、已保存别名、股票名称或代码'],
        ['聪明钱动向', '从增持、新进、减持、国家队及多人同步增持榜单找候选'],
        ['高级筛选', '按股东类别、变动、行业、持仓规模和股东数量组合筛选'],
      ]}, paragraphs: ['数据基于 A 股上市公司前十大流通股东披露记录，常用季末为 3 月 31 日、6 月 30 日、9 月 30 日、12 月 31 日。实际披露通常间隔数周至数月。股东类别包括自然人、私募、公募基金、国家队、外资、保险、其他机构与其他类型。可按葛卫东、赵建平、冯柳等个人、高毅或景林等私募机构，以及社保、汇金、UBS、香港中央结算等名称搜索。实际结果以报告期同步数据为准。披露持仓可以提供专业资金的研究方向，但仅覆盖公开名单。']},
      {heading: '查询列表与报告期明细', table: {headers: ['字段', '阅读方法'], rows: [
        ['持仓股票数、持仓市值', '统计所选期披露范围内的股票数量及持仓市值合计；市值会因股价变动'],
        ['报告期与公告日', '区分持仓统计时点和市场可获知该信息的日期'],
        ['持股数量与占流通比', '原始股数及其相对流通盘的比例，可统一换算为万股'],
        ['行业与股东排名', '可结合个股所属行业、公告中的前十名次分析偏好与集中度'],
        ['环比变动、增减持', '在可比披露之间比较持股数量，核对新进、增持、减持、不变、退出和未知'],
        ['持仓趋势', '查看各报告期市值；必要时按行业汇总披露持股，区分价格和持股量造成的变化'],
      ]}},
      {heading: '榜单指标与进一步的研究场景', table: {headers: ['榜单/场景', '使用方法'], rows: [
        ['增持榜、新进榜', '检查增加持仓和新进入披露名单的股东家数与披露持仓市值'],
        ['减持榜', '观察减持或退出名单的股东家数，结合公告判断实际交易'],
        ['国家队', '观察社保、汇金等类别在所选报告期的持仓股票及合计市值'],
        ['个人或机构同步增持', '查看至少 2 家同类别股东新进或增持的股票，留意占比及披露时间'],
        ['价值排序与个人跟踪', '查看持仓市值、个人投资者持股数量与公告后20日事件胜率排行，可切换历史事件战绩计算'],
      ]}, paragraphs: ['增持、减持和国家队榜单使用估算变动金额或持仓市值排序，个人与机构抱团榜按相关股东数量排序。若要估计增加的持仓金额，可在股数及价格口径一致时，用增持股数乘同一估值时点的股价；新进数量仅代表最新披露持股，上一期可能已经持有。综合增持金额、人数与名单再研究候选。']},
      {heading: '高级筛选与导出', steps: [
        '选择报告期，再多选股东类别、变动状态及行业。配置占流通比、持仓市值及总市值的上下限（亿元），设置最少股东家数和连续户数减少期数。',
        '点击增持榜、减持榜、新进共振、个人抱团或国家队重仓快捷条件，便可设置对应类别、变动和排序。',
        '查看股票、行业、股东家数、占流通比、持仓市值、增持与减持家数及股东名称。点击股票进入深度研判，使用导出按钮下载当前筛选结果 CSV，便于后续分析。',
        '可直接设置总市值 50～200 亿元及股东户数连续减少期数，并按增持数、持仓市值、估算变动市值或持股占比等指标排序。',
      ]},
      {heading: '估算成本、持仓收益与历史事件', formulas: [
        '持仓估值 = 披露的持股数 × 对应估值日股价',
        'VWAP = 期间成交金额 ÷ 期间成交股数（统一单位）',
        '估算浮盈率 =（估值日股价 ÷ 估算成本 − 1）× 100%',
        '事件胜率 = 正收益事件数 ÷ 有效事件样本数 × 100%',
      ], paragraphs: [
        '持仓详情按报告期切换，展示股东排名、行业、持股数量环比、报告期 VWAP、基于可比加减仓记录的估算成本、最新价格及估算浮盈。缺少历史建仓成本时仍可展示当期 VWAP，完整持仓成本及浮盈留空。整体估算浮盈率根据具备成本估计的持仓计算，并展示成本覆盖股票数和行业分布。',
        'Metrix 对新进和增持事件按公告后下一有效交易日开盘的假设计算20、60个交易日和1/3/6/12个月（到期后的首个有效交易日收盘）复权收益，并逐周期显示有效样本、胜率、平均与最佳最差收益。缺少行情或还未达到对应持有期时留空。',
        '首次出现在前十称为新进，股数增加为增持，股数减少为减持，离开榜单为退出，数量一致为不变；同期无可比记录时可能标记未知。连续多期同方向变化更值得复核。通过详情的关注及别名功能可快速返回相关投资者，关注数据滞后及回测样本质量。',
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
        '综合评分包括量价配合、趋势、尾盘强度和放量程度四个维度。默认权重分别为 30、25、25、20，可在策略设置中调整。还可限制尾盘30分钟涨幅及最新价相对分时均价的溢价，限制留空时不生效。',
        '大盘趋势使用沪深300截至上一交易日收盘的5日涨跌幅。市场情绪比较选股时点全市场上涨股票占比与上一交易日收盘的上涨股票占比。启用过滤条件后，未通过的交易日不产生选股。',
      ]},
      {heading: '运行与查看结果', steps: [
        '准备当日及前 5 个交易日的分钟行情。打开尾盘选股，展开配置，选择沪深北全部 A 股或沪深全部 A 股，调整条件与权重并保存。选股和历史胜率使用相同的股票范围。',
        '启用后服务在交易日 14:30 起每分钟筛选，收盘确认并归档。也可手动运行。',
        '选择日期、时间或前后交易日查看结果，检查数据覆盖，展开分时图和评分明细。',
        '收盘历史胜率使用当日日线计算市场情绪。盘中历史回测需要覆盖整个股票范围的同时点分钟行情；市场数据无法确定时，该交易日标记为数据不完整。',
      ]},
      {heading: '验证信号', paragraphs: [
        '后续表现显示次日、3 日和 5 日收益，尚未到达对应日期或缺少数据时留空。可进入策略回测验证尾盘策略，留意分钟覆盖、交易成本和实际成交约束。',
        '点击「历史胜率」，服务按当前保存策略逐日回溯近一年 15:00 收盘选股，自动补齐候选股票当日及前5个交易日分钟数据。两张表分别统计买入全部入选股票与仅买入最高分股票，展示近1、3、6、12个月的 T+1、T+3、T+5 上涨概率、平均复权收益和有效样本数。按选股日收盘价买入，若未提前退出则按对应日期收盘价计收益。可设置收盘确认的止盈和止损规则，买入后的首个交易日起判断，触发后按下一可卖交易日开盘价退出。收益未扣费用，正收益计作上涨。候选数据不完整的交易日被排除，未到期收益留空。可检查补齐进度、覆盖及重试状态，参数变更后重新计算。',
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
      {heading: '估值与版本复盘', paragraphs: [
        '展开情景估值，调整增长、利润率和倍数。默认在本地计算，勾选纳入研判后，生成时会将本次假设与测算一并提交模型。',
        '五维研判区分趋势、质量、估值、风险和研究优先级，独立展示证据置信度。跟踪条件按到期报告期与去年同期核验。相同报告期优先显示变化，可展开完整研判。模型耗时和用量包括自动重试。',
        '每次成功生成都会建立新版本。切换研判历史，查看当时的财务快照和结论。在跟踪清单中记录验证结果，备注不会发给模型。',
        '基于本版报告追问会发送该版证据、问题和最近五轮对话。若需了解新披露，请返回最新版本、更新数据并重新生成。',
      ]},
      {heading: '生成与复查报告', paragraphs: [
        '财报分析无需模型。切换累计、单季度或滚动十二个月，展开异常查看触发值，在底部核对报表来源。在经营增长、盈利质量和资本回报中查看变动归因。解读最新财报始终以最新一期为准。',
        '在 AI 研判中选择综合、价值、成长或风险视角。更新数据只刷新资料，点击生成才会调用已启用的模型。展开章节依据，查看行业指标、公告正文节选及定期报告摘录。研报仅提供标题。主要数据按口径自动填入。综合视角会复核与财务证据明显相悖的初判。初稿纠错和独立复核各最多追加一次请求。重点研究可同时伴随高风险，待复核报告不计入已确认的重点研究。按跟踪项所列基线、方向和报告期复核。',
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
    title: '如何使用智能投研',
    summary: '配置兼容模型，围绕股票和研究问题提问，管理历史会话及生成结果。',
    sections: [
      {heading: '开始 AI 研究', steps: [
        '在设置 → AI 模型中添加并启用模型，确认行情数据可用。',
        '打开智能投研，输入股票名称或代码和明确的问题，例如分析某公司最近 20 个交易日的走势。',
        '单次最多对比 4 只沪深 A 股。可以追问“再比较两家的现金流”或“改成近三年”，也可指定“前者”或“后者”。',
        '在行情卡片下切换区间涨跌幅、收盘价和日 K 线。拖动底部滑块查看局部走势，点击对比表中的蓝色指标可切换图表。',
        '点击回答中的编号，核对对应标的、数据日期和指标。数据依据保留本轮快照，重新生成会重新取数。',
        '从行情工作台、深度研判、选股结果、回测详情或持仓列表点击“智能投研”，检查草稿和附带数据后发送。选股和回测使用页面快照，持仓按当前列表最多取前 60 条，发送前需确认。',
        '点击推荐追问可编辑下一条问题。点击“保存研究”保留问题、回答、图表及数据依据。删除会话后，仍可在“已存研究”中查看和单独删除快照。',
        '输入股票名或代码片段，使用方向键和回车补全。现价、涨跌幅和市盈率等简单查询直接展示数据。复杂问题分批显示图表。',
        '用章节导航或全屏阅读查看长回答，点击“复制片段”选择结论、段落或表格。遇到待核对的数值时，请查看对应编号的原始数据。',
        '按标题搜索会话和已存研究。通过会话菜单置顶或重命名。编辑旧问题会沿用原提问之前的上下文，并保留已有回答。',
      ]},
      {heading: '选股、回测和持续跟踪', steps: [
        '同步量化数据后，输入“筛选市盈率在 0 到 20 倍、ROE 高于 15% 的股票，按 ROE 降序取前 10 只”。也可以点输入框的“多因子选股”，直接描述日线条件。',
        '展开条件核对模型解析结果，点击“调整条件”重新筛选，或将策略存入策略库。智能投研展示并跟踪按策略排序的前 100 只以内，按策略的数量上限进一步缩小。',
        '点击“策略回测”，核对日期、基准、持仓限制及费用后点击“开始回测”。核对实际覆盖日期，再查看详情或点击“解读回测”。',
        '保存研究后，在“已存研究”打开选股或带指标的研究，点击“开启跟踪”。服务运行时，每个交易日北京时间 16 点后检查一次，对照保存时的名单或指标。可手动检查、暂停，保留最近 20 次记录。跟踪不调用模型，不接入持仓，选股使用本地最新同步的数据。',
      ]},
      {heading: '让问题更具体', paragraphs: [
        '说明研究标的、时间范围和希望比较的指标，例如近三年营收增长、ROE 与经营现金流。要求模型指出所用数据和计算依据，再核对原始数据。',
        '相关市场与持仓上下文可能随问题发送给模型服务，请使用可信服务。',
      ]},
    ],
  },
  'stock-selection': {
    title: '新手选股与研究流程',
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
      {heading: '选股风格与常用指标', table: {headers: ['风格', '常用因子'], rows: [
        ['价值', 'PE、PB、ROE'], ['成长', '营收同比、净利润同比'], ['股息', '股息率、分红稳定性'],
        ['趋势', '均线、MACD、区间涨幅'], ['机构跟踪', '股东户数变化、增持股东家数'],
      ]}, paragraphs: ['以价值与质量为例，可用 PE(TTM) 在 0.1～25、ROE ≥ 10%、总市值 ≥ 100 亿元初筛，再按行业深入研究。']},
      {heading: '研究复核清单', bullets: [
        '能够解释每个筛选条件的含义及数据口径。',
        '检查行业竞争、历年估值和盈利质量、负债与现金流。',
        '评估组合行业及单只股票的集中度，明确仓位规则、交易假设与可承受的损失。',
        '用研究记录和不同历史区间复核规则。',
      ]},
      {heading: '避免三种常见的选股错误', bullets: [
        '听到传闻或看到财经博主观点时，先研究信息来源和公告时点，并核对市场是否已反映该消息。',
        '热点概念或连续涨停股可能已经大幅波动，研究价格位置、流动性和退出规则后再作决定。',
        '股票名称或每股价格无法衡量估值。用盈利、净资产、成长、价格趋势和风险建立可解释的判断。',
      ], paragraphs: ['入门时可先研究价值加分红的组合。PE 衡量价格相对于年度盈利的倍数，需比较同业及历史分位。PB 衡量价格相对于每股净资产的倍数，低于 1 称为破净，分析银行等重资产企业时尤其有用。ROE 衡量股东权益的盈利效率，12% 和 20% 可作为较强回报的参考阈值，重点检查多年稳定性。再按研究期限尝试成长、趋势或机构持仓方向。']},
      {heading: '从初选池到公司研究', steps: [
        '例如在全市场设置 0 < PE(TTM) < 25、ROE ≥ 10%、总市值 ≥ 100 亿元，可选股息率 ≥ 2%。可将 20～50 只候选作为便于人工研究的规模目标，实际数量由数据与条件决定。',
        '逐一核对行业长期需求、竞争空间与公司经营能力。查看至少三年 ROE 的稳定性、扣非净利润、负债率、经营现金流是否为正。一般非金融企业负债率高于 60% 时需进一步检查。',
        '查看 PE、PB 历史分位。例如同为 20 倍 PE，处于自身历史第 10 百分位或第 90 百分位意味着估值在历史中的位置不同。再结合同行及盈利预期决定研究优先级。',
        '从初选池逐步形成约 5～10 只深入研究的候选。利用股东数据考察筹码集中情况，并进入量化分析 → 威科夫量价分析，结合复权 K 线、成交量、支撑阻力和事件记录研究吸筹、派发、再吸筹或再派发特征。',
      ]},
      {heading: '组合仓位与风险计划', table: {headers: ['研究项目', '示例规则'], rows: [
        ['分散', '模拟组合持有 5～10 只不同行业的股票，单只资金占比上限如 20%，并检查行业及风格集中度'],
        ['分批', '将目标仓位分 2～3 次建立，例如初始 1/3；若价格下降 10%，先复核基本面及风险目标后再决定是否调整'],
        ['退出', '预先设置退出规则。可测试 10%～15% 的价格止损或其他适合策略的风险约束，考虑跳空、跌停与成交成本'],
      ]}, paragraphs: ['将规则作为回测或模拟研究参数，检查最大回撤、资金使用和执行可行性。记录行业前景、PE/PB 分位、连续三年 ROE、负债及现金流、单只与组合仓位、退出触发条件和执行计划。']},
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
  ...enTopics,
  'main-player-intent': enMainPlayerIntent,
  'getting-started': {
    title: 'Get started with Metrix',
    summary: 'Configure quotes and AI models, sync your first datasets, and start researching A-shares.',
    sections: [
      {heading: 'Initial configuration', steps: [
        'Open Settings → Market data. Add your THS Fuyao API key, enable the provider and save.',
        'Check that the instrument list has synced. Open the Market Workbench and search for a stock code or company name.',
        'To use Smart Research, AI filing interpretation or AI Research, enable a model compatible with OpenAI Chat Completions or Anthropic Messages in AI model settings.',
        'Before quantitative research, open Quant data management, sync the necessary history, and check coverage.',
      ]},
      {heading: 'Choose a research tool', paragraphs: [
        'Use Market Workbench and Sector Rotation to explore the market. Narrow your universe with Factor Screening, save research rules in the Strategy library and validate them with Backtesting. Price spread analysis, Wyckoff price-volume analysis and Capital flows help you study relative prices, price structures and fund data. Use Deep Research for fundamentals and Smart Research to explore follow-up questions.',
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
      {heading: 'Automatic synchronization and retries', paragraphs: [
        'With an enabled market source and initialized daily prices, the service checks missing trading dates on startup and syncs after 18:00 on trading days. Source failures, restrictions and rate limits trigger automatic retries with randomized backoff, respecting provider cooldowns. The next run and status appear at the top of the page, with estimated timing if calendar coverage is incomplete.',
        'Use manual synchronization for initialization and additional missing datasets. Automatic synchronization defaults to daily prices. After a manual run that includes daily prices, automatic runs use that latest instrument scope and non-minute datasets.',
      ]},
      {heading: 'History required by extended factors', paragraphs: [
        'Technical indicators need enough daily prices. For 1/3/5/8/10-year price, PE and PB percentiles, synchronize daily history starting that many years before the evaluation or backtest start. Valuation history uses available prices and financial statements released at the time.',
        'Three- and five-year minimum ROE and annual PE depend on consecutive annual reports and market capitalization. Financial synchronization includes historical periods used to calculate annual earnings and equity. Shareholder percentiles and ten prior changes use consecutive public reporting observations. Metadata synchronization provides current company ownership snapshots.',
        'Missing observations remain unavailable in screening. Check factor completeness and sync the prices, financials, shareholder records and metadata needed by the strategy.',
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
        'Open Factor Screening and select one of 13 featured daily templates or 20 advanced and two specialized templates under Advanced & specialized strategies. Review the results and number of stocks evaluated. Featured, advanced, specialized and custom strategies exclude ST, *ST and stocks with unverified risk status by default. Adjust the stock universe filter in custom conditions if needed.',
        'Select the aggregate score next to a stock name to inspect scores, weights and contributions. Open a stock for further research or export the results as CSV.',
      ]},
      {heading: 'Build custom conditions', paragraphs: [
        'Expand custom conditions and add clauses or subgroups. AND requires every condition in a group to match. OR requires at least one. Numeric factors support fixed values, ranges and comparisons with another factor of the same kind, such as close > MA20.',
        'Set the sort factor, direction, result limit, exchanges and stock universe. Add scoring factors and weights. Ascending prefers smaller values and descending prefers larger values. Conditions determine eligibility while scores evaluate qualifying stocks.',
      ]},
      {heading: 'Save and reuse', paragraphs: [
        'Use Save as strategy and enter a name and description after screening. In Strategy library, select a template from the Featured strategies or Advanced & specialized strategies tab, or create a strategy using custom conditions or natural language. Review and save it, then screen, edit, copy or backtest it. Test across multiple periods as performance may vary by market regime.',
      ]},
      {heading: 'Condition types', table: {headers: ['Type', 'Example'], rows: [
        ['Fixed number', 'PE (TTM) > 0'], ['Range', 'Market cap between CNY 10bn and 50bn'],
        ['Factor comparison', 'Price > MA20, MA20 > MA60'], ['Boolean signal', 'MACD bullish cross = yes'],
        ['Text condition', 'Industry contains banks'],
      ]}, paragraphs: ['For example, add turnover ≥ 2% to an AND root group, then add an OR subgroup with MACD and KDJ bullish crosses. This finds active stocks with at least one bullish cross.']},
      {heading: 'Example factor combinations', bullets: [
        'Valuation and dividends: positive PE (TTM) ≤ 15, positive PB ≤ 1.5, dividend yield ≥ 3%.',
        'Trend: price > MA20, MA20 > MA60, MA60 > MA250, using three factor comparisons.',
        'Volume breakout: price > BOLL upper, volume > 5-day average, volume ratio ≥ 1.5.',
      ], paragraphs: ['Check the data date, number of stocks evaluated and scores after screening. Valuation, ownership and long-average factors need appropriate historical data.']},
      {heading: 'Factor catalog and data units', paragraphs: ['Search factor categories or keywords in the editor. Daily screening uses the latest available daily data and financial and ownership records available at that time. Check the data date and evaluation coverage in the results.'], table: {headers: ['Category', 'Common Metrix fields and meaning'], rows: [
        ['Basic attributes', 'Exchange, industry, historical CSRC industry, concept, ownership nature, listing age, ST, market cap and float cap in CNY 100m'],
        ['Prices and returns', 'Close, open, high, low, daily change, opening gap, amplitude, 5/10/20/60-day returns'],
        ['Valuation and financials', 'PE (TTM), PB, PS (TTM), PCF (TTM), yield; ROE, gross and net margins, revenue and profit growth, debt ratio'],
        ['Moving averages', 'MA5/10/20/30/60/90/120/250, EMA5/10/12/20/30/60/90/250; EMAs place more weight on recent prices'],
        ['Technical indicators', 'MACD DIF, DEA and histogram, KDJ K/D/J, RSI6/12/24, BOLL bands, BIAS6'],
        ['Signals and patterns', 'MACD/KDJ/RSI bullish and bearish crosses and divergences, bullish and bearish MA alignment, Bollinger breakouts and touches, rising/falling sessions, candle streaks and days at highs/lows'],
        ['Activity and liquidity', 'Volume (shares), traded value (CNY 100m), turnover (%), 5-day relative volume, 5/10/20-day average volume'],
        ['Ownership', 'Shareholder count and ten prior changes, consecutive declines, institutional float ownership, increasing holders, top-ten float share and long-term investor categories increasing'],
        ['Intraday', 'Same-time volume ratio, last 30-minute return, price-volume and trend scores for closing strategies'],
      ]}},
      {heading: 'Extended research indicators', table: {headers: ['Indicator', 'Meaning and calculation'], rows: [
        ['Other averages and momentum', 'MA90, EMA12/30/90/250, EXPMA12/50, MTM(12) and its 6-session average use adjusted series, with price-scale indicators normalized to the current raw price'],
        ['Multi-period deviations', 'BIAS12/24 = (close ÷ the corresponding moving average − 1) × 100%'],
        ['Historical percentiles', 'Relative ranks of prices, PE, PB and shareholder counts over 1/3/5/8/10 years, from 0 to 1; lower means closer to a historical low'],
        ['Other signals and patterns', 'Bullish and bearish crosses, divergences and 60-day variants, rising/falling, expanding/contracting volume or days near highs/lows, Bollinger touches and breakouts; define the signal and observation window'],
        ['Other ownership and attributes', 'Select the ten prior count changes, 5/10/20-day average turnover and published ownership categories such as central or local state-owned companies'],
      ]}, paragraphs: ['These fields support screening and backtests. Daily historical percentiles use positive prices and positive PE/PB, requiring at least 180 valid observations per year and coverage near the window start. Shareholder percentiles require at least three comparable reporting observations per year and coverage of the window start. Ownership nature uses synchronized snapshots and is not backfilled before their observation date.','RSI crosses use RSI6 and RSI12, KDJ crosses use K and D. Divergences compare confirmed price pivots and indicator direction. Standard KDJ/RSI divergence uses a 30-session window and the 60-session variant uses 60. The existing MACD bullish-divergence factor uses a 60-session window. Days near lows and highs count consecutive closes in the lower or upper 30% of a rolling 60-session range. MTM measures the price change from 12 sessions earlier.']},
      {heading: 'Operate the condition tree and results', steps: [
        'Choose AND or OR for the root group. For each clause select a factor, operator, right-hand type and value. Numeric operators include ≥, ≤, >, <, =, ≠ and range; text can use contains and Boolean signals can use yes or no.',
        'For a range, enter the lower bound followed by the upper bound. Use factor mode for price > BOLL middle, volume > 5-day average or DIF > DEA. Split chained comparisons into separate AND clauses.',
        'For example, set market cap ≥ CNY 10bn and turnover ≥ 3% in an AND root, then add an OR subgroup for MACD or KDJ bullish crosses. Place independent OR groups within a shared AND root. The server supports a tree depth of five including the root and 100 condition/subgroup entries.',
        'Limit the universe by exchange or stock codes, and put industry and listing age in the condition tree. An empty AND group matches the selected universe; saving requires at least one complete condition.',
        'Default sorting is traded value descending with the first 100 results, configurable up to 1,000. The table starts at 20 rows per page and supports page-size changes. Check code, name, industry, price, change, PE, PB, float cap, volume ratio, score and any factors used by the screen.',
        'Enter a name and description when saving. Strategy library preserves conditions, universe, sort and scoring settings. Edit saved rules, duplicate them to test variations, delete obsolete strategies and export the returned stocks.',
      ]},
      {heading: 'Four complete conditions to research', table: {headers: ['Research idea', 'Parameters'], rows: [
        ['Low valuation and dividends', '0 < PE (TTM) ≤ 15, 0 < PB ≤ 1.5, yield ≥ 3%, market cap ≥ CNY 10bn'],
        ['Trend and bullish cross', 'Price > MA20 > MA60 > MA250, MACD bullish cross = yes, turnover ≥ 2%'],
        ['Low-price divergence', '1-year price percentile ≤ 0.3; OR subgroup: a bullish divergence in MACD, KDJ or RSI'],
        ['Upper band and volume', 'Price > BOLL upper, volume > 5-day average, 5-day return ≥ 5%, bullish candles ≥ 3 days'],
      ]}, paragraphs: ['For low-price divergence, configure an AND root with a price-percentile condition and a nested OR group containing MACD, KDJ and RSI bullish divergences. Load complete templates from the Advanced & specialized strategies tab or Strategy Library.']},
    ],
  },
  'strategy-library': {
    title: 'Strategy library and AI-assisted strategy creation',
    summary: 'Manage saved strategies and build testable rules from templates, custom conditions or natural language.',
    sections: [
      {heading: 'Create from a template', steps: [
        'Open Quant Analysis → Strategy library. Pick a featured strategy (including closing selection) or switch to Advanced & specialized strategies for 20 advanced and two specialized templates.',
        'Review the prefilled name, description and rules. Adjust the universe, screening conditions, sorting and scoring weights to fit your research.',
        'Select Save to add the strategy to your list.',
      ]},
      {heading: 'Custom rules and natural language', steps: [
        'Select New strategy and choose Custom conditions or Natural language. The custom form lets you build AND/OR condition groups directly.',
        'For natural language, enable an AI model in Settings. Describe the conditions, units, sort order and result limit, for example exclude ST, ROE above 15%, price above MA20, top 10 by turnover.',
        'Parse the conditions with AI, review the generated daily strategy name, description and form, edit as needed, then save.',
      ]},
      {heading: 'Manage and validate strategies', paragraphs: [
        'Open a saved name or choose Edit to change rules, or Copy to create a variant. Daily strategies can open directly in Factor Screening. All saved strategies can open in Backtesting. Check the name before deleting an unused strategy. Validate results across adequately covered historical periods.',
      ]},
    ],
  },
  'price-spread': {
    title: 'Price spread analysis guide',
    summary: 'Align two stocks’ historical prices to compare price differences, ratios and deviations from history.',
    sections: [
      {heading: 'Set up a comparison', steps: [
        'Open Price spread analysis. Select two different A-share stocks by name or code, or load the China Merchants Bank / Ping An Bank example.',
        'Choose 3 or 6 months, 1, 3 or 5 years, or custom dates and select forward-adjusted or unadjusted prices. Start the comparison.',
        'Statistics use shared trading sessions. Swap A and B or change the dates and run the comparison again.',
      ]},
      {heading: 'Read the statistics', formulas: ['Price spread = A − B (CNY)', 'Price ratio = A ÷ B (times)', 'Z-score = (latest value − period mean) ÷ sample standard deviation'], paragraphs: [
        'Absolute Z-scores above 1 indicate a deviation and above 2 a significant deviation. Insufficient samples or zero standard deviation leave Z-score blank. Dividends, company performance and market conditions can change relative prices over time.',
        'Zoom the charts to inspect individual dates, prices, spreads and ratios, or export the rows as CSV.',
      ]},
      {heading: 'Check history and adjustment basis', paragraphs: [
        'Metrix uses locally stored prices first and supplements history as needed. Review the actual start and end date, session count and sources for each stock. Forward-adjusted prices are normalized to the last shared session close. If corporate action coverage is incomplete, the page identifies the use of provider-adjusted prices.',
      ]},
    ],
  },
  wyckoff: {
    title: 'Wyckoff price-volume analysis guide',
    summary: 'Study stock price structures through adjusted candles, trading ranges, volume and observed events.',
    sections: [
      {heading: 'Analyze price and volume', steps: [
        'Open Wyckoff price-volume analysis and select a stock and dates. Start the analysis.',
        'Stage classification needs at least 101 valid sessions. Check actual historical coverage and adjustment basis, then review support, resistance, relative range position, prior return, range width and volume metrics.',
        'Zoom the adjusted candle and volume chart to inspect event dates and export event observations as CSV.',
      ]},
      {heading: 'Stages and events', table: {headers: ['Observation', 'Meaning'], rows: [
        ['Stage', 'Accumulation, distribution, reaccumulation, redistribution, undetermined or insufficient sample'],
        ['Spring and upthrust', 'A move below support that recovers, or a move above resistance that falls back'],
        ['Strength and weakness', 'An upward or downward break of the reference range'],
        ['Potential buying and selling climaxes', 'Possible climax events identified from price and volume characteristics'],
      ]}, paragraphs: ['The stage uses the previous 60 trading sessions to establish a range and examines the preceding 40-session trend, the difference between volume on rising and falling days over the last 20 sessions, range position and events. Events use the preceding 40-session extremes and 20-session volume and range. Reassess the observations when price structures change.']},
    ],
  },
  'capital-flows': {
    title: 'Capital flows and margin trading guide',
    summary: 'Explore northbound turnover and historical net buying alongside market and stock-level margin data.',
    sections: [
      {heading: 'Query northbound flows', steps: [
        'Open Capital flows, select dates and run the query. Leave the margin instrument blank to see market-wide margin data as well.',
        'Switch between market total, Shanghai and Shenzhen for northbound turnover, historical buying and selling, and net buying. Export the data as CSV.',
        'Use the historical-data shortcut to review earlier disclosures. Northbound daily buy and sell disclosures changed on August 19, 2024. Later net buying is blank. Turnover and net buying use distinct published measures.',
      ]},
      {heading: 'Review margin trading', paragraphs: [
        'Switch market margin data between the total, Shanghai, Shenzhen and disclosed Beijing Exchange data. Select a stock to inspect its financing balance, securities lending balance, combined balance, financing purchases and repayments, net financing purchases and securities outstanding. Amounts are in CNY 100m, and securities outstanding use shares or the applicable trading unit.',
        'Net financing purchases represent purchases less repayments. Read totals and individual stocks in the context of dates and coverage. Missing values remain blank. Retry if a query fails.',
      ]},
    ],
  },
  backtest: {
    title: 'Backtesting and interpreting results',
    summary: 'Set dates, rebalancing frequency and transaction costs, and compare equity, drawdown and trades.',
    sections: [
      {heading: 'Create a backtest', steps: [
        'Choose a featured strategy (including closing selection), an advanced or specialized template, or a saved custom strategy, and check historical coverage.',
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
    summary: 'Track well-known investors, search the top ten free-float shareholders, explore change rankings and filter by holder type.',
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
      {heading: 'Read disclosed position fields', table: {headers: ['Field', 'Interpretation'], rows: [
        ['Shares held', 'Compare with the previous reporting period'],
        ['Position value', 'Changes with both prices and shares held'],
        ['Float ownership ratio', 'Measures position size relative to the tradable float'],
        ['Holding history', 'Compare disclosed stocks and sector distributions across periods'],
      ]}, paragraphs: ['Public top-ten floating shareholder records reveal only disclosed positions. Actual portfolio composition, execution prices and all trading dates require additional information.']},
      {heading: 'Three views and reporting scope', table: {headers: ['View', 'Research use'], rows: [
        ['Holder lookup', 'Review a given holder’s shares by reporting period, searching name, saved alias, stock name or code'],
        ['Smart Money', 'Find candidates among additions, new entries, reductions, national funds and coordinated increases'],
        ['Advanced screening', 'Combine holder type, change status, sector, position scale and count'],
      ]}, paragraphs: ['Data comes from disclosed top-ten floating shareholders of A-share companies. Common quarter-ends are March 31, June 30, September 30 and December 31. Disclosures may arrive weeks or months later. Available types include individuals, private funds, public funds, national funds, foreign investors, insurers, other institutions and others. Try searching for individuals such as Ge Weidong, Zhao Jianping or Feng Liu, private investment firms such as Gaoyi or Greenwoods, or social security funds, Central Huijin, UBS and Hong Kong Securities Clearing, subject to synchronized records. Disclosed positions can provide research leads from professional investors within the reporting scope.']},
      {heading: 'Read holder lists and period-level details', table: {headers: ['Field', 'Interpretation'], rows: [
        ['Position count and value', 'Number of disclosed stocks and their aggregate position value for the selected period; sensitive to price changes'],
        ['Period and disclosure date', 'Distinguish the position measurement date from when the information becomes available'],
        ['Shares and float percentage', 'Share count and ownership relative to the float; convert to ten-thousand-share units if useful'],
        ['Industry and holder ranking', 'Review the stock’s industry and ranking in filings to understand preference and concentration'],
        ['Period changes', 'Compare shares across disclosures; examine new, increased, reduced, unchanged, exited and unknown records'],
        ['Holding trend', 'Review value across periods and optionally aggregate by industry to distinguish price and position movements'],
      ]}},
      {heading: 'Rankings and extended research scenarios', table: {headers: ['Ranking or scenario', 'How to use it'], rows: [
        ['Increases and new entries', 'Check the count of new or increasing holders and disclosed position values'],
        ['Reductions', 'Review decreasing or exiting holders and check filings for actual trades'],
        ['National funds', 'Review reported positions and aggregate values for social security funds, Huijin and related funds'],
        ['Coordinated individual or institutional additions', 'Inspect stocks with two or more new or increasing holders of the relevant group, their percentages and disclosure timing'],
        ['Value ranking and investor tracking', 'Review rankings by disclosed position value, individual stock count and historical 20-session win rate. Enable event performance calculation when needed'],
      ]}, paragraphs: ['Additions, reductions and national-fund rankings sort by estimated changes in value or position value. Individual and institutional clustering use relevant holder counts. To estimate changes in value, multiply the incremental shares by a common valuation-date price with comparable share units. A new top-ten entry may already have owned shares in the preceding period. Review the estimated addition, count and names together.']},
      {heading: 'Advanced screening and export', steps: [
        'Choose a period, multiple holder types, change statuses and industries. Set bounds on float ownership, position value, market cap (CNY 100m), holder count and consecutive count declines.',
        'Apply the additions, reductions, multiple new entries, individual clustering or national funds presets to configure holder type, changes and sorting.',
        'Review stock, industry, holder count, float percentage, position value, counts of increases and reductions, and holder names. Open the stock in Deep Research and export the current results to CSV for further analysis.',
        'Directly set constraints such as market cap CNY 5–20bn and consecutive count declines. Sort by count, holdings value, estimated changes or float ownership.',
      ]},
      {heading: 'Estimated costs, unrealized gains and historical events', formulas: [
        'Position valuation = disclosed shares × valuation-date stock price',
        'VWAP = period traded value ÷ period traded shares (consistent units)',
        'Estimated unrealized return = (valuation-date price ÷ estimated cost − 1) × 100%',
        'Event win rate = positive-return events ÷ valid event sample count × 100%',
      ], paragraphs: [
        'Switch reporting periods in holder details to view industry, rank, share count changes, reporting-period VWAP, estimated costs from comparable position changes, latest prices and estimated returns. When the initial cost basis is unknown, the period VWAP can still be displayed while full-position cost and return remain blank. Portfolio return uses positions with estimable costs, with the coverage count and industry distribution displayed.',
        'Metrix calculates adjusted returns for new and increased positions from the next valid trading session open after disclosure, over 20 and 60 sessions and 1, 3, 6 or 12 calendar months (first valid closing price on or after the target date). It reports valid samples, win rates, mean and best/worst returns for each horizon, leaving incomplete observations blank.',
        'A new entry is a newly listed top-ten position, an increase or decrease changes disclosed shares, an exit leaves the list, unchanged keeps the same count, and unknown may lack comparable prior data. Same-direction changes across several periods warrant review. Follow and alias controls in holder details provide quick access; consider reporting delays and sample quality.',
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
        'The score includes price-volume fit, trend, closing strength and volume intensity. Default weights are 30, 25, 25 and 20 respectively, and can be adjusted. Optional limits for the last 30-minute return and the price premium over VWAP can also be set.',
        'The market trend uses the CSI 300 five-session return through the previous close. Market sentiment compares the share of advancing stocks at the selection time to the previous close. Enabled filters skip sessions that fail the market conditions.',
      ]},
      {heading: 'Run and inspect results', steps: [
        'Prepare minute data for the current and previous five trading sessions. Open Closing Selection, expand settings, choose all Shanghai, Shenzhen and Beijing A-shares or Shanghai and Shenzhen A-shares, adjust rules and weights, then save. Closing selection and historical win rates use the same stock universe.',
        'When enabled, the service screens every minute from 14:30 on trading days and archives the final results at close. You can also run manually.',
        'Choose a date and time or move between sessions. Review coverage, expand the intraday chart and inspect score details.',
        'Closing win-rate history calculates market sentiment using daily closing prices. Intraday historical replays require minute prices at the selection time across the stock universe; sessions with unavailable market data are marked incomplete.',
      ]},
      {heading: 'Validate signals', paragraphs: [
        'Follow-up results show one-, three- and five-session returns. Values stay blank until the required session or data is available. Backtest the closing strategy, paying attention to minute coverage, costs and execution constraints.',
        'Open Historical win rate to replay the saved strategy at 15:00 on each trading day in the past year, filling candidate minute bars for the selection day and its previous five sessions. Two tables compare buying all selected stocks with buying only the highest-scoring stock. Review win rates, average adjusted returns and valid sample counts for T+1, T+3 and T+5 across 1, 3, 6 and 12 months. Buy at the selection-day close and mark returns at the target close unless an early exit occurs. Optional stop-loss and take-profit signals are confirmed at the close from the first session after purchase, with exits at the next tradable opening price. Returns are before fees, and a positive return is a win. Incomplete selection days are excluded and immature returns remain blank. Review data-fill progress, coverage and retries. Changing strategy parameters triggers a new replay.',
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
      {heading: 'Valuation and review', paragraphs: [
        'Adjust growth, margins and multiples in Scenario valuation. Calculations run locally. Select Include assumptions to send them to the active model with your next report.',
        'The screen separates trend, quality, valuation, risk, research priority and evidence confidence. High risk can coexist with high priority. Reports pending review are excluded from confirmed priorities. Checkpoints use year-ago comparisons at the review date. Same-period reports show changes first. Expand for the full report. Model time and usage include retries.',
        'Each successful report creates a version. Inspect the financial snapshot in Report history. Record verification outcomes in the checklist. Notes stay local.',
        'Follow-ups use the selected version, its evidence, your question and up to five earlier turns. Return to the latest version and regenerate to incorporate new disclosures.',
      ]},
      {heading: 'Generate and revisit reports', paragraphs: [
        'Financial Analysis works without a model. Switch between YTD, quarter and TTM. Expand flags and inspect statement sources. Inspect the drivers of earnings, cash flow and ROE changes. AI interpretation always uses the latest filing.',
        'Select a lens in AI Research. Refresh data reloads sources. Generate calls the active model. Expand evidence to inspect industry metrics, disclosure excerpts and research headlines. Checks use frozen baselines and review periods. Overview can recheck a judgment that conflicts with financial evidence. Correction and independent review each allow one additional call.',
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
    title: 'How to use Smart Research',
    summary: 'Configure a compatible model, ask research questions and manage conversations and generated responses.',
    sections: [
      {heading: 'Start AI research', steps: [
        'Add and enable a model in Settings → AI models, and verify market data access.',
        'Open Smart Research and enter a stock name or code and a specific question, such as reviewing price action over the last 20 sessions.',
        'Compare up to four Shanghai or Shenzhen A-shares. Follow up with “Compare their cash flows” or “Use the past three years”.',
        'Switch between returns, closing prices and daily candles. Drag the chart slider to zoom, or select a blue metric in the comparison table to change the chart.',
        'Select a numbered reference to inspect the stock, dates and metrics. History preserves the snapshot. Regenerating retrieves data again.',
        'Select Smart Research from the workbench, deep research, a screening row, backtest details or the holdings list. Review the draft before sending. Screens and backtests use snapshots. Holdings require confirmation and include up to 60 positions from the current list.',
        'Choose a suggested question to edit it. Save research keeps the question, answer, charts and evidence in Saved. Snapshots remain after deleting a chat and can be deleted separately.',
        'Type part of a name or code and use the arrow keys and Enter to complete it. Simple price and valuation lookups use data directly. Charts appear as data arrives.',
        'Use section links or full screen for long answers. Copy an individual paragraph or table, and verify flagged figures against the numbered sources.',
        'Search conversations and saved research by title. Pin or rename from the conversation menu. Editing reuses the context before the original question and preserves the original response.',
      ]},
      {heading: 'Screen, backtest and track', steps: [
        'Sync quant data and ask to screen stocks by PE, ROE or other daily factors. Choose Factor screening in the composer to enter conditions directly.',
        'Check the parsed rules, edit and run another screen, or save the strategy to the library. Smart Research shows and tracks the first 100 ranked matches or the strategy limit, whichever is lower.',
        'Choose Backtesting, review dates, benchmark, position limits and costs, then start the simulation. Check actual coverage before opening the full report or reviewing the result with AI.',
        'Open a saved screen or metric-based study and start tracking. While the service runs, it checks once per trading day after 16:00 Beijing time. Check manually or pause as needed. The most recent 20 checks compare with the saved baseline. Checks skip holdings and models and use locally synced screening data.',
      ]},
      {heading: 'Make questions specific', paragraphs: [
        'State the stock, time period and metrics, such as three years of revenue growth, ROE and operating cash flow. Ask for the data and calculation basis, then verify against the original figures.',
        'Market and portfolio context may be sent with your questions to your model provider. Choose a trusted service.',
      ]},
    ],
  },
  'stock-selection': {
    title: 'Stock selection for beginners',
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
      {heading: 'Research styles and common factors', table: {headers: ['Style', 'Common factors'], rows: [
        ['Value', 'PE, PB, ROE'], ['Growth', 'Revenue growth, profit growth'], ['Dividend', 'Dividend yield, payout stability'],
        ['Trend', 'Moving averages, MACD, period returns'], ['Institutional holdings', 'Shareholder count changes, holders with increases'],
      ]}, paragraphs: ['For value and quality research, screen for PE (TTM) 0.1–25, ROE ≥ 10% and market cap ≥ CNY 10bn, then review candidates by industry.']},
      {heading: 'Research checklist', bullets: [
        'Explain each screening condition and its data definition.',
        'Examine competition, valuation history, earnings quality, debt and cash flows.',
        'Assess sector and single-stock concentration, position rules, trading assumptions and tolerated losses.',
        'Review your rules with research records and multiple historical periods.',
      ]},
      {heading: 'Avoid three common selection mistakes', bullets: [
        'Check the origin and timing of rumors or influencer commentary and investigate whether the information is already reflected in prices.',
        'Popular themes and stocks with consecutive limit-up moves may have experienced large swings. Examine their price location, liquidity and exit rules before making a decision.',
        'A company name or low per-share price gives limited valuation information. Develop explainable criteria for earnings, equity, growth, price trends and risk.',
      ], paragraphs: ['To learn the process, consider value and income together. PE measures price relative to annual earnings and benefits from peer and historical comparisons. PB measures price relative to book value per share, with figures below one indicating a discount to book value, particularly relevant to banks and other asset-intensive businesses. ROE measures profitability relative to equity; 12% and 20% are illustrative reference levels for stronger returns, and persistence across years matters. Explore growth, trends or institutional holdings as appropriate to your research horizon.']},
      {heading: 'From screening to company research', steps: [
        'For example, screen for 0 < PE (TTM) < 25, ROE ≥ 10% and market cap ≥ CNY 10bn, optionally dividend yield ≥ 2%. A pool of 20–50 names is an illustrative manageable research target; the real count depends on conditions and data.',
        'Examine industry demand, competitive opportunities and company operations. Review at least three years of ROE, adjusted profits, debt and whether operating cash flow is positive. A debt ratio above 60% warrants further review for many nonfinancial firms.',
        'Review PE and PB historical percentiles. For example, PE of 20 at the 10th versus the 90th percentile occupies different parts of a company’s valuation history. Compare peers and expected earnings to prioritize research.',
        'Narrow the candidates to perhaps 5–10 names for deeper study. Review shareholder disclosures for ownership concentration and open Quant Analysis → Wyckoff price-volume analysis to study adjusted candles, volume, support, resistance and events for accumulation, distribution, reaccumulation or redistribution.',
      ]},
      {heading: 'Portfolio sizing and risk planning', table: {headers: ['Research area', 'Illustrative rule'], rows: [
        ['Diversification', 'Simulate 5–10 stocks across industries, with a single-stock cap such as 20% of capital; examine industry and style concentration'],
        ['Staged entry', 'Build a target position in 2–3 stages, for example an initial third; after a 10% price decline, reassess fundamentals and risk objectives before adjusting'],
        ['Exit', 'Set exit conditions beforehand. Test price stop-losses such as 10%–15% or other suitable risk limits, accounting for gaps, daily price limits and costs'],
      ]}, paragraphs: ['Use these as backtest or simulation parameters and assess drawdown, capital allocation and execution feasibility. Record industry outlook, PE/PB percentiles, three-year ROE consistency, debt, cash flow, individual and portfolio position sizes, exit triggers and execution plans.']},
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
  categories: {start: '快速上手', tools: '功能使用', concepts: '指标与量化原理', strategies: '选股策略指南'},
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
  categories: {start: 'Getting started', tools: 'Feature guides', concepts: 'Indicators and quant concepts', strategies: 'Stock selection strategies'},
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
