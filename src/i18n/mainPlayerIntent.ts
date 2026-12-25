import type {PreviewImage} from '../data/productPreviews'
import type {HelpArticleContent} from './help'

const imageSizes = {
  gapReversal: [705, 554],
  gapFailure: [550, 408],
  fishingPattern: [683, 611],
  fishingIllustration: [591, 415],
  fishingFailure: [826, 612],
  falseBearish: [1051, 611],
  falseBearishFailure: [789, 585],
  intradayVolume: [658, 457],
  volumeContraction: [1015, 474],
  secondLimitUp: [511, 610],
  marketReview: [1871, 481],
  controlledStock: [1398, 464],
  lowVolumeEntry: [666, 596],
  highVolumeExit: [764, 514],
} as const

function figure(name: keyof typeof imageSizes, caption: string): PreviewImage {
  return {src: 'help/main-player-intent/' + name + '.jpg', size: imageSizes[name], caption}
}

const gapExamples = [
  ['中X公司', '2024.8.27–9.27'],
  ['中XX创', '2025.4.3–4.10'],
  ['有XX材', '2026.3.23–4.8'],
  ['许XX气', '2022.4.25–2022.4.28'],
]
const falseBearishExamples = [
  ['移XX讯', '2026.8.13'],
  ['凯X英', '2024.10.8'],
  ['宁XXX', '2019.11.6'],
  ['通XX疗', '2017.10.11'],
]

