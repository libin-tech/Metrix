import {
  compareFactor,
  condition,
  defaultStrategy,
  type ConditionGroup,
  type FactorCondition,
  type FactorWeight,
  type StrategyDefinition,
} from './quant.js'

const gte = (key: string, value: number) => condition(key, 'gte', value)
const lte = (key: string, value: number) => condition(key, 'lte', value)
const gt = (key: string, value: number) => condition(key, 'gt', value)
const between = (key: string, lower: number, upper: number) => condition(key, 'between', lower, upper)
const yes = (key: string) => condition(key, 'eq', true)
const above = (key: string, factor: string) => compareFactor(key, 'gt', factor)
const below = (key: string, factor: string) => compareFactor(key, 'lt', factor)
const any = (...rules: FactorCondition[]): ConditionGroup => ({ logic: 'or', conditions: rules })
const research = (
  name: string,
  conditions: (FactorCondition | ConditionGroup)[],
  scoring: [string, FactorWeight['direction'], number?][],
): StrategyDefinition => ({
  ...defaultStrategy(),
  name,
  conditions: { logic: 'and', conditions },
  weights: scoring.map(([factor, direction, weight = 50]) => ({ factor, direction, weight })),
})
const positivePe = (maximum: number) => [gt('pe', 0), lte('pe', maximum)]
const positivePb = (maximum: number) => [gt('pb', 0), lte('pb', maximum)]

