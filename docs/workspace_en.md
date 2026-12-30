# Metrix illustrated guide

[中文](./workspace.md) · [Back to the README](../README_en.md) · [Deployment and settings](./deployment_en.md)

These screenshots show the current workspace and brand identity in Chinese and English, in light and dark themes, using sample quotes, positions, conversations and reports. With the default local deployment, browse the [product tour](http://127.0.0.1:8088/about) for quant research, closing selection, short-term trading and deep research, and search the [Help Center](http://127.0.0.1:8088/help) for feature and stock selection guides.

## Explore sector rotation

Search for an industry, code, or leading stock in **Sector Rotation**. The heatmap and fund ranking filter together. Hover over a sector to highlight it in both views. Click to keep the selection, then click again to clear it.

![Sector heatmap and net main fund flow ranking](../public/previews/en-dark-rotation.webp)

- **1D** and **5D** change the heatmap order and colors. Five-session returns use the close five trading sessions earlier. The ranking stays ordered by net main fund flows.
- Check the quote time at the top and the flow collection time next to the search field. Aggregated Sina fund flows can lag quotes by 5 to 10 minutes.

### Compare northbound turnover

Below the heatmap, choose 10 or 20 sessions. Hover over a date or focus the line chart with Tab and use the arrow keys. The figures show total turnover and the Shanghai and Shenzhen Connect amounts for that session. The percentage compares turnover with the prior trading day. It does not measure net buying.

![Linked total turnover and Shanghai and Shenzhen Connect charts](./images/en-north.webp)

When paired style indices are available, **Style rotation** appears beside northbound turnover. Otherwise the turnover card fills the row. On wide screens, the blue and purple bars compare Shanghai and Shenzhen Connect for the date selected on either chart. Narrow screens retain the total line and both channel values.

## Inspect a stock

Search synced instruments by name or code in **Market Workbench**, or select a position on the right. Switch between intraday prices and daily candles to check quote times, valuation, moving averages, and drawdowns. The sidebar previews up to eight positions. Open **My Portfolio** for the full list.

![Quotes, valuation, daily candles, and holdings in Market Workbench](../public/previews/en-light-market.webp)

## Add and check holdings

1. Create an account under **Settings → Brokerage accounts**. In **My Portfolio**, choose **Add Holding**, select the account, search for a stock, and enter its cost and quantity. You can enter several positions at once.
2. Select **Refresh Prices**. The refresh covers all accounts and updates positions with valid quotes. When no new quote is available, the last valuation remains. Check the refresh time above the list. Positions without a first quote still appear.
3. Select an account or search by keyword. Position details and unusual moves follow the filtered list. The totals reflect the selected account. Clear the search and choose **All Accounts** to restore the full list.

![My Portfolio with account totals, filtered stock moves, and position details](../public/previews/en-light-portfolio.webp)

**Why is the unusual moves panel missing?** Both portfolio and market pages show unusual moves only for stocks you hold. The panel disappears when you have no holdings. It also disappears when a portfolio filter matches no positions. If you hold stocks but none have matching events, the panel shows an empty message. On desktop, longer event lists scroll inside the panel.

Use the holdings table to edit a take-profit plan. Plans track targets, percentages, and status. They never place orders. Deleting a brokerage account also removes its positions.

## Analyze financial statements

In **Deep Research**, search for an A-share stock by code, company name, or abbreviation. The search area keeps up to 20 recently opened stocks in the current browser. Sections cover company overview, business composition, industry position, executives, shareholder changes, the top ten free-float shareholders, company events, institutional reports, scoring, valuation percentiles, dividends and the financial dashboard. Explore growth, profitability, expenses, cash flows and asset structure in the financial sections. Company and valuation data come from Eastmoney. Daily candles and the financial dashboard use THS Fuyao.

![Company overview, valuation and adjusted daily candles in Deep Research (sample data)](../public/previews/en-light-research.webp)

These sections cache data in SQLite for 24 hours per stock by default. Unexpired data remains available after a service restart. Once closing data becomes available, Company Overview reuses the cached daily candles until the next trading session. Earnings disclosures show year-to-date and single-quarter figures for each reporting period. Single-quarter figures include year-over-year and quarter-over-quarter changes.

**Financial Analysis** works without AI. Select a filing and switch between YTD, quarter and trailing twelve months. Inspect six dimensions, screening flags, source differences and disclosure dates. Fuyao provides primary consolidated statements and Eastmoney supplements missing data. The growth, quality and returns tabs reconcile year-on-year changes. Parent earnings split into gross profit change and a residual. Simplified FCF change is the change in operating cash less the change in capex. Consolidated ROE contributions depend on substitution order (margin, turnover, leverage). Receivable flags require closing receivables of at least 1% of period revenue. Gaps stay blank. Financial companies and unidentified sectors use only general checks.

**Interpret latest filing** uses the latest period regardless of filters. **AI Research** offers overview, value, growth and risk lenses. Refreshing reloads sources. Generation sends research data, historical comparisons and selected scenarios to the active model. Overview omits the prior label, summary and risk narrative. Other lenses can use the previous thesis. Each success creates a version. Startup migrates the latest saved structured brief per company, lens and language.

**Report history** preserves the original financial and market inputs. Compare trailing periods and check why risk signals changed. Missing inputs can also suppress flags. Verification states and notes are local to each version. Follow-ups send the selected snapshot, question and up to five previous turns to the active model. Later disclosures and verification notes are excluded.

The four-section filing brief and eight-section research report use system-rendered figures and distinct earnings definitions. A recognizable response that fails validation may trigger one additional model call and associated usage. A failed retry leaves older versions intact. New checkpoints retain the baseline, year-on-year direction to test, review period and evidence. Qualitative inferences require review.

Same-period reviews show changed metrics and judgments first. Expand the full report to inspect its original inputs. The financial screen checks profitability, cash conversion and sector risks separately from the model. A disagreement calls for review. Request logs record elapsed model time, input length, reported token usage and validation failures without storing the prompt. Timing includes retries. The generation prompt selects relevant fields by section and perspective. Follow-ups can still use the saved evidence.

The screen separates trend, earnings quality, relative valuation, risk and research priority. Confidence depends on comparable data and source conflicts. Related signals count once. Two material groups trigger high risk. For non-financial companies, cash to short debt below 0.5 combined with negative operating cash or interest cover below one triggers a critical alert. These are screening assumptions. Multiple explanations for losses can coexist and require verification.

Overview shows research priority and risk independently. The higher of model and rule risk applies. High risk can coexist with high research priority. A pending judgment needs a conflict that could change the thesis. A cautious call may get a second reading when sales, parent and adjusted earnings, cash generation and ROE improve together without material counterevidence. Material conflicts and unsupported high priorities also trigger review. One initial correction and one independent review are available separately. An incomplete review or an unsupported high priority after review remains provisional and excluded from confirmed priorities. YTD and trailing cash flows have separate year-over-year comparisons. Financial firms use sector metrics. Priority research distinguishes sustained growth, recovery and high-risk investigations. Disputed cases require a measurable year-over-year test. High-risk nonfinancial cases need direct evidence of repayment sources and financing restrictions. The shortfall is short debt less cash, floored at zero, before cash restrictions. The spending breakdown holds prior-year revenue fixed for the amount effect, then uses current expenditure for the revenue effect. Both effects are in percentage points.

For blind evaluation run `pnpm research:benchmark prepare ./panel` from the repository root with a new directory. It reads saved overview snapshots from SQLite or a snapshot JSON file supplied as the final argument. Give the reviewer only `blind.html`, which contains selected financial, industry and valuation data. Rate priority and material risk independently. Replace the batch's `blind.json` with the completed export. Keep `private.json` local. Preview two rounds offline with `pnpm research:benchmark plan ./panel 2`.

`pnpm research:benchmark online ./panel 2` sends frozen evidence and scenarios to the active model and consumes quota. Loss-making companies, financial firms and companies with weak cash conversion run first. Prompt order alternates across rounds. The previous arm allows two calls per report and the current arm allows three. Resume after throttling with the same command and unchanged model settings, prompts, inputs and grades. Run `pnpm research:benchmark score ./panel` to compare valid pairs for the same snapshot and round. Results weight companies equally and report label disagreement, missed and false study or caution calls and instability across repeated runs. The company-weighted pending review rate and count of cases flagged by metric validation are reported separately. Missing denominators yield null. Parsed raw labels, validated judgments, financial screens and reviewed outcomes are scored separately.

P/E uses sales growth and the parent profit margin, P/B uses book growth and P/S uses sales growth. Each uses its own multiple. Historical percentiles use a 0 to 100 scale. Relative appeal requires a positive multiple and at least 60 positive observations. Values at or below 25 are low and those at or above 75 are high. A low percentile also needs operating support. Contribution tables rank by magnitude and reverse the capex change for simplified free cash flow.

Each checkpoint freezes the original value, direction, next reporting period and its year-ago reference. Scheduled dates appear when available. Reviews separate the year-on-year test, adjacent quarters and trailing twelve months. Missing comparators remain inconclusive. Automatic checks preserve manual decisions and keep private notes out of model requests.

For the latest third quarter, the filing can resolve a secondary feed discrepancy in YTD adjusted parent profit. The issuer, period, disclosure date, currency unit, revenue and parent profit must match. Only differences within one reported unit are corrected automatically. The original feed value and filing page remain in the inputs. Unsupported tables retain the feed value.

Industry analysis uses sector-specific metrics. Banks prioritize net interest income, impairment, credit quality and capital. When quote membership fails, a same-level industry directory supplies peers without live market caps. Generation samples first- or third-quarter explanations, the first page of up to two material announcements and selected pages from the latest available annual or interim report. PDF limits are 24 MiB, 500 pages and 20 seconds of parsing. Verify tables and units in the original filing. Scans or unavailable sources can leave gaps. Analyst reports use headlines only.

**Scenario valuation** estimates one-year equity values, implied growth and sensitivity under three sets of PE, PB or PS assumptions. Book value uses book value per share times shares outstanding. PE requires positive projected earnings. Inputs stay local unless you choose to include them in the next report. See [CFA Institute on market multiples](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/market-based-valuation-price-enterprise-value-multiples). Valuation ranks use positive multiples over three years, unlike the separate all-sample percentile view.

![Financial analysis report in Deep Research (sample data)](../public/previews/en-light-financial-analysis.webp)

## Ask follow-up questions

Choose **Strategy diagnostics** to compare up to eight completed backtests. Inspect annual and market-regime returns, drawdown dates and losses, P&L by stock and entry industry, fees, slippage and factor coverage on each signal date. Rerun legacy results to capture detailed attribution.

Ask to compare holding periods of 5, 10 and 20 days. **Configure tests** lets you vary one holding period, rebalance interval or numeric threshold at a time across two to five values. Out-of-sample validation starts two independent runs around a chosen date. Check the parameters and task count before confirming. Review progress or cancel tasks on the card or in backtest history.

Use **Edit scope** above the composer to change stocks, analysis tools, date range and financial statement basis. Edit the screening conditions on the original screen card, or ask to compare the first two stocks from the previous screen.

Spread analysis aligns forward-adjusted closes on common trading days. It uses the past year by default and computes Pearson correlation of returns between successive common closes. Correlation is unavailable with fewer than four common closes or zero return variance. Wyckoff phase analysis requires 101 valid sessions. Main position costs are estimates. Sector momentum uses recent price moves and net flows.

Select an evidence number by the model interpretation to see the source, data date and retrieval time. Retrieval can occur after publication. Check flagged figures, directions and reporting bases. The checks cannot verify all causal claims.

In **Smart Research**, include a stock name or code in your question. Stop an answer as it streams, copy it, or regenerate it. Select a previous conversation to continue it. Choose a trusted model service because requests may include relevant market and portfolio context.

![Sample conversation about Kweichow Moutai’s price and trading volume](../public/previews/en-light-chat-hero.webp)

## Quant research

### Initialize historical data

Open **Settings → Quant data management** to initialize daily prices and historical valuation, financials, disclosed holders, classification and minute data. Leave stock codes blank to cover the available A-share universe. The initial daily sync uses the Fuyao market dump, supplemented by Eastmoney valuations, financial and shareholder reports, BaoStock historical trading status, and SZSE name-change records. Tencent provides recent minute prices, additional delisted stock history, and segmented benchmark history. Sina supplements Beijing Stock Exchange minute data and delisted stock daily prices. Background tasks save coverage checkpoints and pause requests to restricted sources. Missing data can be reviewed and retried when available. Once daily prices have been initialized and the market source is active, the service catches up on missing dates at startup and syncs each trading day after 18:00. Source failures, restrictions and rate limits trigger automatic retries with randomized backoff, respecting provider cooldowns. Check the next run and status at the top of the page.

![Quant data management with dataset coverage, sync settings and task history (sample data)](../public/previews/en-light-data-sync.webp)

### Factor screening

Select one of 13 featured daily strategies or switch to **Advanced & specialized strategies** for 20 value, trend, momentum and reversal research templates plus two specialized templates for holder concentration and annual earnings quality. Expand custom conditions to combine AND/OR groups, factor comparisons, ranges, stock universe, sorting and factor weights. Select the score beside a stock name to inspect scores, weights and contributions. Sort or export the results as CSV. Strategies exclude ST, *ST and unconfirmed risk-status stocks by default.

![Featured strategy and screening results (sample data)](../public/previews/en-light-factor-filter.webp)

![Custom selection conditions and factor weights](../public/previews/en-light-factor-editor.webp)

### Strategy library

Open **Quant Analysis → Strategy library**, then choose **New strategy** to build custom conditions or create a strategy in natural language. For the latter, activate an AI model, describe the screening idea and parse it with AI. Review the generated daily strategy name, description, conditions, universe and weights before saving. You can also create a strategy from a featured or advanced and specialized template. Edit, copy, delete or open saved strategies in screening or backtesting. Daily strategies can run a screen directly. See the [factor screening guide](http://127.0.0.1:8088/help/factor-filter) for condition definitions.

![Saved strategies and advanced and specialized templates (sample data)](../public/previews/en-light-strategy-library.webp)

![Natural-language strategy creation (sample data)](../public/previews/en-light-strategy-create.webp)

### Backtesting

Expand the settings to choose a featured, advanced, specialized or saved strategy, dates, benchmark, initial cash, rebalancing, holding period, position limits and costs. Start the job and open its details in the history to review equity curves, monthly returns, drawdowns, trades, rebalances and holdings. Sort any of the seven performance metrics in history or comparison tables. Gains appear red, losses and drawdowns green. Compare at least two completed jobs; the date range distinguishes different runs of the same strategy. Daily and 14:30 closing signals are supported. Cash dividends are credited to cash, while share distributions and rights follow recorded corporate actions.

![Backtest performance metrics and equity curve (sample data)](../public/previews/en-light-backtest-report.webp)

![Comparison of two strategies (sample data)](../public/previews/en-light-backtest-compare.webp)

### Price spread analysis

Choose two different A-share stocks, a date range and forward-adjusted or unadjusted prices, then start the comparison. Daily prices are aligned on shared trading sessions, using local quant data and supplementing history as needed. Review A − B, A ÷ B, the mean, sample standard deviation and Z-score, swap the stocks, zoom the charts and export CSV. Check each stock’s coverage and data source. Absolute Z-scores above 1 indicate a deviation and above 2 a significant deviation. Interpret the numbers in the context of adjustment basis and company fundamentals.

![Price difference and ratio statistics and historical charts (sample data)](../public/previews/en-light-price-spread.webp)

### Wyckoff price-volume analysis

Select a stock and date range and start the analysis. Adjusted candles, volume, support and resistance accompany possible accumulation, distribution, reaccumulation and redistribution characteristics or an undetermined stage. Observe springs, upthrusts, strength and weakness, and potential buying or selling climaxes. Stage classification needs at least 101 valid sessions. Review the range and volume metrics and export event observations to verify patterns against the price structure.

![Wyckoff adjusted candles and event observations (sample data)](../public/previews/en-light-wyckoff.webp)

### Capital flows

Choose dates to review northbound flows and margin trading. Leave the margin instrument blank for market totals or choose a stock for individual margin data. Switch northbound views between Shanghai, Shenzhen and the total. Margin market data also includes disclosed Beijing Exchange data. Charts and CSV exports cover turnover, historical net buying, financing purchases and repayments, and margin balances. Northbound daily buy and sell disclosure changed on August 19, 2024, so subsequent net buying remains blank. Use the historical-data shortcut to inspect earlier disclosures.

![Historical northbound turnover and net buying (sample data)](../public/previews/en-light-capital-flows.webp)

![Historical margin balances and records (sample data)](../public/previews/en-light-margin-flows.webp)

### Major holders and short-term trading

Major holders tracks the top ten free-float shareholders using their disclosure dates, trends, rankings, advanced filters and watched holders. Open a holder to inspect industry distribution, reporting-period VWAP, estimated costs and unrealized returns. Enable **Calculate historical event performance** to measure adjusted returns and wins following disclosed new or increased positions, with details for 20/60 sessions and 1/3/6/12 months. Actual execution costs and dates are unknown. Missing costs or immature returns remain blank. Short-term trading brings together market sentiment, sector strength, limit-up and failed-limit-up rankings, auction screens and stock candidates. Record trade plans, risk rules and journals for AI-assisted reviews. Automatic candidates and rankings exclude ST and *ST stocks by default.

![Major holder lookup (sample data)](../public/previews/en-light-holders.webp)

![Short-term trading sentiment and risk controls (sample data)](../public/previews/en-light-short-term.webp)

Select **Add plan** on a short-term candidate and enter the planned price, stop loss, take profit, position size and holding days. Save the plan, update its status in the plan list, and use recorded trades and reviews to assess risk controls.

![Short-term trade plan form (sample data)](../public/previews/en-light-short-plan.webp)

### Closing selection

Defaults are CNY 5–10 billion in float capitalization, a 2–5% price change, an opening gap of at most 3%, same-time volume ratio of 1.2–2, bullish moving averages and confirming volume. ST and *ST stocks are excluded by default. The service screens every minute from 14:30 on trading days, retains at most five stocks and archives the final selection at the close. Expand the configuration beside the enable switch to adjust parameters and weights together. Select a date or use the previous/next-day controls to review archived results, expand the intraday chart and open factor score details. Follow-up performance tracks one-, three- and five-session returns as data becomes available. Open **Historical win rate** to replay the past year at the 15:00 close using the currently saved strategy and fill missing candidate minute history. Compare buying all selected stocks with buying only the highest-scoring stock across 1, 3, 6 and 12 months. Each table shows T+1, T+3 and T+5 closing adjusted returns, win rates and valid sample counts. Returns exclude fees, and incomplete selection days are excluded. Review data-fill progress and recalculate when necessary.

![Closing selection results and qualifying stocks (sample data)](../public/previews/en-light-tail-selection.webp)

![Closing selection parameters and scoring weights (sample data)](../public/previews/en-light-tail-settings.webp)

![Historical closing-selection win rates and holding-period returns (sample data)](../public/previews/en-light-tail-performance.webp)

Minute strategies need the day's bars and the preceding five trading sessions for volume comparison. Historical gaps and unavailable factor data are shown in the analysis. Historical themes use recorded membership snapshots. The quant database `quant.duckdb` is stored in the same data directory as the business database and should be included in backups.