export const zhMainPlayerIntent: HelpArticleContent = {
  title: '识别主力意图',
  summary: '主力机构操盘方法及实盘操作技巧讲解（2026 年 12 月）。结合 K 线、成交量和分时图，复盘「分手快乐」「钓鱼理论」「假阴真阳」及其失败案例。',
  sections: [
    {
      heading: '一、分手快乐',
      table: {headers: ['案例', '观察区间'], rows: gapExamples},
      figure: figure('gapReversal', '红圈标出先后出现的向下缺口和向上缺口，下方为同期成交量。'),
      subsections: [
        {heading: '分手快乐规律', steps: [
          'K 线语言发生异动，导致「分手」。',
          'K 线图由向下的缺口和向上的缺口组成。',
          '缺口形成过程中伴随成交量放大。',
          '随后回调时成交量缩小，主力惜售，意图暴露。这是机构惯用的手段。',
        ]},
        {heading: '作业', paragraphs: ['按以上四点要求复习「分手快乐」牛股，寻找下一只可能出现「分手快乐」形态的股票。']},
        {
          heading: '分手快乐失败案例分析',
          paragraphs: ['中XX讯（2026.3.23–4.8）、蔚XX芯（2020.2.3–2.12）。'],
          bullets: ['主力洗盘或建仓时间长。', '主流资金或机构参与不多，实力不强。'],
          figure: figure('gapFailure', '两个缺口出现后，股价短暂反弹，随后沿红色箭头方向连续下跌。'),
        },
      ],
    },
    {
      heading: '二、钓鱼理论',
      paragraphs: [
        '这是一种知道的人不多的经典战法。周期略长，以周或月计。讲义认为盈利可观，若公司基本面转暖，成功概率超过七成。',
        '需要防范的风险包括基本面恶化且不可逆转、放量跌破「湖面」和系统性风险。',
      ],
      figure: figure('fishingPattern', '上涨段为「鱼竿」，回落段为「鱼线」。股价回到「湖面」时，红圈下方的成交量明显收缩。'),
      subsections: [
        {
          heading: '钓鱼理论规律',
          steps: [
            '基本面改善，股价快速上涨，形成「鱼竿」。',
            '耐心等待股价下跌，回落过程形成「鱼线」。',
            '股价下跌至前期启动平台，即「湖面」。',
            '出现单针探底 K 线组合，伴随成交量极度萎缩。',
          ],
          figure: figure('fishingIllustration', '钓鱼示意图中，鱼线从竿尖落回湖面。'),
        },
        {heading: '作业', paragraphs: ['熟练掌握钓鱼理论，寻找未来符合要求、能「钓大鱼」的股票。']},
        {
          heading: '钓鱼理论失败案例分析',
          paragraphs: ['立XX密（2026.9.15）、科XX飞（2026.6.8）。'],
          bullets: ['基本面或市场环境恶化。', '市场资金风格发生漂移。', '成交量大小不规则，出现异常。'],
          figure: figure('fishingFailure', '股价冲高后放量下跌，随后继续走低。'),
        },
      ],
    },
    {
      heading: '三、假阴真阳',
      table: {headers: ['案例', '观察日期'], rows: falseBearishExamples},
      figure: figure('falseBearish', '长期横盘后，股价向上跳空，右侧出现高开低走的阴线，成交量明显放大。'),
      subsections: [
        {heading: '假阴真阳规律', steps: [
          '主力意图暴露，要做股票了。',
          '多发生于相对底部。',
          '意图暴露后等待时间较长，主力边吸货边洗盘。',
          '这是机构惯用的手法。',
        ]},
        {heading: '作业', paragraphs: ['熟练掌握假阴真阳方法，找出今后潜在的牛股。']},
        {
          heading: '假阴真阳失败案例分析',
          paragraphs: ['厦XX份（2024.4.15）、建XX械（2026.8.26）、中XX融（2020.7.16）。'],
          bullets: ['业绩亏损或基本面恶化。', '下降趋势未变，尚未横盘。', '市场审美出现漂移。', '属于庄股，K 线语言不自然。'],
          figure: figure('falseBearishFailure', '红圈中的异动出现在下降趋势中，股价随后继续下行。'),
        },
        {heading: '战法常见的失败情形', bullets: [
          '基本面发生恶化。',
          '趋势依旧向下，投资者出现误判，等待时间过长导致心态崩溃。',
          '市场风格和审美发生漂移，股东实力弱。',
          '市场系统性风险来临。',
          '珍爱财富，远离庄股。',
        ]},
      ],
    },
    {
      heading: '四、如何寻找主力痛点？',
      bullets: [
        '选择行业和市场热点股票，成功率高。',
        '主力痛点往往在分时图上。',
        '选择放量上攻后的休息过程。',
        '缩量买入后，等待放量赚钱。',
        '对基本面了解越深，成功概率越高。',
      ],
      figure: figure('intradayVolume', '两次分时上攻之间，红框标出了成交量收缩的时段。'),
      subsections: [{
        heading: '主力痛点案例分析',
        figure: figure('volumeContraction', '早盘放量上攻后，股价横向整理。图中将随后长时间缩量的区域标为「主力痛点」。'),
      }],
    },
    {
      heading: '五、短线龙头战法',
      steps: [
        '从分时图中寻找短时间内涨停的强势股。',
        '观察板块是否整体启动。板块整体启动明显，说明成功率高。',
        '耐心等待第二个涨停板。',
        '以第二个涨停板的价格为参照。',
        '第三日分时图放量突破第二日涨停板价格时，视为买点。',
      ],
      figure: figure('secondLimitUp', '龙头战法示例包括兴化股份（21.2.23）和热景生物（4.14）。图中白圈和箭头标出价格与成交量的变化。'),
    },
    {
      heading: '六、我是如何复盘的？',
      steps: [
        '打开股票软件，输入 60 并按回车，查看两市排行榜。从第一只股票开始，把涨幅榜中涨幅为 5%–10% 的股票全部看一遍。',
        '在同花顺点击 DDE，查看个股资金流入情况。盘子小、资金量大时，股价容易拉升，后市存在较大机会。',
        '寻找异动的股票，尤其关注分时资金异动。',
        '最好选择行业景气度提升、市场热点集中的赛道。',
      ],
      figure: figure('marketReview', '复盘界面同时展示排行、分时走势和逐笔成交。'),
      subsections: [{
        heading: '第二步的两组资金流入数据',
        bullets: [
          '按讲义第 22 页正文的说法，通常选取资金流入 1 亿元左右的股票。流入 100 亿元以上的股票通常盘子较大，参与体验一般。',
          '同页右侧的补充说明给出的资金流入范围是 3,000 万至 1 亿元。流入 10 亿元以上的股票通常盘子较大，不适合散户参与。',
        ],
      }],
    },
    {
      heading: '七、如何识别庄股？',
      bullets: [
        '流通市值小，在 100 亿元以下。',
        'K 线图走势「骨感不性感」。',
        '长下影线十字星居多。',
        '股东人数较少，私募与自然人多，机构少。',
      ],
      figure: figure('controlledStock', '庄股特征示例中，股价长时间窄幅波动，突然拉升后大幅跳空下跌。'),
    },
    {
      heading: '八、经典的买卖技巧',
      subsections: [
        {
          heading: '一个鲜为人知的买点',
          paragraphs: [
            '会买的是徒弟。缩量买入法通常用于主力建仓后的震荡期。',
            '讲义认为这一方法实用、应用范围广，适用于 70%–80% 的情形，成功概率高。需要防范高位缩量，这种情况多是陷阱。',
          ],
          figure: figure('lowVolumeEntry', '白色箭头和方框标出两段低成交量区间。'),
        },
        {
          heading: '会卖的是师傅',
          bullets: [
            '基本面恶化、景气度向下时卖出。',
            '发现更好的标的时卖出。',
            '估值过高时卖出。',
            '人声鼎沸时卖出。',
            '集中放量并出现「天线宝宝」时卖出（北XX创）。',
          ],
          figure: figure('highVolumeExit', '北XX创案例中，红框标出集中放量的区域，箭头标出两段陡峭的上涨走势。'),
        },
      ],
    },
  ],
}

