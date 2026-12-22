import type {HelpArticleContent} from './help'

export const zhTopics = {
  'price-diff-guide': {
    title: '价差分析与配对交易',
    summary: '通过价格差、价格比和 Z 分数研究两只股票的相对走势与均值回归。',
    sections: [
      {heading: '如何度量两只股票的差异', paragraphs: [
        '配对研究通常从业务和风险特征相似的公司入手，检验价格关系是否在历史上相对稳定。价差反映绝对差异，价格比反映相对差异。',
        '例如 A 收于 30 元，B 收于 20 元，则价差为 10 元，价格比为 1.5。应使用对齐的交易日期、统一的复权口径，并检查长期相关性与价差的稳定性。',
      ], formulas: ['价格差 = A 收盘价 − B 收盘价', '价格比 = A 收盘价 ÷ B 收盘价', 'Z =（当期价差 − 样本均值）÷ 样本标准差']},
      {heading: '用 Z 分数观察偏离程度', paragraphs: ['对价格差或价格比计算 Z 分数，可以把偏离程度换算成标准差的倍数。样本标准差为 0 时无法计算 Z 分数。以下区间是统计观察参考。'], table: {
        headers: ['Z 分数', '相对历史水平'], rows: [
          ['Z > 2', '显著偏高'], ['1 < Z ≤ 2', '偏高'], ['−1 ≤ Z ≤ 1', '接近常态'], ['−2 ≤ Z < −1', '偏低'], ['Z < −2', '显著偏低'],
        ],
      }},
      {heading: '常见的价差研究场景', bullets: [
        '均值回归观察：假设过去一段时间价格比均值为 1.5、样本标准差为 0.1，最新价格比为 1.73，则 Z 分数为 2.3。这说明相对价格处于样本的高位，可以继续研究偏离形成的原因。',
        '趋势分化观察：价差持续扩大且多次突破历史区间时，结合两家公司的盈利、估值及行业变化，判断原有价格关系是否已经发生变化。',
        '多周期对比：在相同股票组合下分别使用近三个月和近三年区间分析，观察短期异动和长期价格关系，并留意样本长度对 Z 分数的影响。',
      ]},
      {heading: '研究流程', steps: [
        '打开量化分析 → 价差分析，搜索并选择股票 A、股票 B，设置时间区间。默认近 3 年，亦可手动输入起止日期。',
        '选择前复权或不复权后点击对比。查看两组统计卡的现值、均值、样本标准差及 Z 分数，缩放走势图研究长期和近期的变化。',
        '出现偏离时，查看两家公司的财务、公告和行业变化。配对关系的结构性变化可能持续很久。',
      ], paragraphs: ['Metrix 只使用两只股票均有有效成交的共同交易日；默认根据统一的除权除息事件计算前复权，并将价格归一到最后一个共同交易日。事件数据不足时会标注行情源复权口径。查看实际日期覆盖和样本数量，必要时到量化数据管理补齐历史日线。配对交易还要考虑对冲比例、交易成本、融券可得性及借券成本。']},
      {heading: '选择配对与判断相对强弱', paragraphs: [
        '优先研究同行业、业务或主题相近且市值接近的标的，例如招商银行与平安银行、贵州茅台与五粮液。即使处于同一行业，两家企业的增长与风险也可能不同。',
        '以招商银行（A）与平安银行（B）为例，假设价格比显著偏高（Z > 2），意味着 A 相对于 B 的价格高于样本常态。检验均值回归假设后，可以研究价比收敛。若 Z < −2，则研究价比回升的可能性。配对交易通常通过相对低估的一侧多头和相对高估的一侧空头控制共同市场风险，交易前需要估计对冲比例及核实融券条件。',
        '统计卡分别呈现价差与价比的四项统计量。绿色表示常态，橙色表示一般偏离，红色表示较大偏离；折线图左侧纵轴对应蓝色价差线，右侧对应红色价比线。可拉动时间缩放区检查扩大、收敛与横向震荡，必要时导出日线对比记录核对两只股票的绝对价格变化。',
        '股票搜索可输入名称或数字代码（如招商银行、600036）。若长时间未回归，首先复核盈利预期、重大公告、行业政策及分红除权处理，重新判断配对是否仍有效。',
      ]},
    ],
  },
  'volume-price-guide': {
    title: '量价关系与成交量分析',
    summary: '读懂价格与成交量的四种组合，结合量比、换手率和趋势构建量价研究条件。',
    sections: [
      {heading: '价格与成交量的四种组合', paragraphs: ['成交量描述交易规模，价格描述交易结果。结合两者及其所处趋势，可以观察买卖力量变化。'], table: {
        headers: ['价格变化', '量能变化', '研究线索'], rows: [
          ['上涨', '放大', '交易参与度提高，观察突破后能否守住关键价格'], ['上涨', '缩小', '观察上涨动力、抛售压力和后续成交量'],
          ['下跌', '放大', '核查抛压、消息及是否存在有效承接'], ['下跌', '缩小', '观察卖压是否缓和，同时注意交易冷清的风险'],
        ],
      }},
      {heading: '量比与换手率', formulas: ['日线 5 日量比 = 当日成交量 ÷ 前 5 个交易日日均成交量', '换手率 = 成交股数 ÷ 流通股数 × 100%'], paragraphs: [
        '量比小于 1 表示成交量低于近期水平。量比达到 2 表示约为近期水平的两倍。盘中还应使用同一时段对比，尾盘选股提供同时段量比。',
        '换手率度量流通股的交易活跃程度。放量出现在低位、趋势中段或高位时，研究结论可能不同，应结合历史价格位置和多日成交量。',
      ]},
      {heading: '在 Metrix 构建量价筛选', table: {
        headers: ['场景', 'AND 条件示例'], rows: [
          ['放量上行', '量比 ≥ 2；当日涨幅 ≥ 3%；价格 > MA20'],
          ['趋势缩量回调', '近 20 日涨幅 ≥ 5%；价格 > MA20；成交量 < 5 日均量；当日涨幅 ≤ 0%'],
          ['下跌后反弹', '近 60 日涨幅 ≤ −15%；当日涨幅 ≥ 2%；量比 ≥ 1.5'],
        ],
      }, paragraphs: ['同步日线，选择自定义条件中的价格、技术面与量能因子。保存策略后，通过回测观察不同市场阶段的表现与交易成本。']},
      {heading: '量价形态与所处位置', paragraphs: ['上涨放量常称为量价齐升，上涨缩量为量价背离，下跌放量为放量下跌，下跌缩量则常用于观察缩量回调。研究时应先确定价格在过去区间中的位置，再考察连续数日量能。单日成交可能受短期交易行为影响。'], table: {headers: ['价格位置', '成交缩小', '成交扩大'], rows: [
        ['相对底部', '卖盘可能减弱，也可能流动性不足', '恐慌抛售或承接需求增加，观察企稳'],
        ['上行途中', '回撤期间观察均线支撑', '观察是否有趋势加速及冲高回落'],
        ['相对顶部', '需求减弱的可能性', '关注兑现抛压、放量滞涨'],
      ]}},
      {heading: '量比的分段解读', formulas: ['盘中量比 = 截至当前的每分钟平均成交量 ÷ 过去 5 日每分钟平均成交量'], table: {headers: ['量比参考', '活跃度'], rows: [
        ['< 0.8', '明显缩量'], ['0.8～1.5', '接近日常水平'], ['1.5～2.5', '温和增加'], ['2.5～5', '明显放大'], ['> 5', '异常放量，核对公告及波动'],
      ]}, paragraphs: ['盘中量比的分钟口径、日线 5 日量比和同时段量比有不同的分母，比较时需留意数据定义。换手率参考区间依次为低于 1%、1%～3%、3%～7%、7%～10% 和超过 10%。量比反映相对历史的变化，换手率反映当日流通盘参与程度。']},
      {heading: '完善量价研究条件', table: {headers: ['研究方向', '进一步约束'], rows: [
        ['放量上行', '量比 ≥ 2、当日涨幅 ≥ 3%、收盘价 > MA20，并要求总市值 ≥ 100 亿元'],
        ['缩量回撤', '成交量 < 5 日均量、5 日均量 < 10 日均量、当日涨幅 ≤ 0%，连续缩量天数 ≥ 3'],
        ['低位反弹', '当日涨幅 ≥ 2%、量比 ≥ 1.5；近一年价格分位 ≤ 0.3，前一交易日起连续缩量天数 ≥ 2'],
      ]}, paragraphs: ['均量之间可直接使用因子比较。连续缩量、此前缩量天数及历史价格分位均已进入因子编辑器；历史分位需要足够长的复权日线样本。']},
    ],
  },
  'factor-strategies': {
    title: '20 种因子组合研究思路',
    summary: '按价值、趋势、动量、信号、反转、筹码和量价整理策略示例，使用 Metrix 自定义因子验证。',
    sections: [
      {heading: '价值与盈利质量', paragraphs: ['以下是依据研究思路重新设计的 Metrix 条件示例。表格同一行使用 AND 连接，阈值可以在回测中调整。'], table: {
        headers: ['策略方向', '条件示例'], rows: [
          ['低估值防御', 'PE(TTM) 在 0.1～15；PB ≤ 1.5；股息率 ≥ 3%'],
          ['破净价值', 'PB 在 0.1～1；PE(TTM) > 0；总市值在 50～200 亿元'],
          ['稳定分红', '股息率 ≥ 4%；ROE ≥ 10%；净利润同比 ≥ 0%'],
        ],
      }},
      {heading: '趋势与动量', table: {headers: ['策略方向', '条件示例'], rows: [
        ['均线顺势', '价格 > MA20；MA20 > MA60；MA60 > MA250'],
        ['长期趋势转强', '价格 > MA60；价格 > MA250；DIF > DEA；量比 ≥ 1.5'],
        ['指数均线配合', 'EMA5 > EMA20；MA20 > MA60；价格 > EMA5'],
        ['连续阳线', '连续阳线天数 ≥ 3；近 5 日涨幅 ≥ 5%；BIAS6 ≤ 10'],
        ['缩量回撤', '近 20 日涨幅 ≥ 8%；近 5 日涨幅在 −5%～0%；成交量 < 10 日均量；价格 > MA20'],
      ]}},
      {heading: '技术信号', table: {headers: ['策略方向', '条件示例'], rows: [
        ['双金叉确认', 'MACD 金叉 = 是；KDJ 金叉 = 是；KDJ J ≤ 80'],
        ['下跌背离', '近 60 日涨幅 ≤ −20%；MACD 底背离 = 是'],
        ['布林上轨突破', '价格 > BOLL 上轨；成交量 > 10 日均量；量比 ≥ 1.8'],
      ]}},
      {heading: '超跌与底部研究', table: {headers: ['策略方向', '条件示例'], rows: [
        ['超跌后的放量', '近 20 日涨幅 ≤ −15%；RSI6 ≤ 30；成交量 > 5 日均量'],
        ['负乖离观察', 'BIAS6 ≤ −10；换手率 ≥ 2%；量比 ≥ 1.2'],
        ['RSI 超卖', 'RSI6 ≤ 25；RSI12 ≤ 30；BIAS6 ≤ −8'],
        ['布林下轨研究', '价格 ≤ BOLL 下轨；近 20 日涨幅 ≤ −10%；换手率 ≥ 1%'],
        ['低量筑底观察', '成交量 < 20 日均量；近 20 日涨幅在 −20%～−5%；换手率 ≥ 0.5%'],
      ]}, paragraphs: ['超跌、背离或缩量在持续下跌行情中可能反复出现。结合基本面及回测的最大回撤评估这些规则。']},
      {heading: '股东、量价与综合因子', table: {headers: ['策略方向', '条件示例'], rows: [
        ['股东户数收缩', '股东数连续减少期数 ≥ 2；股东户数变化 ≤ −5%；换手率在 1%～5%'],
        ['成交量与动量', '近 5 日涨幅 ≥ 5%；成交量 > 10 日均量；量比 ≥ 1.5'],
        ['长均线量能突破', '价格 > MA250；成交量 > 20 日均量；量比 ≥ 2'],
        ['综合筛选评分', 'PE(TTM) 在 5～30；ROE ≥ 12%；价格 > MA20；量比 ≥ 1.2；再按 ROE、PE 和量比分配评分权重'],
      ]}},
      {heading: '从示例变成可验证策略', steps: [
        '在多因子选股选择自定义条件，按示例添加因子。两个指标之间的比较使用因子模式。',
        '查看结果和缺失值。策略默认排除 ST、*ST 股票，也可在股票池过滤选项中调整；需要进一步限制股票池时补充市场与市值条件。筛选结果在股票名称右侧显示综合得分，点击可查看评分明细。',
        '对多个历史区间回测，比较收益、回撤、换手和费用，记录修改前后的表现。',
      ]},
      {heading: '进阶研究参数：价值、趋势与动量', paragraphs: [
        '在多因子选股的「进阶及专题策略」标签页、策略库或回测选择器中，可以直接加载下面 20 套完整研究条件。每行使用 AND 连接，标注 OR 的子组除外。数值是研究假设，需按市场、样本和风险目标检验。',
        '多周期分位、静态 PE、BIAS12/24、EXPMA12/50、EMA12、MTM、金叉死叉、背离、连续缩放量、低位天数及前十期股东户数变化均可配置。日线及估值分位需要足够的数据覆盖，财务与股东条件使用研究日期之前披露的记录。研究模板允许继续修改、保存和回测。',
      ], table: {headers: ['研究方向', '完整参数参考', '周期与风险核验'], rows: [
        ['低估值防御', '0 < PE(TTM) ≤ 12；0 < PB ≤ 1.2；股息率 ≥ 3.5%；市值 ≥ 200 亿元；3 年 PE 分位 ≤ 0.25；5 年 PE 分位 ≤ 0.30', '弱市或震荡，中长期；复核正常周期盈利和分红'],
        ['破净价值', '0 < PB ≤ 0.8；静态 PE > 0；市值 20～100 亿元；3 年价格分位 ≤ 0.15；BIAS24 ≤ −15；换手率 ≥ 1.5%', '弱市末段，中长期；逐一查看减值、偿债与流动性'],
        ['稳定分红', '股息率 ≥ 4%；0 < PE(TTM) ≤ 15；市值 ≥ 300 亿元；3 年户数分位 ≤ 0.5；60 日收益 −10%～20%', '跨市场、长期；核验自由现金流及分红政策'],
        ['均线顺势', '价格 > MA20 > MA60 > MA250（拆为三条）；均线多头；BIAS24 ≥ −5；20 日收益 ≥ 5%；换手率 ≥ 2%', '强趋势，中短期；观察均线收敛及趋势破坏'],
        ['长期趋势转强', '价格分别 > MA60、MA250；EXPMA12 > EXPMA50；成交量 > 20 日均量；DIF > DEA；5 日收益 ≥ 3%；量比 ≥ 1.5', '上行趋势初中期，中期；检查突破持续性'],
        ['指数均线配合', 'EXPMA12 > EXPMA50；MA20 > MA60；价格 > EMA12；5 日收益 ≥ 1%；换手率 ≥ 1.5%', '偏强震荡或上行，中期；结合两类均线验证'],
        ['连续阳线', '连续阳线 ≥ 3 日；5 日收益 ≥ 8%；BIAS6 ≤ 20；成交量 > 5 日均量；换手率 ≥ 3%；量比 ≥ 1.5', '强势行情，短期风险较高；观察过度偏离与回撤'],
        ['缩量回撤', '20 日收益 ≥ 10%；5 日收益 −5%～0%；BIAS12 −10～3；连续缩量 ≥ 3 日；成交量 < 10 日均量；价格 > MA20', '偏强震荡，短期；核对中期趋势与回撤企稳'],
      ]}},
      {heading: '进阶研究参数：信号、反转与底部', table: {headers: ['研究方向', '完整参数参考', '周期与风险核验'], rows: [
        ['双金叉确认（扩展三信号）', 'MACD、KDJ、RSI 均出现金叉；KDJ J ≤ 80；5 日收益 ≥ 0%；换手率 ≥ 1.5%', '震荡或反弹，短期；验证交叉发生时间和成本'],
        ['下跌背离', '1 年价格分位 ≤ 0.3；BIAS24 ≤ −10；连续缩量 ≥ 3 日；OR 子组：MACD、KDJ、RSI 的底背离（各含常规及 60 日变体）至少一种', '下跌末段，中期；等待价格与基本面验证'],
        ['布林上轨突破', '突破 BOLL 上轨信号；BIAS6 ≥ 3；成交量 > 10 日均量；量比 ≥ 1.8；换手率 ≥ 3%；市值 ≤ 500 亿元', '突破行情，短期风险较高；评估假突破'],
        ['超跌后的放量', '20 日收益 ≤ −15%；1 年价格分位 ≤ 0.2；RSI6 ≤ 30；BIAS12 ≤ −15；BIAS24 ≤ −10；换手率 ≥ 2%；成交量 > 5 日均量；市值 ≥ 30 亿元', '急跌后，短期高风险；排查基本面恶化'],
        ['负乖离观察', 'BIAS6 ≤ −12；BIAS12 ≤ −10；BIAS24 ≤ −8；换手率 ≥ 2%；成交量 > 5 日均量；市值 ≥ 30 亿元', '急跌后，可测试 3～8 个交易日；防止继续下跌'],
        ['RSI 超卖', 'RSI6 ≤ 25；RSI12 ≤ 30；BIAS6 ≤ −8；连续缩量 ≥ 2 日；换手率 ≥ 1.5%；市值 ≥ 30 亿元', '恐慌行情，短期高风险；观察价格企稳'],
        ['布林下轨研究', '触及 BOLL 下轨；BIAS24 ≤ −8；连续缩量 ≥ 2 日；低位 ≥ 5 日；换手率 ≥ 1%；20 日收益 ≤ −10%', '下跌末段，短期高风险；核验量价变化'],
        ['低量筑底观察', '低位 ≥ 8 日；连续缩量 ≥ 4 日；成交量 < 20 日均量；20 日收益 −20%～−5%；换手率 ≥ 0.5%；市值 ≥ 20 亿元', '弱市末段，中长期；注意低流动性和企业风险'],
      ]}},
      {heading: '进阶研究参数：筹码、突破与综合筛选', table: {headers: ['研究方向', '完整参数参考', '周期与风险核验'], rows: [
        ['股东户数收缩', '最近 3 个可比报告期户数环比分别 ≤ −5%、−5%、−3%；3 年户数分位 ≤ 0.3；换手率 1%～5%；20 日收益 ≥ 0%', '中长期；按披露时点验证，排查股本变化'],
        ['成交量与动量', '5 日收益 ≥ 5%；连续放量 ≥ 2 日；成交量 > 10 日均量；量比 ≥ 1.5；MTM ≥ 0；换手率 ≥ 3%；连续阳线 ≥ 2 日', '强势市场，短期；跟踪量价持续性'],
        ['长均线量能突破', '价格 > MA250；EXPMA12 > EXPMA50；成交量 > 20 日均量；量比 ≥ 2；换手率 ≥ 3%；近20日上涨天数 ≥ 下跌天数；10 日收益 ≥ 5%；市值 ≤ 300 亿元', '上行趋势初中期，中期；检查突破与回踩'],
        ['综合筛选评分', 'PE(TTM) 5～40；PB ≤ 5；3 年 PE 分位 ≤ 0.6；价格 > MA20；EXPMA12 > EXPMA50；DIF > DEA；换手率 ≥ 1.5%；成交量 > 10 日均量；OR 子组：MACD、KDJ、RSI 至少一种金叉', '周期灵活；比较不同维度权重、回撤和成交成本'],
      ]}, paragraphs: ['可将综合估值、趋势、流动性和技术信号作为基础筛选，再保存专项策略比较。历史分位应使用截至研究日期的数据；下轨触及与上轨突破信号需要根据研究约定判断当日或跨日关系；连续天数也应明确观察窗口。不要通过事后挑选阈值来评估策略。']},
    ],
  },
  'pe-pb-guide': {
    title: 'PE 市盈率与 PB 市净率',
    summary: '理解估值倍数、盈利口径、资产质量与历史估值位置，建立价值筛选规则。',
    sections: [
      {heading: '两种常用估值指标', formulas: ['PE = 股价 ÷ 每股收益（EPS）', 'PB = 股价 ÷ 每股净资产'], paragraphs: [
        '例如股价 20 元、每股收益 2 元、每股净资产 10 元，PE 为 10 倍，PB 为 2 倍。PE 依赖盈利可持续性，PB 依赖净资产的经济价值。',
      ], table: {headers: ['PE 口径', '收益数据'], rows: [
        ['静态', '上一财年实际盈利'], ['动态', '未来或当年预测盈利'], ['TTM', '最近十二个月实际盈利'],
      ]}},
      {heading: '怎样理解不同估值水平', bullets: [
        '负 PE 通常对应亏损。周期公司的盈利高点可能使 PE 暂时很低。',
        'PB 低于 1 表示市价低于账面净资产，仍需审视资产减值和偿债压力。',
        '银行及重资产行业常参考 PB，轻资产行业更需要理解品牌、研发和现金流。使用同业数据和公司历史估值分位校验。',
      ]},
      {heading: '搭配盈利指标筛选', table: {headers: ['研究目标', '自定义条件示例'], rows: [
        ['价值', '0 < PE(TTM) ≤ 15；0 < PB ≤ 2'],
        ['价值与质量', '0 < PE(TTM) ≤ 20；ROE ≥ 12%'],
        ['成长估值', 'PE(TTM) > 0；营收同比 ≥ 15%；净利润同比 ≥ 10%'],
      ]}, paragraphs: ['在多因子选股运行条件后，从深度研判的估值分位、财务分析检查候选公司的行业对比及长期盈利能力。']},
      {heading: '市值口径与历史估值示例', formulas: ['PE = 总市值 ÷ 归属于普通股股东的净利润', 'PB = 总市值 ÷ 对应净资产', '净资产 = 总资产 − 总负债'], paragraphs: ['在利润恒定并全部可分配的极简假设下，PE 的倍数可帮助理解价格相对于一年盈利的大小；实际投资回收时间会受分红、增长、资金时间价值影响。PB 为 1 时市值约等于账面权益，低于 1 则属于破净。下面是 2026 年 8 月 7 日收盘的历史行情教学样例，数值采用当日展示口径，非实时报价。'], table: {headers: ['股票', '收盘价（元）', 'PE(TTM)', 'PB'], rows: [
        ['平安银行', '11.19', '5.04', '0.48'], ['中国平安', '53.38', '7.28', '0.98'], ['贵州茅台', '1309.22', '19.79', '7.03'],
      ]}},
      {heading: '估值组合的适用情境', table: {headers: ['组合', '研究重点'], rows: [
        ['低 PE、低 PB', '深度价值：核对资产可变现价值及盈利稳定性'],
        ['低 PE、高 ROE', '质量价值：检查盈利质量、增长与估值'],
        ['低 PB、高 ROE', '银行等重资产行业：结合资本充足率、资产质量和坏账风险'],
        ['高 PE、高成长', '成长研究：估值溢价需由未来增长及现金流支撑'],
      ]}, paragraphs: ['钢铁、煤炭、航运等周期行业可比较跨周期利润；互联网、软件和研发型企业的无形资产价值往往未完整反映在账面权益中。实务中可使用 0 < PE(TTM) ≤ 15、ROE ≥ 12%，可选 0 < PB ≤ 2，按 ROE 降序初选并复核历史估值。']},
    ],
  },
  'roe-guide': {
    title: 'ROE 净资产收益率',
    summary: '衡量股东权益的盈利能力，拆解高 ROE 的成因并验证其可持续性。',
    sections: [
      {heading: '计算 ROE', formulas: ['ROE = 净利润 ÷ 平均净资产 × 100%', '杜邦分析：ROE = 净利率 × 总资产周转率 × 权益乘数'], paragraphs: [
        '如果公司当期利润为 15 亿元、平均净资产为 100 亿元，则 ROE 为 15%。比较时要统一报告期、年化方式和净资产口径。12% 或 20% 可作为研究阈值，具体标准随行业变化。',
      ]},
      {heading: '高 ROE 的三个核验方向', table: {headers: ['可能的成因', '核验指标'], rows: [
        ['较高债务杠杆', '资产负债率、利息保障和权益规模'],
        ['单期利润异常增加', '扣非净利润及多年 ROE'],
        ['利润现金含量低', '经营现金流、应收账款与净利润'],
      ]}},
      {heading: '质量与估值联合研究', steps: [
        '准备历史财务数据，运行高 ROE 精选策略，或设置 ROE ≥ 15%、净利润同比 ≥ 0%。',
        '按行业设置负债率约束，并加入合理的正 PE(TTM) 范围，观察估值和质量的组合。',
        '在深度研判查看历年 ROE 和经营现金流，排查一次性收益与异常权益水平。',
      ], paragraphs: ['金融企业的资本结构和一般制造企业不同，负债率阈值需要结合行业口径。']},
      {heading: 'ROE 水平与持续性', table: {headers: ['ROE 参考', '研究意义'], rows: [
        ['> 20%', '高资本回报，核验竞争优势及杠杆'], ['12%～20%', '较强盈利能力'], ['8%～12%', '中等水平，结合行业判断'], ['< 8%', '关注资本使用效率与改善空间'],
      ]}, paragraphs: ['持续较高的 ROE 可能来自定价权、品牌、专利或高效运营，应对照同业及跨周期经营表现。以贵州茅台 2025 年的历史示例计算，净利润 823.2 亿元除以年末净资产 2539.6 亿元约为 32.4%。这是按年末权益的简单估算；正式年报披露的加权平均 ROE 口径可能不同。历史 TTM 示例还有重庆啤酒约 65%、东方精工约 44%，需要结合权益规模及利润构成核验，不能与不同口径直接比较。']},
      {heading: '跨年度质量约束', table: {headers: ['方案', '条件与复核'], rows: [
        ['盈利质量', '近一年 ROE ≥ 15%；逐年核对过去 3 年均 ≥ 12%、过去 5 年均 ≥ 10%；一般非金融企业负债率 ≤ 60%'],
        ['质量与估值', '满足盈利质量条件，且 0 < PE(TTM) ≤ 20；近 5 年 PE 历史分位 ≤ 0.5'],
      ]}, paragraphs: ['在多因子选股加载长期高 ROE 与低估值专题模板，或设置最近年报 ROE、最近3年最低 ROE、最近5年最低 ROE、负债率、PE 及5年 PE 分位。最低年度 ROE 约束要求连续完整的年度报表，任一年低于阈值即不通过。']},
    ],
  },
  'main-capital-guide': {
    title: '主力资金与机构动向',
    summary: '认识机构、游资和大额资金，区分行情资金流与公开持仓变化，交叉观察市场。',
    sections: [
      {heading: '常见资金参与者', table: {headers: ['类型', '常用观察方向'], rows: [
        ['国家队（汇金、证金等）', '长期或逆周期配置及公开持仓变动'],
        ['社保、养老、保险、QFII', '长期基本面研究及配置变化'],
        ['公募、私募、券商资管', '行业集中度、增减持及组合调整'],
        ['沪深股通投资者', '跨境交易活动和公开披露'],
        ['游资及短线大户', '营业部席位、热点交易和龙虎榜'],
        ['大额个人投资者', '研究公开持仓规模和集中度，例如千万级持仓的个人'],
      ]}, paragraphs: ['市场通常用主力资金描述交易规模较大、持仓或操作可能对流动性和价格产生较明显影响的参与者。它包含不同投资期限和决策方式的机构与个人，资金规模、持仓规模和实际影响会随股票流通盘及市场环境变化。']},
      {heading: '如何理解主力资金净流入', formulas: ['估算净流入 = 按统计口径归为主动买入的大额成交金额 − 按同一口径归为主动卖出的大额成交金额'], paragraphs: [
        '成交量记录已经达成的交易数量，每笔成交均有交易双方。行情中的资金流向指标通常借助价格、报价及订单规模等规则，对成交方向作估算。不同数据供应商的大小单阈值和成交方向判断可能不同。',
        '例如某一统计口径下的大额主动买入金额为 3.2 亿元、主动卖出金额为 2.6 亿元，估算净流入为 0.6 亿元。判断资金活动时，应把当天数值与成交总额、连续多日的变化、股价及行业走势结合起来。',
      ]},
      {heading: '哪些证据可以互相印证', bullets: [
        '股东户数连续下降，配合前十大流通股东持股比例变化，观察股份分布。',
        '多位长期持有者同期增加持股，结合公开披露核验。',
        '参考量价、行业资金净流入、融资余额及市场趋势，注意数据发布时间和来源。',
      ], paragraphs: ['行情资金流通常由成交方向及大单划分方法估算。拆单和统计规则会影响数字。公开持仓信息也有时间滞后，资金规模及持仓变化无法直接推导未来股价。']},
      {heading: '使用 Metrix 研究资金与筹码', steps: [
        '在行业轮动查看行业涨跌及主力净流入，再进入行情工作台分析候选标的。',
        '打开主力持仓，选择报告期与股东类型，并查看增减持榜单。',
        '在多因子选股组合增持股东家数 ≥ 2、股东数连续减少期数 ≥ 2、股东户数变化 ≤ −5% 等研究条件。',
      ], paragraphs: ['量化分析 → 资金动向提供北向成交额、历史买卖额与净买入，以及沪深京市场和个股融资融券余额、融资净买入等数据。2024年8月19日起北向日度买卖成交金额调整披露，之后净买入留空，成交额继续展示。']},
      {heading: '四种资金观察维度', table: {headers: ['维度', '阅读方法'], rows: [
        ['股东户数', '在股本相对稳定时比较多期户数环比及股价位置'],
        ['十大流通股东', '核对机构持股比例及社保、险资、QFII、基金等类别变动'],
        ['长期资金增持', '分别统计社保、养老、险资、QFII、券商资管等类别是否同步增加持股'],
        ['跨境及杠杆资金', '核对股通净买入与融资融券余额的来源、统计期；余额还会受到偿还及结算变化影响'],
      ]}, paragraphs: ['资金可能经历建仓、持有和减仓阶段；可结合价格、成交量和持仓公告判断其背景。龙虎榜通常在收盘后公布，追踪时需考虑披露滞后。机构也会判断失误或在上涨过程中卖出，持仓动向宜与估值、趋势及风险共同考察。']},
      {heading: '筹码集中度的研究阈值', table: {headers: ['研究维度', '示例阈值'], rows: [
        ['前十大流通股东合计比例', '≥ 40%'], ['长期资金增持类别数', '≥ 2 类'],
        ['股东户数连续减少', '≥ 2 个报告期'], ['本期户数环比', '≤ −5%'], ['上期户数环比', '≤ −5%'],
      ]}, paragraphs: ['以上五项均可在多因子选股加载筹码集中度专题模板，一次设置 AND 条件。长期资金增持类别根据识别出的社保、养老、险资、QFII 和券商分类去重统计；前十大流通股东合计占比使用当时已披露的完整比例。']},
      {heading: '资金动向页面', steps: [
        '选择起止日期，默认最近约三个月。北向资金图和表格按交易日显示汇总成交及可得的买卖额；可通过历史区间按钮查看2024年8月披露调整前的净买入数据。',
        '融资融券支持沪市、深市、北交所与市场合计视图。搜索个股时展示该股票披露的融资余额、融券余额、两融余额、融资买入、偿还及净买入，与价格和股东变化交叉研究。',
        '通过导出保存原始金额和日期，核对覆盖区间。净买入缺失、标的未纳入两融或源数据缺失时留空。',
      ]},
    ],
  },
  'shareholder-guide': {
    title: '十大流通股东与股东户数',
    summary: '理解股东名单、持股比例及报告期变化，研究股份集中度和机构持仓趋势。',
    sections: [
      {heading: '股东数据的三个维度', table: {headers: ['数据项', '解读'], rows: [
        ['前十大股东', '按全体股份统计，可能包含限售股份'],
        ['前十大流通股东', '按可流通股份统计，适合研究流通盘持仓结构'],
        ['股东户数', '报告期末登记股东数量，用于观察集中程度变化'],
        ['机构持股变化', '比较社保、养老、保险、QFII、券商等投资者的持仓增加和减少'],
      ]}, formulas: ['持股占流通比 = 股东持股数 ÷ 流通股数 × 100%', '户数环比 =（本期户数 ÷ 上期户数 − 1）× 100%']},
      {heading: '怎样读懂报告变化', bullets: [
        '核对股东类型、持股数量及持股比例，将新进、增持、减持和退出放在连续报告期比较。',
        '户数下降可能意味着股份向较少账户集中，户数增加则可能反映分散。对照股价和成交量验证。',
        '股本变动、送转及披露排名变化可能改变持股比例和名单；退出前十名只表示当前披露名单中没有该股东。',
      ], paragraphs: ['例如股东户数由 8 万户降至 6 万户，环比变化为 −25%。假设流通股份数量保持不变，前十大流通股东合计占比同期由 30% 升至 35%，则可以将这一变化作为研究集中度提高的线索，并通过机构持股变动和公告判断形成原因。']},
      {heading: '在 Metrix 进行个股与批量研究', steps: [
        '深度研判中搜索股票，查看股东变动与公司公告，确认报告期及披露日期。',
        '同步历史股东数据后，在多因子选股设置股东数连续减少期数 ≥ 2、股东户数变化 ≤ −5%、机构持股占流通比等条件。',
        '在主力持仓查看符合条件的投资者及持仓变化，再核对候选公司的估值、现金流和价格位置。',
      ]},
      {heading: '股东类别与名单变动', table: {headers: ['股东类别', '重点观察'], rows: [
        ['社保、养老保险', '长期配置的连续性'],
        ['保险、QFII', '财务质量、配置方向与增减持'],
        ['券商、公募基金', '组合调仓和行业暴露'],
        ['一般法人、产业资本', '控股股东及重要股东的减持公告和限售股'],
        ['自然人、知名个人投资者', '持仓连续性、集中度及价格变化'],
      ]}, paragraphs: ['前十大流通股东合计比例越高，可流通股份可能越集中于少数账户；核验平均户均持股及名单变化。比较最新季度与上一季度的环比，并比较去年同季的同比。同步观察新增与减持，尤其是大股东或法人持股的大幅下降。']},
      {heading: '把股东户数放进价格趋势', table: {headers: ['价格及户数变化', '需核验的线索'], rows: [
        ['低位盘整，户数减少', '股份可能向较少账户集中，核对持仓明细及企稳情况'],
        ['上行途中，户数减少', '持有人结构可能变化，观察趋势可持续性'],
        ['高位滞涨，户数快速增加', '关注股份分散及大额持有者减仓风险'],
      ]}, paragraphs: ['报告期内的分红、送转、增发、解禁和统计范围变动需要单独解释。批量研究可把户数连续减少 ≥ 2 期、第1期环比 ≤ −5%、第2期环比 ≤ −5%、十大流通股东合计占比 ≥ 40% 和长期资金增持类别 ≥ 2 类同时添加到条件组。']},
    ],
  },
  'market-cap-guide': {
    title: '总市值、流通市值与规模因子',
    summary: '理解公司规模与可交易股份价值，按市值层级研究风格和流动性。',
    sections: [
      {heading: '市值的计算口径', formulas: ['总市值 = 股价 × 总股本', '流通市值 = 股价 × 流通股本'], paragraphs: [
        '例如股价 25 元、总股本 4 亿股、流通股本 2 亿股，总市值为 100 亿元而流通市值为 50 亿元。公司规模还应结合财务和估值理解。',
      ]},
      {heading: '按市值观察股票风格', paragraphs: ['以下为 A 股规模分层的一种金额参考，边界会随市场总规模变化。指数成分和横截面市值排名可用于动态分类。'], table: {headers: ['规模', '总市值参考', '研究重点'], rows: [
        ['小盘', '低于 200 亿元', '流动性、波动与公司经营风险'],
        ['中盘', '200～1000 亿元', '行业地位与成长空间'],
        ['大盘', '高于 1000 亿元', '盈利稳定性与资金容量'],
      ]}},
      {heading: '在 Metrix 筛选市值区间', steps: [
        '选择多因子选股的总市值或流通市值因子，单位为亿元。',
        '例如总市值 ≥ 200、PE(TTM) 在 0.1～30、ROE ≥ 10%，并按成交额降序排列。',
        '保存不同市值区间的策略，在相同回测假设下比较表现，观察规模暴露、行业集中及成交约束。',
      ]},
      {heading: '股价、限售股与规模暴露', paragraphs: [
        '10 元的股票也可能比 100 元的股票市值更大，例如前者股本 10 亿股、后者股本 5000 万股，市值分别为 100 亿和 50 亿元。还需通过 PE、PB、盈利和成长判断估值。',
        '股东限售、定向增发或股权激励股份尚未解禁时，总股本可能大于流通股本。总市值适合划分公司规模和研究指数配置，流通市值更贴近日常可交易容量及短期供需。',
        '指数可作为动态规模风格参考，例如沪深 300、中证 500 和中证 1000。其成分选择具有各自规则，和固定金额区间并非一一对应。大盘通常有更高资金容量，小盘可能波动更大，应额外检查成交、经营及退市风险。',
        '若研究规模影响，在策略条件中加入评分因子并勾选按市值分层评分。系统按小于200亿、200～1000亿和大于1000亿的市值区间分别计算因子得分。通过回测比较不同规模风格及组合暴露。区间示例为 200～1000 亿元，或总市值 < 200 亿元且满足最低流动性约束。',
      ]},
    ],
  },
  'turnover-guide': {
    title: '换手率与交易活跃度',
    summary: '了解换手率的计算、参考区间及高换手的不同情境，并与量比配合使用。',
    sections: [
      {heading: '换手率怎样计算', formulas: ['换手率 = 成交股数 ÷ 流通股数 × 100%'], paragraphs: [
        '流通股 2 亿股、当日成交 800 万股，对应换手率 4%；流通股 1 亿股、当日成交 500 万股，对应 5%。换手率可以比较不同流通规模的股票，量比则可以衡量同一股票当日交易量相对于近期的变化。',
      ]},
      {heading: '换手率参考区间', table: {headers: ['日换手率', '相对活跃程度'], rows: [
        ['低于 1%', '较低'], ['1%～3%', '平稳'], ['3%～7%', '活跃'], ['7%～10%', '高度活跃'], ['超过 10%', '异常活跃，关注短期波动'],
      ]}, paragraphs: ['这些区间是经验参考。不同规模、板块及上市年限的个股存在不同常态，应同时比较自身历史换手和成交额。']},
      {heading: '高换手结合价格位置观察', bullets: [
        '低位放量并提高换手时，关注是否有持续的需求和价格企稳。',
        '趋势上涨时，温和换手可能支持交易连续性；高位放量滞涨则需要核查卖压。',
        '低换手也可能伴随流动性不足。新上市股票由于流通盘及价格发现机制，换手率往往更高。',
      ]},
      {heading: '量价条件组合示例', table: {headers: ['因子', '条件'], rows: [
        ['换手率（%）', '3～10'], ['量比（5 日）', '≥ 1.5'], ['涨跌幅（%）', '≥ 2'], ['价格', '> MA20（因子模式）'],
      ]}, paragraphs: ['在多因子选股用 AND 连接上述条件，设置所需数据和股票池，再回测成交成本及高换手对收益的影响。']},
      {heading: '相同成交量下的不同换手率', paragraphs: [
        '假设两只股票都成交 1000 万股，A 流通股 5000 万股，B 流通股 10 亿股，换手率分别为 20% 与 1%。因此比较不同股票的成交活跃程度时，要考虑流通盘大小。',
        '高换手与量比大于 2 同时出现，表示股票相对于流通盘及自身近期水平都比较活跃。低位窄幅盘整、连续低换手与缩量可列入观察，但也需检查流动性、基本面及后续放量。高位剧烈换手且价格停滞时需要防范较大波动。',
      ]},
    ],
  },
  'multifactor-model-guide': {
    title: '多因子模型与量化选股原理',
    summary: '了解因子、组合筛选、标准化评分与权重，以及怎样验证模型的有效性。',
    sections: [
      {heading: '从单一特征到因子模型', paragraphs: [
        '金融因子是描述股票共性特征的变量。Fama–French 三因子模型研究市场、规模和价值等风险暴露；选股模型则可以用多种可计算特征来衡量股票并建立排序。',
        '只使用低估值可能产生行业集中或价值陷阱。将估值与盈利质量、趋势或流动性组合，可以研究不同维度的影响。相关性很高的因子容易造成重复计权。',
      ]},
      {heading: '常见因子类别', table: {headers: ['维度', 'Metrix 示例', '含义'], rows: [
        ['估值', 'PE、PB、股息率', '市场定价'], ['财务', 'ROE、营收同比、负债率', '质量及成长'],
        ['规模', '总市值、流通市值', '公司规模'], ['趋势', '均线、MACD、区间收益', '方向及动量'],
        ['量能', '量比、换手率、成交额', '交易活跃程度'], ['股东', '股东户数变化、增持家数', '持股结构变化'],
      ]}},
      {heading: '组合筛选与评分', formulas: ['综合得分 = 各项（因子得分 × 归一化权重）的总和'], paragraphs: [
        '先用条件限定入围范围，再通过权重表达研究偏好。例如选择 0 < PE(TTM) ≤ 30、ROE ≥ 10%，对入围结果设置 PE 升序权重 40、ROE 降序权重 40、量比降序权重 20。',
        '评分方向与指标含义有关。因子值缺失、排序方向和入围池变化都会影响最终评分，需要查看结果的评分明细。',
      ]},
      {heading: '如何验证', steps: [
        '同步足够历史数据，保留研究所需的计算窗口，确认披露日期口径。',
        '用早期样本设计规则，保留其他时间区间检验泛化能力。纳入调仓、停牌、成交及费用约束。',
        '定期比较不同因子权重和基准的表现，监控集中度、交易频率和回撤，避免反复拟合历史噪声。',
      ]},
      {heading: '单因子与多因子的取舍', table: {headers: ['维度', '单因子', '多因子'], rows: [
        ['逻辑', '单项特征排序或过滤', '多项特征共同过滤或加权'],
        ['优势', '容易解释、便于归因', '可覆盖不同风险及收益驱动'],
        ['挑战', '容易集中特定行业或风格', '需判断相关性、权重及数据质量'],
        ['失效风险', '对单个因子表现敏感', '可分散部分因子风险，但仍有过拟合和共同失效风险'],
      ]}},
      {heading: '扩展因子词典', table: {headers: ['研究类别', '示例与作用'], rows: [
        ['行情与波动', '日涨幅、区间收益、振幅；短期动量和价格波动'],
        ['均线及信号', 'MA、EMA、MACD、KDJ、RSI；趋势结构及交叉、背离'],
        ['技术状态', 'BIAS 衡量价格偏离均线，BOLL 描述波动区间，MTM 描述价格动量'],
        ['形态与历史位置', '连续阳线、缩放量天数、价格/PE/PB 的 1、3、5、8、10 年历史分位'],
        ['基本信息', '行业、市场、上市年限、规模、企业性质'],
      ]}, paragraphs: ['这些特征可归入价值、成长、质量、动量、规模和市场情绪等研究方向。多周期分位反映当前值在选定历史样本中的相对排名，0.3 表示约处于较低的 30% 区间。MTM、多周期分位、企业性质和连续缩量均可通过因子编辑器选择。分位以有效历史值中小于或等于当前值的比例计算，完整历史不足时留空；企业性质使用已同步的资料快照。']},
    ],
  },
} satisfies Record<string, HelpArticleContent>