export const researchStrategies = [
  research(
    'researchValue',
    [
      ...positivePe(12),
      ...positivePb(1.2),
      gte('dividendYield', 3.5),
      gte('marketCap', 200),
      lte('pePercentile3', 0.25),
      lte('pePercentile5', 0.3),
    ],
    [
      ['pe', 'asc'],
      ['dividendYield', 'desc'],
    ],
  ),
  research(
    'researchBook',
    [
      ...positivePb(0.8),
      gt('peAnnual', 0),
      between('marketCap', 20, 100),
      lte('pricePercentile3', 0.15),
      lte('bias24', -15),
      gte('turnoverRate', 1.5),
    ],
    [
      ['pb', 'asc'],
      ['pricePercentile3', 'asc'],
    ],
  ),
  research(
    'researchDividend',
    [
      gte('dividendYield', 4),
      ...positivePe(15),
      gte('marketCap', 300),
      lte('holderCountPercentile3', 0.5),
      between('return60', -10, 20),
    ],
    [
      ['dividendYield', 'desc'],
      ['pe', 'asc'],
    ],
  ),
  research(
    'researchMa',
    [
      above('close', 'ma20'),
      above('ma20', 'ma60'),
      above('ma60', 'ma250'),
      yes('bullishMa'),
      gte('bias24', -5),
      gte('return20', 5),
      gte('turnoverRate', 2),
    ],
    [
      ['return20', 'desc'],
      ['turnoverRate', 'desc'],
    ],
  ),
  research(
    'researchRecovery',
    [
      above('close', 'ma60'),
      above('close', 'ma250'),
      above('expma12', 'expma50'),
      above('volume', 'volumeMa20'),
      above('dif', 'dea'),
      gte('return5', 3),
      gte('volumeRatio', 1.5),
    ],
    [
      ['return5', 'desc'],
      ['volumeRatio', 'desc'],
    ],
  ),
  research(
    'researchEma',
    [
      above('expma12', 'expma50'),
      above('ma20', 'ma60'),
      above('close', 'ema12'),
      gte('return5', 1),
      gte('turnoverRate', 1.5),
    ],
    [
      ['return5', 'desc'],
      ['turnoverRate', 'desc'],
    ],
  ),
  research(
    'researchCandles',
    [
      gte('bullishCandleDays', 3),
      gte('return5', 8),
      lte('bias6', 20),
      above('volume', 'volumeMa5'),
      gte('turnoverRate', 3),
      gte('volumeRatio', 1.5),
    ],
    [
      ['bullishCandleDays', 'desc'],
      ['return5', 'desc'],
    ],
  ),
  research(
    'researchPullback',
    [
      gte('return20', 10),
      between('return5', -5, 0),
      between('bias12', -10, 3),
      gte('volumeDecreaseDays', 3),
      below('volume', 'volumeMa10'),
      above('close', 'ma20'),
    ],
    [
      ['return20', 'desc'],
      ['volumeDecreaseDays', 'desc'],
    ],
  ),
  research(
    'researchCross',
    [
      yes('macdCross'),
      yes('kdjCross'),
      yes('rsiCross'),
      lte('kdjJ', 80),
      gte('return5', 0),
      gte('turnoverRate', 1.5),
    ],
    [
      ['kdjJ', 'asc'],
      ['return5', 'desc'],
    ],
  ),
  research(
    'researchDivergence',
    [
      lte('pricePercentile1', 0.3),
      lte('bias24', -10),
      gte('volumeDecreaseDays', 3),
      any(
        ...['macd', 'kdj', 'rsi'].flatMap((key) => [
          yes(key + 'BottomDivergence'),
          yes(key + 'BottomDivergence60'),
        ]),
      ),
    ],
    [
      ['pricePercentile1', 'asc'],
      ['bias24', 'asc'],
    ],
  ),
  research(
    'researchBollBreakout',
    [
      yes('bollUpperBreakout'),
      gte('bias6', 3),
      above('volume', 'volumeMa10'),
      gte('volumeRatio', 1.8),
      gte('turnoverRate', 3),
      lte('marketCap', 500),
    ],
    [
      ['volumeRatio', 'desc'],
      ['turnoverRate', 'desc'],
    ],
  ),
  research(
    'researchOversold',
    [
      lte('return20', -15),
      lte('pricePercentile1', 0.2),
      lte('rsi6', 30),
      lte('bias12', -15),
      lte('bias24', -10),
      gte('turnoverRate', 2),
      above('volume', 'volumeMa5'),
      gte('marketCap', 30),
    ],
    [
      ['rsi6', 'asc'],
      ['return20', 'asc'],
    ],
  ),
  research(
    'researchBias',
    [
      lte('bias6', -12),
      lte('bias12', -10),
      lte('bias24', -8),
      gte('turnoverRate', 2),
      above('volume', 'volumeMa5'),
      gte('marketCap', 30),
    ],
    [
      ['bias6', 'asc'],
      ['bias24', 'asc'],
    ],
  ),
  research(
    'researchRsi',
    [
      lte('rsi6', 25),
      lte('rsi12', 30),
      lte('bias6', -8),
      gte('volumeDecreaseDays', 2),
      gte('turnoverRate', 1.5),
      gte('marketCap', 30),
    ],
    [
      ['rsi6', 'asc'],
      ['rsi12', 'asc'],
    ],
  ),
  research(
    'researchBollBottom',
    [
      yes('bollLowerTouch'),
      lte('bias24', -8),
      gte('volumeDecreaseDays', 2),
      gte('lowDays', 5),
      gte('turnoverRate', 1),
      lte('return20', -10),
    ],
    [
      ['bias24', 'asc'],
      ['lowDays', 'desc'],
    ],
  ),
  research(
    'researchDryVolume',
    [
      gte('lowDays', 8),
      gte('volumeDecreaseDays', 4),
      below('volume', 'volumeMa20'),
      between('return20', -20, -5),
      gte('turnoverRate', 0.5),
      gte('marketCap', 20),
    ],
    [
      ['lowDays', 'desc'],
      ['volumeDecreaseDays', 'desc'],
    ],
  ),
  research(
    'researchHolders',
    [
      lte('holderCountChange1', -5),
      lte('holderCountChange2', -5),
      lte('holderCountChange3', -3),
      lte('holderCountPercentile3', 0.3),
      between('turnoverRate', 1, 5),
      gte('return20', 0),
    ],
    [
      ['holderCountChange1', 'asc'],
      ['holderCountPercentile3', 'asc'],
    ],
  ),
  research(
    'researchMomentum',
    [
      gte('return5', 5),
      gte('volumeIncreaseDays', 2),
      above('volume', 'volumeMa10'),
      gte('volumeRatio', 1.5),
      gte('mtm', 0),
      gte('turnoverRate', 3),
      gte('bullishCandleDays', 2),
    ],
    [
      ['return5', 'desc'],
      ['volumeRatio', 'desc'],
    ],
  ),
  research(
    'researchAnnualBreakout',
    [
      above('close', 'ma250'),
      above('expma12', 'expma50'),
      above('volume', 'volumeMa20'),
      gte('volumeRatio', 2),
      gte('turnoverRate', 3),
      compareFactor('upDays20', 'gte', 'downDays20'),
      gte('return10', 5),
      lte('marketCap', 300),
    ],
    [
      ['return10', 'desc'],
      ['volumeRatio', 'desc'],
    ],
  ),
  research(
    'researchComposite',
    [
      between('pe', 5, 40),
      ...positivePb(5),
      lte('pePercentile3', 0.6),
      above('close', 'ma20'),
      above('expma12', 'expma50'),
      above('dif', 'dea'),
      gte('turnoverRate', 1.5),
      above('volume', 'volumeMa10'),
      any(yes('macdCross'), yes('kdjCross'), yes('rsiCross')),
    ],
    [
      ['pe', 'asc', 40],
      ['pb', 'asc', 30],
      ['turnoverRate', 'desc', 30],
    ],
  ),
]

export const analysisStrategies = [
  research(
    'analysisConcentration',
    [
      gte('topTenHolderRatio', 40),
      gte('longTermIncreaseTypes', 2),
      gte('holderDeclinePeriods', 2),
      lte('holderCountChange1', -5),
      lte('holderCountChange2', -5),
    ],
    [
      ['topTenHolderRatio', 'desc'],
      ['longTermIncreaseTypes', 'desc'],
    ],
  ),
  {
    ...research(
      'analysisAnnualQuality',
      [
        gte('roeAnnual', 15),
        gte('roeMin3', 12),
        gte('roeMin5', 10),
        lte('debtRatio', 60),
        ...positivePe(20),
        lte('pePercentile5', 0.5),
      ],
      [
        ['roeAnnual', 'desc'],
        ['pe', 'asc'],
      ],
    ),
    sort: { factor: 'roeAnnual', direction: 'desc' },
  } satisfies StrategyDefinition,
]