export const enMainPlayerIntent: HelpArticleContent = {
  title: 'Reading the intentions of major market players',
  summary: 'This December 2026 lesson uses candlesticks, volume and intraday charts to study how large investors trade. Review gap reversals, the fishing pattern and false bearish candles, including examples where each pattern failed.',
  sections: [
    {
      heading: '1. The “Happy Breakup” gap reversal',
      table: {headers: ['Example', 'Observation period'], rows: gapExamples},
      figure: figure('gapReversal', 'The red circles mark a gap down followed by a gap up. The bars below show trading volume.'),
      subsections: [
        {heading: 'Recognizing the pattern', steps: [
          'An unusual change in the candles creates a break in the price series.',
          'A downward gap appears first, followed by an upward gap.',
          'Volume rises as the gaps form.',
          'Volume then contracts on the pullback. The lesson interprets this as a sign that large holders are reluctant to sell, a common institutional tactic.',
        ]},
        {heading: 'Exercise', paragraphs: ['Review past winners against these four criteria and look for another stock that could form this pattern.']},
        {
          heading: 'Why the gap reversal failed',
          paragraphs: ['中XX讯 (2026.3.23–4.8) and 蔚XX芯 (2020.2.3–2.12).'],
          bullets: ['Large players spent a long time shaking out sellers or accumulating shares.', 'Few major funds or institutions participated, and their buying power was limited.'],
          figure: figure('gapFailure', 'After the two gaps and a brief rally, the price continued to fall along the red arrow.'),
        },
      ],
    },
    {
      heading: '2. The fishing pattern',
      paragraphs: [
        'This lesser-known trading setup can take weeks or months to develop. The lesson describes potentially sizable gains and estimates a success rate above 70% when fundamentals improve.',
        'Risks include lasting damage to company fundamentals, a high-volume break below the “waterline” and systemic market risk.',
      ],
      figure: figure('fishingPattern', 'The rally forms the rod and the pullback forms the line. Volume dries up as the price reaches the waterline at the red circle.'),
      subsections: [
        {
          heading: 'Recognizing the pattern',
          steps: [
            'Improving fundamentals drive a rapid rally, forming the fishing rod.',
            'Wait for the decline that traces out the fishing line.',
            'The price returns to the base of the earlier rally, the waterline.',
            'Look for a candle with a single long lower wick testing the bottom as trading volume falls sharply.',
          ],
          figure: figure('fishingIllustration', 'The fishing line drops from the tip of the rod to the surface of the lake.'),
        },
        {heading: 'Exercise', paragraphs: ['Practice identifying the pattern and look for future candidates that could be a “big catch.”']},
        {
          heading: 'Why the fishing pattern failed',
          paragraphs: ['立XX密 (2026.9.15) and 科XX飞 (2026.6.8).'],
          bullets: ['Fundamentals or market conditions deteriorated.', 'Investors shifted their preferred trading style.', 'Trading volume became erratic.'],
          figure: figure('fishingFailure', 'After peaking, the stock fell on heavy volume and continued to decline.'),
        },
      ],
    },
    {
      heading: '3. The false bearish candle',
      table: {headers: ['Example', 'Date'], rows: falseBearishExamples},
      figure: figure('falseBearish', 'After a long consolidation, the stock gaps up. A candle on the right closes below its open on sharply higher volume.'),
      subsections: [
        {heading: 'Recognizing the pattern', steps: [
          'The candle signals that a major player intends to trade the stock.',
          'The pattern usually appears near a relative low.',
          'A long wait can follow as the player accumulates shares while shaking out other holders.',
          'The lesson describes this as a common institutional tactic.',
        ]},
        {heading: 'Exercise', paragraphs: ['Practice recognizing false bearish candles and look for potential future winners.']},
        {
          heading: 'Why the false bearish setup failed',
          paragraphs: ['厦XX份 (2024.4.15), 建XX械 (2026.8.26) and 中XX融 (2020.7.16).'],
          bullets: ['The company reported losses or its fundamentals deteriorated.', 'The downtrend persisted without a sideways base.', 'Market preferences changed.', 'The stock was tightly controlled and its candles looked unnatural.'],
          figure: figure('falseBearishFailure', 'The circled move occurred during a downtrend. Prices continued lower.'),
        },
        {heading: 'Common reasons these setups fail', bullets: [
          'Business fundamentals deteriorate.',
          'Investors misread a continuing downtrend and lose confidence as the wait drags on.',
          'Market preferences change and major shareholders lack financial strength.',
          'Systemic risk hits the market.',
          'Protect your capital by avoiding stocks controlled by manipulators.',
        ]},
      ],
    },
    {
      heading: '4. Finding pressure points for large players',
      bullets: [
        'The lesson favors stocks in industries and themes attracting market attention.',
        'Pressure points often appear on intraday charts.',
        'Look for a pause after a rally on heavy volume.',
        'The strategy buys as volume contracts and waits for renewed volume to drive gains.',
        'The lesson links a deeper understanding of fundamentals to a higher chance of success.',
      ],
      figure: figure('intradayVolume', 'The red box highlights the drop in volume between two intraday rallies.'),
      subsections: [{
        heading: 'An intraday example',
        figure: figure('volumeContraction', 'After a high-volume morning rally, prices move sideways. The chart labels the extended period of light trading as the pressure point.'),
      }],
    },
    {
      heading: '5. Trading short-term market leaders',
      steps: [
        'Look for strong stocks that reach the daily upper price limit quickly during the session.',
        'Check whether the whole sector is rallying. The lesson sees broad participation as a favorable sign.',
        'Wait for a second limit-up session.',
        'Use the second limit-up price as the reference level.',
        'The entry signal is a break above that price on rising intraday volume on the third day.',
      ],
      figure: figure('secondLimitUp', 'Examples include 兴化股份 (21.2.23) and 热景生物 (4.14). The white circle and arrows highlight price and volume changes.'),
    },
    {
      heading: '6. My daily market review',
      steps: [
        'Type 60 and press Enter in the trading software to view the rankings for both exchanges. Start at the top and review every stock up 5%–10%.',
        'Open DDE in Tonghuashun to review individual stock inflows. The lesson looks for large inflows relative to a small float, which can move prices higher and create future opportunities.',
        'Look for unusual moves, especially intraday changes in fund flows.',
        'Favor industries where business conditions are improving and market interest is concentrated.',
      ],
      figure: figure('marketReview', 'The review screen shows rankings, intraday prices and individual trades.'),
      subsections: [{
        heading: 'Two sets of inflow figures for step two',
        bullets: [
          'The main text on page 22 looks for inflows of about CNY 100 million. It describes stocks attracting CNY 10 billion or more as typically having larger floats and being less appealing to trade.',
          'The side note on the same page looks for inflows of CNY 30–100 million. It describes stocks attracting CNY 1 billion or more as typically having larger floats and being unsuitable for retail traders.',
        ],
      }],
    },
    {
      heading: '7. Spotting stocks controlled by manipulators',
      bullets: [
        'Free-float market capitalization is small, below CNY 10 billion.',
        'The candlestick chart has a sparse, awkward appearance.',
        'Many candles are dojis with long lower shadows.',
        'The shareholder base is small, with many private funds and individuals and few institutions.',
      ],
      figure: figure('controlledStock', 'A long, narrow trading range gives way to a sudden spike and a sharp gap down.'),
    },
    {
      heading: '8. Classic buying and selling techniques',
      subsections: [
        {
          heading: 'A lesser-known entry point',
          paragraphs: [
            '“Buying is the apprentice’s skill.” The low-volume entry usually comes during consolidation after a large player has built a position.',
            'The lesson describes this method as practical, with a high success rate and an estimated range of application of 70%–80%. It warns that low volume near a high is often a trap.',
          ],
          figure: figure('lowVolumeEntry', 'White arrows and boxes point to two periods of low trading volume.'),
        },
        {
          heading: '“Selling is the master’s skill”',
          bullets: [
            'Sell when fundamentals deteriorate and the industry cycle turns down.',
            'Sell when a better opportunity appears.',
            'Sell when valuation becomes excessive.',
            'Sell when enthusiasm reaches a frenzy.',
            'Sell when volume surges and the “antenna” pattern appears, as in 北XX创.',
          ],
          figure: figure('highVolumeExit', 'The red box highlights a burst of volume in 北XX创. The arrows mark two steep advances.'),
        },
      ],
    },
  ],
}