export const enTopics: Record<keyof typeof zhTopics, HelpArticleContent> = {
  'price-diff-guide': {
    title: 'Price spreads and pairs trading',
    summary: 'Study relative prices and mean reversion using absolute spreads, price ratios and Z-scores.',
    sections: [
      {heading: 'Measure relative prices', paragraphs: [
        'Start with companies with comparable businesses and risk exposures, then examine the stability of their historical price relationship. Spreads measure absolute differences and ratios measure relative differences.',
        'If A closes at CNY 30 and B at CNY 20, the spread is CNY 10 and the ratio is 1.5. Align trading dates and price adjustment methods, and assess the stability of the relationship.',
      ], formulas: ['Spread = A close − B close', 'Price ratio = A close ÷ B close', 'Z = (current spread − sample mean) ÷ sample standard deviation']},
      {heading: 'Interpret Z-scores', paragraphs: ['Calculate the Z-score of the spread or ratio to express the distance from its historical mean in standard deviations. A zero sample standard deviation makes the Z-score undefined. These are illustrative reference bands.'], table: {
        headers: ['Z-score', 'Relative historical level'], rows: [
          ['Z > 2', 'Unusually high'], ['1 < Z ≤ 2', 'Elevated'], ['−1 ≤ Z ≤ 1', 'Near typical levels'], ['−2 ≤ Z < −1', 'Below average'], ['Z < −2', 'Unusually low'],
        ],
      }},
      {heading: 'Common spread research scenarios', bullets: [
        'Mean-reversion research: a historical price ratio of 1.5 on average, with sample standard deviation of 0.1 and a latest ratio of 1.73, produces a Z-score of 2.3. Investigate why the relative price is elevated.',
        'Persistent divergence: if the spread keeps moving beyond its historical range, examine company earnings, valuations and industry changes to assess whether the relationship has shifted.',
        'Multiple periods: compare three-month and three-year analyses of the same pair. Review short-term moves and longer-term price relationships while considering sample length.',
      ]},
      {heading: 'Research workflow', steps: [
        'Open Quant analysis → Price spread analysis, search for stocks A and B, and set the period. The default is three years and custom dates are available.',
        'Choose forward-adjusted or unadjusted prices and compare. Review the latest values, means, sample standard deviations and Z-scores, and zoom the chart to study longer and recent moves.',
        'Review earnings, disclosures and sector changes when a deviation emerges. Structural shifts may persist.',
      ], paragraphs: ['Metrix uses only shared sessions with valid trading records. Forward-adjusted prices use consistent corporate actions and are anchored to the last shared session. Incomplete action history is identified when provider-adjusted prices are used. Inspect actual dates and sample counts, and synchronize daily prices in Quant data management if needed. Pairs trading also depends on hedge ratios, fees, short-sale availability and borrowing costs.']},
      {heading: 'Pair selection and relative strength', paragraphs: [
        'Start with comparable businesses, themes and market capitalizations. Examples include China Merchants Bank paired with Ping An Bank, and Kweichow Moutai paired with Wuliangye. Even within a sector, growth and risks may differ.',
        'In a hypothetical pair of China Merchants Bank (A) and Ping An Bank (B), a price-ratio Z-score above 2 indicates that A trades at a higher-than-usual relative price against B in the selected sample. Test the mean-reversion hypothesis before studying convergence. Below −2, investigate a potential recovery in the ratio. A hedged pairs trade typically combines a long position in the relatively cheap leg and a short position in the relatively expensive leg; assess hedge sizing and short-sale availability first.',
        'Each statistical card displays the current value, mean, standard deviation and Z-score. Green denotes typical levels, orange an elevated deviation and red an extreme deviation. The blue spread line uses the left axis and the red ratio line the right. Zoom to examine widening, convergence and sideways periods, and export the daily comparison to inspect absolute price movements.',
        'Search by company name or numeric code, for example 600036 for China Merchants Bank. Persistent deviations warrant a review of earnings expectations, major announcements, sector policy and corporate-action adjustment before reassessing the pair.',
      ]},
    ],
  },
  'volume-price-guide': {
    title: 'Price-volume relationships',
    summary: 'Interpret four price-volume combinations and build research conditions using volume ratios, turnover and trends.',
    sections: [
      {heading: 'Four price-volume combinations', paragraphs: ['Volume measures trading activity and price captures the outcome. Consider both within the prevailing trend.'], table: {
        headers: ['Price', 'Volume', 'Research question'], rows: [
          ['Rising', 'Increasing', 'Activity rises; examine whether the price holds above key levels.'], ['Rising', 'Decreasing', 'Assess momentum, selling pressure and subsequent volume.'], ['Falling', 'Increasing', 'Investigate selling pressure, news and buying support.'], ['Falling', 'Decreasing', 'Assess whether selling is easing, and consider thin liquidity.'],
        ],
      }},
      {heading: 'Volume ratio and turnover rate', formulas: ['5-day volume ratio = daily volume ÷ mean volume of the preceding 5 sessions', 'Turnover rate = traded shares ÷ floating shares × 100%'], paragraphs: [
        'A volume ratio below 1 indicates quieter trading. A reading of 2 means about twice recent volume. During a session, compare matching times using the closing selection same-time volume ratio.',
        'Turnover measures trading activity in the float. Volume surges at lows, in an established trend or near highs can have different interpretations. Check prior prices and several days of volume.',
      ]},
      {heading: 'Build price-volume screens in Metrix', table: {
        headers: ['Scenario', 'Example AND conditions'], rows: [
          ['Volume expansion', 'Volume ratio ≥ 2, daily return ≥ 3%, price > MA20'],
          ['Quiet trend pullback', '20-day return ≥ 5%, price > MA20, volume < 5-day average, daily return ≤ 0%'],
          ['Bounce after a decline', '60-day return ≤ −15%, daily return ≥ 2%, volume ratio ≥ 1.5'],
        ],
      }, paragraphs: ['Sync daily prices and add price, technical and volume factors in custom conditions. Save the strategy and backtest market regimes and transaction costs.']},
      {heading: 'Volume patterns in their price context', paragraphs: ['Rising price with rising volume suggests a price-volume rally; rising price on declining volume suggests a divergence. Falling price on growing volume is a sell-off pattern, while a decline on thin volume may be a quiet pullback. Establish the stock’s location in its historical range and review several sessions, since isolated volume can reflect unusual trading.'], table: {headers: ['Price context', 'Contracting volume', 'Expanding volume'], rows: [
        ['Near lows', 'Selling may ease; liquidity may also be thin', 'Inspect panic selling, buying support and stabilization'],
        ['Within an uptrend', 'Check support during a pullback', 'Check acceleration and possible reversals'],
        ['Near highs', 'Demand may be weakening', 'Watch selling pressure and stalled prices'],
      ]}},
      {heading: 'Reference volume-ratio bands', formulas: ['Intraday volume ratio = average volume per elapsed minute ÷ average volume per minute over the previous 5 sessions'], table: {headers: ['Volume ratio', 'Activity'], rows: [
        ['< 0.8', 'Subdued'], ['0.8–1.5', 'Near usual'], ['1.5–2.5', 'Moderate expansion'], ['2.5–5', 'Strong expansion'], ['> 5', 'Unusually high; check disclosures and volatility'],
      ]}, paragraphs: ['Per-minute intraday ratios, daily five-session ratios and same-time ratios have distinct denominators. Turnover reference bands are below 1%, 1%–3%, 3%–7%, 7%–10% and above 10%. Relative volume measures changes against history while turnover measures participation in the float.']},
      {heading: 'Refine the screening conditions', table: {headers: ['Research idea', 'Additional conditions'], rows: [
        ['Volume expansion', 'Volume ratio ≥ 2, daily return ≥ 3%, close > MA20, and market cap ≥ CNY 10bn'],
        ['Quiet pullback', 'Volume < 5-day average, 5-day average < 10-day average, daily return ≤ 0%, and consecutive falling-volume sessions ≥ 3'],
        ['Low-price bounce', 'Daily return ≥ 2%, volume ratio ≥ 1.5; 1-year price percentile ≤ 0.3, and at least two preceding sessions of contracting volume'],
      ]}, paragraphs: ['Compare volume averages in factor mode. Consecutive falling volume, prior-session volume contractions and historical price percentiles are selectable conditions. Percentiles require adequate adjusted price history.']},
    ],
  },
  'factor-strategies': {
    title: '20 factor-combination research ideas',
    summary: 'Explore value, trend, momentum, technical signals, reversals, ownership and price-volume screens with Metrix factors.',
    sections: [
      {heading: 'Value and earnings quality', paragraphs: ['These are original Metrix screening examples based on the research ideas. Join the conditions in each row with AND and adjust thresholds in backtesting.'], table: {headers: ['Research idea', 'Example conditions'], rows: [
        ['Defensive value', 'PE (TTM) 0.1–15, PB ≤ 1.5, dividend yield ≥ 3%'],
        ['Below book value', 'PB 0.1–1, PE (TTM) > 0, market cap CNY 5–20bn'],
        ['Dividend stability', 'Dividend yield ≥ 4%, ROE ≥ 10%, profit growth ≥ 0%'],
      ]}},
      {heading: 'Trend and momentum', table: {headers: ['Research idea', 'Example conditions'], rows: [
        ['MA alignment', 'Price > MA20, MA20 > MA60, MA60 > MA250'],
        ['Long-term trend recovery', 'Price > MA60, price > MA250, DIF > DEA, volume ratio ≥ 1.5'],
        ['Exponential averages', 'EMA5 > EMA20, MA20 > MA60, price > EMA5'],
        ['Bullish candle streak', 'Bullish candles ≥ 3, 5-day return ≥ 5%, BIAS6 ≤ 10'],
        ['Quiet pullback', '20-day return ≥ 8%, 5-day return −5%–0%, volume below 10-day average, price > MA20'],
      ]}},
      {heading: 'Technical signals', table: {headers: ['Research idea', 'Example conditions'], rows: [
        ['Dual bullish crosses', 'MACD bullish cross = yes, KDJ bullish cross = yes, KDJ J ≤ 80'],
        ['Bullish divergence', '60-day return ≤ −20%, bullish MACD divergence = yes'],
        ['Bollinger upper band', 'Price > BOLL upper, volume > 10-day average, volume ratio ≥ 1.8'],
      ]}},
      {heading: 'Oversold and bottom research', table: {headers: ['Research idea', 'Example conditions'], rows: [
        ['Oversold volume expansion', '20-day return ≤ −15%, RSI6 ≤ 30, volume > 5-day average'],
        ['Negative price deviation', 'BIAS6 ≤ −10, turnover ≥ 2%, volume ratio ≥ 1.2'],
        ['Oversold RSI', 'RSI6 ≤ 25, RSI12 ≤ 30, BIAS6 ≤ −8'],
        ['Lower Bollinger band', 'Price ≤ BOLL lower, 20-day return ≤ −10%, turnover ≥ 1%'],
        ['Low-volume base', 'Volume < 20-day average, 20-day return −20%–−5%, turnover ≥ 0.5%'],
      ]}, paragraphs: ['Oversold, divergence and quiet-volume signals can recur in persistent downtrends. Evaluate fundamentals and maximum backtest drawdown.']},
      {heading: 'Ownership, volume and composite factors', table: {headers: ['Research idea', 'Example conditions'], rows: [
        ['Declining shareholder counts', 'Consecutive count declines ≥ 2, count change ≤ −5%, turnover 1%–5%'],
        ['Volume and momentum', '5-day return ≥ 5%, volume > 10-day average, volume ratio ≥ 1.5'],
        ['Long-average breakout', 'Price > MA250, volume > 20-day average, volume ratio ≥ 2'],
        ['Composite screen and score', 'PE (TTM) 5–30, ROE ≥ 12%, price > MA20, volume ratio ≥ 1.2, then weight ROE, PE and volume ratio'],
      ]}},
      {heading: 'Turn an idea into a testable strategy', steps: [
        'Open custom conditions in Factor Screening. Add the factors, using factor comparison for comparisons between indicators.',
        'Check candidates and missing data. ST and *ST stocks are excluded by default and the stock universe filter is adjustable. Add exchange and size constraints where appropriate. Select the score beside a stock name to view the breakdown.',
        'Backtest multiple historical periods. Compare returns, drawdown, turnover and costs, and record the effects of changes.',
      ]},
      {heading: 'Extended research parameters: value, trends and momentum', paragraphs: [
        'Load the following 20 complete research strategies from the Advanced & specialized strategies tab in Factor Screening, Strategy Library or the backtest selector. Join criteria with AND except for marked OR subgroups. Thresholds are hypotheses to validate under different market, data and risk assumptions.',
        'Multi-period percentiles, annual PE, BIAS12/24, EXPMA12/50, EMA12, MTM, bullish and bearish crosses, divergences, consecutive volume changes, days near lows and ten prior shareholder count changes are selectable. Price and valuation percentiles require sufficient history, and financial and shareholder criteria use records disclosed before the evaluation date. Edit, save and backtest the research templates.',
      ], table: {headers: ['Research idea', 'Full parameter reference', 'Horizon and risk checks'], rows: [
        ['Defensive value', '0 < PE (TTM) ≤ 12, 0 < PB ≤ 1.2, dividend yield ≥ 3.5%, market cap ≥ CNY 20bn, 3-year PE percentile ≤ 0.25, 5-year PE percentile ≤ 0.30', 'Weak or sideways market, medium/long term; check normalized earnings and payouts'],
        ['Below book value', '0 < PB ≤ 0.8, annual PE > 0, market cap CNY 2–10bn, 3-year price percentile ≤ 0.15, BIAS24 ≤ −15, turnover ≥ 1.5%', 'Late weak market, medium/long term; check impairments, solvency and liquidity'],
        ['Dividend stability', 'Yield ≥ 4%, 0 < PE (TTM) ≤ 15, market cap ≥ CNY 30bn, 3-year shareholder count percentile ≤ 0.5, 60-day return −10% to 20%', 'Across regimes, long term; verify free cash flow and dividend policy'],
        ['MA alignment', 'Price > MA20 > MA60 > MA250 (three comparisons), bullish MA alignment, BIAS24 ≥ −5, 20-day return ≥ 5%, turnover ≥ 2%', 'Strong trends, short/medium term; monitor trend breakdown and MA compression'],
        ['Long-term trend recovery', 'Price above MA60 and MA250, EXPMA12 > EXPMA50, volume > 20-day average, DIF > DEA, 5-day return ≥ 3%, volume ratio ≥ 1.5', 'Early or mid uptrend, medium term; check sustained breakout'],
        ['Exponential averages', 'EXPMA12 > EXPMA50, MA20 > MA60, price > EMA12, 5-day return ≥ 1%, turnover ≥ 1.5%', 'Strong sideways or rising markets, medium term; validate both average systems'],
        ['Bullish candle streak', 'Bullish candles ≥ 3 days, 5-day return ≥ 8%, BIAS6 ≤ 20, volume > 5-day average, turnover ≥ 3%, volume ratio ≥ 1.5', 'Strong markets, higher short-term risk; track price extension and drawdown'],
        ['Quiet pullback', '20-day return ≥ 10%, 5-day return −5% to 0%, BIAS12 −10 to 3, volume contractions ≥ 3 days, volume below 10-day average, price > MA20', 'Firm sideways market, short term; check trend and stabilization'],
      ]}},
      {heading: 'Extended research parameters: signals, reversals and bottoms', table: {headers: ['Research idea', 'Full parameter reference', 'Horizon and risk checks'], rows: [
        ['Dual bullish crosses (three-signal extension)', 'Bullish MACD, KDJ and RSI crosses, KDJ J ≤ 80, 5-day return ≥ 0%, turnover ≥ 1.5%', 'Sideways or rebound, short term; verify signal timing and costs'],
        ['Bullish divergence', '1-year price percentile ≤ 0.3, BIAS24 ≤ −10, volume contractions ≥ 3 days; OR subgroup: any bullish divergence in MACD, KDJ or RSI (standard or 60-day version)', 'Late decline, medium term; confirm with prices and fundamentals'],
        ['Bollinger upper band', 'Upper-band breakout, BIAS6 ≥ 3, volume > 10-day average, volume ratio ≥ 1.8, turnover ≥ 3%, market cap ≤ CNY 50bn', 'Breakout markets, higher short-term risk; assess failed breakouts'],
        ['Oversold volume expansion', '20-day return ≤ −15%, 1-year price percentile ≤ 0.2, RSI6 ≤ 30, BIAS12 ≤ −15, BIAS24 ≤ −10, turnover ≥ 2%, volume > 5-day average, market cap ≥ CNY 3bn', 'After steep declines, high short-term risk; investigate deteriorating fundamentals'],
        ['Negative price deviation', 'BIAS6 ≤ −12, BIAS12 ≤ −10, BIAS24 ≤ −8, turnover ≥ 2%, volume > 5-day average, market cap ≥ CNY 3bn', 'After a sharp drop; test 3–8 sessions and continued-decline risk'],
        ['Oversold RSI', 'RSI6 ≤ 25, RSI12 ≤ 30, BIAS6 ≤ −8, volume contractions ≥ 2 days, turnover ≥ 1.5%, market cap ≥ CNY 3bn', 'Panic markets, high short-term risk; check stabilization'],
        ['Lower Bollinger band', 'Lower-band touch, BIAS24 ≤ −8, volume contractions ≥ 2 days, days at lows ≥ 5, turnover ≥ 1%, 20-day return ≤ −10%', 'Late downtrend, high short-term risk; verify price-volume changes'],
        ['Low-volume base', 'Days at lows ≥ 8, volume contractions ≥ 4 days, volume < 20-day average, 20-day return −20% to −5%, turnover ≥ 0.5%, market cap ≥ CNY 2bn', 'Late weak market, medium/long term; examine liquidity and business risk'],
      ]}},
      {heading: 'Extended research parameters: ownership, breakouts and composite screens', table: {headers: ['Research idea', 'Full parameter reference', 'Horizon and risk checks'], rows: [
        ['Declining shareholder counts', 'Latest three comparable periods with count changes ≤ −5%, −5% and −3% respectively, 3-year count percentile ≤ 0.3, turnover 1%–5%, 20-day return ≥ 0%', 'Medium/long term; use disclosure dates and check share capital changes'],
        ['Volume and momentum', '5-day return ≥ 5%, volume expansion ≥ 2 days, volume > 10-day average, volume ratio ≥ 1.5, MTM ≥ 0, turnover ≥ 3%, bullish candles ≥ 2 days', 'Strong markets, short term; monitor sustained activity'],
        ['Long-average breakout', 'Price > MA250, EXPMA12 > EXPMA50, volume > 20-day average, volume ratio ≥ 2, turnover ≥ 3%, 20-session rising days ≥ falling days, 10-day return ≥ 5%, market cap ≤ CNY 30bn', 'Early or mid uptrend, medium term; check breakout and retest'],
        ['Composite screen and score', 'PE (TTM) 5–40, PB ≤ 5, 3-year PE percentile ≤ 0.6, price > MA20, EXPMA12 > EXPMA50, DIF > DEA, turnover ≥ 1.5%, volume > 10-day average; OR subgroup: at least one bullish MACD, KDJ or RSI cross', 'Flexible horizon; compare weights, drawdowns and costs'],
      ]}, paragraphs: ['Use a combined valuation, trend, liquidity and signal screen as a starting filter, then save specialized strategies for comparison. Calculate historical percentiles using data available as of the analysis date. Define whether band touches and breakouts refer to same-session or cross-session events, and specify the observation window for day counts. Avoid selecting thresholds with hindsight.']},
    ],
  },
  'pe-pb-guide': {
    title: 'PE and PB valuation ratios',
    summary: 'Understand valuation multiples, earnings periods, asset quality and historical valuations to build value screens.',
    sections: [
      {heading: 'Calculate PE and PB', formulas: ['PE = share price ÷ earnings per share (EPS)', 'PB = share price ÷ book value per share'], paragraphs: [
        'A stock priced at CNY 20, with EPS of CNY 2 and book value of CNY 10, has a PE of 10 and PB of 2. PE depends on earnings sustainability and PB on the economic value of equity.',
      ], table: {headers: ['PE basis', 'Earnings figure'], rows: [
        ['Trailing annual', 'Last completed fiscal year'], ['Forward', 'Forecast earnings'], ['TTM', 'Actual earnings over the latest twelve months'],
      ]}},
      {heading: 'Interpret valuation levels', bullets: [
        'Negative PE usually indicates losses. Peak earnings in cyclical industries can temporarily depress PE.',
        'PB below 1 indicates a discount to book value. Investigate asset impairments and debt capacity.',
        'PB often matters for banks and capital-intensive companies. Light-asset industries require context about brands, research and cash flow. Compare peers and the company’s valuation history.',
      ]},
      {heading: 'Combine value with profitability', table: {headers: ['Research objective', 'Custom conditions'], rows: [
        ['Value', '0 < PE (TTM) ≤ 15, 0 < PB ≤ 2'],
        ['Value and quality', '0 < PE (TTM) ≤ 20, ROE ≥ 12%'],
        ['Growth valuation', 'PE (TTM) > 0, revenue growth ≥ 15%, profit growth ≥ 10%'],
      ]}, paragraphs: ['Run the screen and open Deep Research to examine valuation percentiles, peer comparisons and long-term earnings.']},
      {heading: 'Capitalization-based formulas and historical examples', formulas: ['PE = market capitalization ÷ earnings attributable to common shareholders', 'PB = market capitalization ÷ corresponding book equity', 'Book equity = assets − liabilities'], paragraphs: ['With constant annual earnings that are fully distributable, PE gives an intuitive measure of price relative to one year’s profits. Actual payback depends on distributions, growth and the time value of money. PB of one corresponds to book equity, and PB below one indicates a book-value discount. The figures below are illustrative historical closing data dated August 7, 2026, using the valuation readings displayed on that date.'], table: {headers: ['Company', 'Close (CNY)', 'PE (TTM)', 'PB'], rows: [
        ['Ping An Bank', '11.19', '5.04', '0.48'], ['Ping An Insurance', '53.38', '7.28', '0.98'], ['Kweichow Moutai', '1309.22', '19.79', '7.03'],
      ]}},
      {heading: 'Interpret valuation combinations', table: {headers: ['Combination', 'Research focus'], rows: [
        ['Low PE and low PB', 'Deep value: examine realizable asset values and stable earnings'],
        ['Low PE and high ROE', 'Quality value: examine profitability, growth and pricing'],
        ['Low PB and high ROE', 'Banks and capital-intensive sectors: assess asset quality, capital adequacy and bad debts'],
        ['High PE and high growth', 'Growth research: future growth and cash flow must support the premium'],
      ]}, paragraphs: ['For cyclical steel, coal and shipping companies, consider earnings across the cycle. Internet, software and research-intensive companies often have important intangibles absent from their book equity. Try 0 < PE (TTM) ≤ 15 and ROE ≥ 12%, optionally 0 < PB ≤ 2, then sort by descending ROE and check valuation history.']},
    ],
  },
  'roe-guide': {
    title: 'Return on equity (ROE)',
    summary: 'Measure profitability relative to shareholders’ equity, assess the drivers of high ROE and verify sustainability.',
    sections: [
      {heading: 'Calculate ROE', formulas: ['ROE = net profit ÷ average equity × 100%', 'DuPont analysis: ROE = net margin × asset turnover × equity multiplier'], paragraphs: [
        'CNY 1.5bn of profit on average equity of CNY 10bn produces ROE of 15%. Align reporting periods, annualization and equity definitions. Thresholds such as 12% or 20% are research choices that depend on industry.',
      ]},
      {heading: 'Investigate what drives high ROE', table: {headers: ['Potential driver', 'Verify with'], rows: [
        ['High financial leverage', 'Debt ratio, interest coverage and equity'],
        ['Unusual one-period profits', 'Adjusted earnings and multi-year ROE'],
        ['Low cash conversion', 'Operating cash flow, receivables and profit'],
      ]}},
      {heading: 'Combine quality and valuation', steps: [
        'Sync historical financials and run the High ROE preset, or add ROE ≥ 15% and year-on-year profit growth ≥ 0%.',
        'Choose a sector-appropriate debt constraint and positive PE (TTM) range to combine quality and valuation.',
        'In Deep Research, examine annual ROE and operating cash flow for unusual earnings or equity balances.',
      ], paragraphs: ['Financial institutions and manufacturing companies have different capital structures, so debt thresholds depend on industry.']},
      {heading: 'ROE levels and persistence', table: {headers: ['ROE band', 'Interpretation'], rows: [
        ['> 20%', 'High return on equity; verify competitive advantages and leverage'], ['12%–20%', 'Strong profitability'], ['8%–12%', 'Moderate; compare with industry peers'], ['< 8%', 'Investigate capital efficiency and scope for improvement'],
      ]}, paragraphs: ['Persistent returns may reflect pricing power, brands, patents or efficient operations. Compare peers and performance across cycles. For a historical illustration, Kweichow Moutai’s 2025 profit of CNY 82.32bn divided by year-end equity of CNY 253.96bn gives approximately 32.4%. This simple ending-equity estimate can differ from formally reported weighted-average ROE. Historical TTM illustrations include Chongqing Brewery at about 65% and Dongfang Precision at about 44%; review their equity balances and sources of profit before comparing different reporting methods.']},
      {heading: 'Multi-year quality constraints', table: {headers: ['Research approach', 'Conditions and verification'], rows: [
        ['Earnings quality', 'One-year ROE ≥ 15%; confirm each of the past three years ≥ 12% and each of the past five years ≥ 10%; debt ratio ≤ 60% as an illustrative nonfinancial-company constraint'],
        ['Quality and value', 'Meet the quality conditions, add 0 < PE (TTM) ≤ 20, and check that the five-year historical PE percentile ≤ 0.5'],
      ]}, paragraphs: ['Load the Long-term ROE and Low Valuation template, or configure latest annual ROE, minimum annual ROE over three and five years, debt ratio, PE and the five-year PE percentile in Factor Screening. Minimum annual ROE requires consecutive annual reports and excludes any year below the threshold.']},
    ],
  },
  'main-capital-guide': {
    title: 'Major investors and fund flows',
    summary: 'Understand institutional and active investors, estimated trading flows and reported ownership changes.',
    sections: [
      {heading: 'Typical market participants', table: {headers: ['Participants', 'Research focus'], rows: [
        ['National funds (Huijin, China Securities Finance)', 'Long-term or countercyclical allocations and reported changes'],
        ['Pensions, insurers and QFII investors', 'Long-term fundamental research and allocation changes'],
        ['Public funds, private funds, brokerage asset managers', 'Sector exposure, purchases and rebalancing'],
        ['Stock Connect investors', 'Cross-border activity and disclosures'],
        ['Short-term traders', 'Brokerage seats, active themes and exchange rankings'],
        ['Large individual investors', 'Public position sizes and concentration, such as multi-million-yuan holdings'],
      ]}, paragraphs: ['Major investors commonly describes institutional and individual participants whose trading or holdings can materially affect liquidity and prices. Their investment horizons, position sizes and market impact vary across stocks and conditions.']},
      {heading: 'Interpret estimated net inflows', formulas: ['Estimated net flow = large trades classified as buyer-initiated − large trades classified as seller-initiated'], paragraphs: [
        'Every executed transaction has a buyer and a seller. Trading-flow indicators use rules based on price, quotes and order size to estimate direction. Data providers may use different size thresholds and trade classification methods.',
        'If buyer-initiated large trades total CNY 320m and seller-initiated large trades total CNY 260m, the estimated net inflow is CNY 60m. Compare it with total turnover, successive sessions, stock prices and sector trends.',
      ]},
      {heading: 'Cross-check different evidence', bullets: [
        'Compare consecutive changes in shareholder counts and top-ten float ownership to study share distribution.',
        'Verify simultaneous increases by long-term holders against company disclosures.',
        'Review price-volume data, sector flows, margin balances and market trends, including timestamps and sources.',
      ], paragraphs: ['Trading-flow estimates depend on trade direction and order-size classification. Splitting orders changes the estimate. Disclosed ownership also arrives with a reporting lag, and aggregate position changes provide limited evidence about future prices.']},
      {heading: 'Research flows and holdings in Metrix', steps: [
        'Review sector returns and estimated major-investor net flows in Sector Rotation. Inspect candidates in Market Workbench.',
        'Open Major Holdings, choose a reporting period and holder type, and review increase and decrease rankings.',
        'In Factor Screening, test holders with increases ≥ 2, consecutive shareholder count declines ≥ 2, and shareholder count change ≤ −5%.',
      ], paragraphs: ['Open Quant Analysis → Capital Flows to review northbound turnover, historical buy/sell and net buying, financing and lending balances for markets or individual stocks, and net financing purchases. From August 19, 2024, northbound daily buy/sell disclosure changed. Subsequent net buying is blank while turnover remains available.']},
      {heading: 'Four dimensions of fund activity', table: {headers: ['Dimension', 'Research method'], rows: [
        ['Shareholder counts', 'Compare successive count changes with price location when share capital is stable'],
        ['Top-ten float holders', 'Check institutional float ownership and changes among pensions, insurers, QFII investors and funds'],
        ['Long-term additions', 'Count categories with position increases among social security funds, pensions, insurers, QFII investors and broker asset managers'],
        ['Cross-border and leveraged trading', 'Check the source and reporting period of Stock Connect net buying and margin or short balances; repayments and settlements can also affect balances'],
      ]}, paragraphs: ['Large holders may build, maintain and reduce positions. Combine price, volume and position disclosures to understand the context. Exchange trading rankings typically arrive after the close. Institutions can also misjudge opportunities or sell into rallies, so assess ownership alongside valuation, trends and risk.']},
      {heading: 'Illustrative ownership concentration thresholds', table: {headers: ['Research dimension', 'Threshold'], rows: [
        ['Combined top-ten float ownership', '≥ 40%'], ['Long-term investor categories increasing', '≥ 2'],
        ['Consecutive shareholder count declines', '≥ 2 reporting periods'], ['Latest period count change', '≤ −5%'], ['Previous period count change', '≤ −5%'],
      ]}, paragraphs: ['Load the Ownership Concentration analysis template in Factor Screening to apply all five conditions together. Long-term investor additions count identified social security, pension, insurance, QFII and broker categories once each. Combined top-ten floating ownership uses available disclosed records with complete ratios.']},
      {heading: 'Use Capital Flows', steps: [
        'Select start and end dates, with approximately three months as the default. The northbound chart and table display trading totals and available buy/sell amounts by session. Use the historical range button to view net buying before the August 2024 disclosure change.',
        'Review financing and securities lending for Shanghai, Shenzhen, Beijing or the available market total. Search a stock for its disclosed financing balance, lending balance, combined balance, purchases, repayments and net financing purchases. Compare with price and ownership changes.',
        'Export amounts and dates and check coverage. Missing net buying, ineligible securities or absent source observations appear as blanks.',
      ]},
    ],
  },
  'shareholder-guide': {
    title: 'Top floating shareholders and shareholder counts',
    summary: 'Read shareholder lists, ownership percentages, reporting-period changes and concentration trends.',
    sections: [
      {heading: 'Three ownership datasets', table: {headers: ['Dataset', 'Interpretation'], rows: [
        ['Top ten shareholders', 'Includes ownership of restricted shares'],
        ['Top ten floating shareholders', 'Focuses on freely tradable shares and the ownership structure of the float'],
        ['Shareholder count', 'Registered holders at the reporting date, used to study concentration changes'],
        ['Institutional ownership changes', 'Track additions and reductions by pensions, insurers, QFII and brokers'],
      ]}, formulas: ['Float holding ratio = shares held ÷ floating shares × 100%', 'Count change = (current count ÷ previous count − 1) × 100%']},
      {heading: 'Read disclosure changes', bullets: [
        'Compare holder type, share count, ownership ratio, new entries, increases, decreases and exits over consecutive periods.',
        'Falling counts may indicate concentration among fewer accounts. Rising counts may indicate dispersal. Compare these trends with price and volume.',
        'Changes in share capital, stock distributions and ranking thresholds can affect the list and its ratios. A holder that drops out of the top ten may retain shares.',
      ], paragraphs: ['For instance, a decline from 80,000 to 60,000 shareholders is a 25% reduction. If the float is unchanged and the top ten floating shareholders’ combined share rises from 30% to 35%, investigate increased concentration by reviewing individual position changes and disclosures.']},
      {heading: 'Research individual stocks and screen the market', steps: [
        'Search a company in Deep Research and review ownership changes and disclosures. Check the reporting and publication dates.',
        'Sync ownership data. In Factor Screening, add consecutive count declines ≥ 2, count change ≤ −5% and institutional float ownership conditions.',
        'Use Major Holdings to inspect the relevant investors and position changes. Verify valuation, cash flow and price context for the candidates.',
      ]},
      {heading: 'Holder categories and ownership changes', table: {headers: ['Holder category', 'Research focus'], rows: [
        ['Social security and pension funds', 'Continuity of long-term allocations'],
        ['Insurers and QFII investors', 'Financial quality, allocation choices and position changes'],
        ['Brokers and public funds', 'Rebalancing and industry exposures'],
        ['Corporate and industrial holders', 'Controlling shareholder disclosures, disposals and restricted shares'],
        ['Individuals and notable private investors', 'Persistence, concentration and price context'],
      ]}, paragraphs: ['Higher combined top-ten float ownership may indicate concentration in fewer accounts. Check average holdings per account and list changes. Compare the current quarter with both the preceding quarter and the same quarter a year earlier. Consider additions alongside reductions, particularly major corporate shareholder disposals.']},
      {heading: 'Interpret count changes in context', table: {headers: ['Price and shareholder context', 'Research question'], rows: [
        ['Low-price consolidation with falling counts', 'Shares may have concentrated in fewer accounts; check disclosed positions and stabilization'],
        ['Uptrend with declining counts', 'Ownership structure may be changing; assess trend persistence'],
        ['Stalled high prices with rapidly rising counts', 'Investigate dispersion and reductions by large holders'],
      ]}, paragraphs: ['Dividends, stock distributions, issuance, lock-up expirations and changes to reporting scope may require separate explanations. Combine consecutive count declines ≥ 2, latest and previous count changes ≤ −5%, top-ten float ownership ≥ 40% and increasing long-term investor categories ≥ 2 in one screen.']},
    ],
  },
  'market-cap-guide': {
    title: 'Market capitalization and size factors',
    summary: 'Understand company size, float value, and how size segments affect style and liquidity.',
    sections: [
      {heading: 'Calculate capitalization', formulas: ['Market cap = share price × total shares', 'Float cap = share price × floating shares'], paragraphs: [
        'At CNY 25 per share, 400m total shares and 200m freely tradable shares imply market cap of CNY 10bn and float cap of CNY 5bn. Assess company size alongside financials and valuation.',
      ]},
      {heading: 'Illustrative size segments', paragraphs: ['These A-share size bands are illustrative and move with market capitalization over time. Index membership and cross-sectional capitalization rankings offer dynamic alternatives.'], table: {headers: ['Size', 'Market cap reference', 'Research focus'], rows: [
        ['Small', 'Below CNY 20bn', 'Liquidity, volatility and business risk'],
        ['Mid', 'CNY 20–100bn', 'Sector position and growth potential'],
        ['Large', 'Above CNY 100bn', 'Earnings stability and trading capacity'],
      ]}},
      {heading: 'Screen market cap in Metrix', steps: [
        'Choose market cap or float cap in Factor Screening. Both use units of CNY 100m.',
        'For example, set market cap ≥ 200, PE (TTM) 0.1–30, ROE ≥ 10%, and sort by traded value descending.',
        'Save strategies with different size ranges and compare them under the same backtest assumptions, monitoring sector exposure and execution constraints.',
      ]},
      {heading: 'Share prices, restricted shares and size exposure', paragraphs: [
        'A CNY 10 stock with one billion shares has a market value of CNY 10bn, while a CNY 100 stock with 50m shares has market value of CNY 5bn. PE, PB, profitability and growth help assess valuation.',
        'Lock-ups, private placements and unvested equity incentives can make total shares exceed floating shares. Market cap helps describe company size and index exposure, while float cap helps assess tradable capacity and near-term supply and demand.',
        'The CSI 300, CSI 500 and CSI 1000 offer dynamic size-style references with distinct constituent rules. Large companies generally have higher trading capacity. Smaller firms may have greater volatility and require review of liquidity, business and delisting risks.',
        'Enable Size-stratified scoring in strategy conditions with factor weights to rank within capitalization bands below CNY 20bn, CNY 20–100bn and above CNY 100bn. Compare size exposure in backtests. Test whether observed returns mainly reflect size. Example universes include CNY 20–100bn or below CNY 20bn with a minimum liquidity constraint.',
      ]},
    ],
  },
  'turnover-guide': {
    title: 'Turnover rate and trading activity',
    summary: 'Calculate turnover, interpret reference bands, and combine turnover with relative volume and price context.',
    sections: [
      {heading: 'Calculate the turnover rate', formulas: ['Turnover rate = traded shares ÷ floating shares × 100%'], paragraphs: [
        'If 8m shares trade against a float of 200m shares, turnover is 4%. If 5m shares trade against a 100m-share float, turnover is 5%. Turnover compares stocks with different floats. The volume ratio compares a stock’s activity with its recent history.',
      ]},
      {heading: 'Illustrative turnover bands', table: {headers: ['Daily turnover', 'Trading activity'], rows: [
        ['Below 1%', 'Quiet'], ['1%–3%', 'Steady'], ['3%–7%', 'Active'], ['7%–10%', 'Very active'], ['Above 10%', 'Unusually active, inspect short-term volatility'],
      ]}, paragraphs: ['Typical activity varies by stock size, sector and listing age. Compare the stock’s own history and traded value as well.']},
      {heading: 'Consider price context', bullets: [
        'At low prices, increasing turnover and volume may warrant a review of sustained demand and stabilization.',
        'During an uptrend, moderate turnover can support continuity. Heavy trading that fails to lift prices near highs warrants a review of selling pressure.',
        'Low turnover may come with poor liquidity. New listings often trade more actively because of float size and price discovery.',
      ]},
      {heading: 'Example volume and turnover screen', table: {headers: ['Factor', 'Condition'], rows: [
        ['Turnover rate (%)', '3–10'], ['Volume ratio (5 sessions)', '≥ 1.5'], ['Daily change (%)', '≥ 2'], ['Price', '> MA20 (factor comparison)'],
      ]}, paragraphs: ['Join the conditions with AND in Factor Screening, define the stock universe, and backtest transaction costs and turnover effects.']},
      {heading: 'The same volume can imply different turnover', paragraphs: [
        'If two stocks each trade 10m shares, one with a 50m-share float has 20% turnover while one with a 1bn-share float has 1%. Always consider float size when comparing trading activity across stocks.',
        'High turnover combined with a volume ratio above 2 indicates elevated activity relative to both the float and recent trading. Narrow low-price consolidation, persistent low turnover and shrinking volume can be researched alongside liquidity, fundamentals and later volume expansion. High turnover with stalled prices near highs warrants attention to volatility.',
      ]},
    ],
  },
  'multifactor-model-guide': {
    title: 'Multi-factor models and quantitative screening',
    summary: 'Understand factors, combined conditions, normalized scores, weights and model validation.',
    sections: [
      {heading: 'From individual factors to a model', paragraphs: [
        'Financial factors describe common stock characteristics. The Fama–French three-factor model studies market, size and value exposures. A stock selection model can use multiple measurable features to evaluate and rank candidates.',
        'A low valuation screen can produce sector concentration or value traps. Combine valuation with profitability, trend or liquidity to study distinct dimensions. Highly correlated factors may double-count an exposure.',
      ]},
      {heading: 'Common factor categories', table: {headers: ['Dimension', 'Metrix examples', 'Research focus'], rows: [
        ['Valuation', 'PE, PB, dividend yield', 'Market pricing'], ['Financial', 'ROE, revenue growth, debt ratio', 'Quality and growth'],
        ['Size', 'Market cap, float cap', 'Company scale'], ['Trend', 'Moving averages, MACD, returns', 'Direction and momentum'],
        ['Volume', 'Volume ratio, turnover, traded value', 'Trading activity'], ['Ownership', 'Shareholder count change, holders with increases', 'Ownership changes'],
      ]}},
      {heading: 'Combine screening and scoring', formulas: ['Composite score = sum of (factor score × normalized weight) across factors'], paragraphs: [
        'Define candidate eligibility first, then choose scoring weights. For example, screen for 0 < PE (TTM) ≤ 30 and ROE ≥ 10%, and assign weights of 40 to ascending PE, 40 to descending ROE and 20 to descending volume ratio.',
        'Score direction depends on the factor. Missing values, sorting direction and changes in the candidate universe can affect rankings. Review the scoring breakdown.',
      ]},
      {heading: 'Validate the model', steps: [
        'Sync sufficient historical data, including the indicator lookback windows, and verify disclosure timing.',
        'Design rules on an early sample and hold out other periods for validation. Account for rebalancing, suspensions, execution constraints and fees.',
        'Periodically compare factor weights and benchmark performance. Track concentration, turnover and drawdown to reduce overfitting to historical noise.',
      ]},
      {heading: 'Single-factor and multi-factor trade-offs', table: {headers: ['Dimension', 'Single factor', 'Multiple factors'], rows: [
        ['Logic', 'Rank or filter by one characteristic', 'Combine eligibility conditions or weighted signals'],
        ['Strength', 'Easy to explain and attribute', 'Covers different risk and return drivers'],
        ['Challenge', 'May concentrate in a sector or style', 'Requires attention to correlation, weights and data quality'],
        ['Failure risk', 'Sensitive to one factor’s performance', 'May diversify factor risk; overfitting and common failures remain possible'],
      ]}},
      {heading: 'Extended factor dictionary', table: {headers: ['Research category', 'Examples and use'], rows: [
        ['Prices and volatility', 'Daily and period returns, amplitude; short-term momentum and price variability'],
        ['Averages and signals', 'MA, EMA, MACD, KDJ and RSI; trends, crosses and divergences'],
        ['Technical states', 'BIAS measures distance from an average, BOLL describes a volatility envelope, MTM measures price momentum'],
        ['Patterns and historical positions', 'Bullish candles, days of volume expansion or contraction, and 1-, 3-, 5-, 8- and 10-year price, PE and PB percentiles'],
        ['Company attributes', 'Sector, exchange, listing age, size and ownership structure'],
      ]}, paragraphs: ['These characteristics span value, growth, quality, momentum, size and sentiment. A historical percentile is the relative rank of a value in a selected lookback sample; 0.3 denotes approximately the lowest 30%. Select MTM, multi-period percentiles, company ownership nature and consecutive volume contractions in Factor Screening. Percentiles use the share of valid historical values at or below the current value and remain blank if history is insufficient. Ownership nature uses synchronized observation-date snapshots.']},
    ],
  },
}
