# Metrix illustrated guide

[中文](./workspace.md) · [Back to the README](../README_en.md) · [Deployment and settings](./deployment_en.md)

These screenshots show the current interface with sample quotes, positions, conversations, and reports. With the default local deployment, you can also browse the [product tour](http://127.0.0.1:8088/about#quant) and search the [Help Center](http://127.0.0.1:8088/help) for feature and stock selection guides.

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

These sections cache data in SQLite for 24 hours per stock by default. Unexpired data remains available after a service restart. Once closing data becomes available, Company Overview reuses the cached daily candles until the next trading session. Earnings disclosures show year-to-date and single-quarter figures for each reporting period. Single-quarter figures include year-over-year and quarter-over-quarter changes.

Select a stock to open the research sections. **Financial Analysis** displays the saved report for that stock. Configure Fuyao, sync the stock list, and enable an AI model. Select **Analyze financials** to create a report or **Analyze again** to update a saved report. Metrix retrieves five years of consolidated income statements, balance sheets, and cash flow statements. Charts compare the same reporting period across years.

## Ask follow-up questions

In **Ask Me**, include a stock name or code in your question. Stop an answer as it streams, copy it, or regenerate it. Select a previous conversation to continue it. Choose a trusted model service because requests may include relevant market and portfolio context.

![Sample conversation about Kweichow Moutai’s price and trading volume](../public/previews/en-light-chat-hero.webp)

## Quant research

### Initialize historical data

Open **Settings → Quant data management** to initialize daily prices and historical valuation, financials, disclosed holders, classification and minute data. Leave stock codes blank to cover the available A-share universe. The initial daily sync uses the Fuyao market dump, supplemented by Eastmoney valuations, financial and shareholder reports, BaoStock historical trading status, and SZSE name-change records. Tencent provides recent minute prices, additional delisted stock history, and segmented benchmark history. Sina supplements Beijing Stock Exchange minute data and delisted stock daily prices. Background tasks save coverage checkpoints and pause requests to restricted sources. Missing data can be reviewed and retried when available.

![Quant data management with dataset coverage, sync settings and task history (sample data)](../public/previews/en-light-data-sync.webp)

### Factor screening

Select one of 13 featured strategies or expand the custom conditions to combine AND/OR groups, factor comparisons, ranges and factor weights. Select the score next to a stock name to inspect its factor scores, weights and contributions. Sort or export the results as CSV. Open **Mine → Manage** to review, edit and use saved strategies. Featured strategies exclude ST and *ST stocks by default.

![Featured strategy and screening results (sample data)](../public/previews/en-light-factor-filter.webp)

![Custom selection conditions and factor weights](../public/previews/en-light-factor-editor.webp)

### Backtesting

Expand the settings to choose a strategy, dates, benchmark, initial cash, rebalancing, holding period, position limits and costs. Start the job and open its details in the history to review equity curves, monthly returns, drawdowns, trades, rebalances and holdings. Sort any of the seven performance metrics in history or comparison tables. Gains appear red, losses and drawdowns green. Compare at least two completed jobs; the date range distinguishes different runs of the same strategy. Daily and 14:30 closing signals are supported. Cash dividends are credited to cash, while share distributions and rights follow recorded corporate actions.

![Backtest performance metrics and equity curve (sample data)](../public/previews/en-light-backtest-report.webp)

![Comparison of two strategies (sample data)](../public/previews/en-light-backtest-compare.webp)

### Major holders and short-term trading

Major holders tracks the top ten free-float shareholders using their disclosure dates, trends, rankings, filters and watched holders. Short-term trading brings together market sentiment, sector strength, limit-up and failed-limit-up rankings, auction screens and stock candidates. Record trade plans, risk rules and journals for AI-assisted reviews. Automatic candidates and rankings exclude ST and *ST stocks by default.

![Major holder lookup (sample data)](../public/previews/en-light-holders.webp)

![Short-term trading sentiment and risk controls (sample data)](../public/previews/en-light-short-term.webp)

### Closing selection

Defaults are CNY 5–10 billion in float capitalization, a 2–5% price change, an opening gap of at most 3%, same-time volume ratio of 1.2–2, bullish moving averages and confirming volume. ST and *ST stocks are excluded by default. The service screens every minute from 14:30 on trading days, retains at most five stocks and archives the final selection at the close. Expand the configuration beside the enable switch to adjust parameters and weights together. Select a date or use the previous/next-day controls to review archived results, expand the intraday chart and open factor score details. Follow-up performance tracks one-, three- and five-session returns as data becomes available.

![Closing selection results and qualifying stocks (sample data)](../public/previews/en-light-tail-selection.webp)

Minute strategies need the day's bars and the preceding five trading sessions for volume comparison. Historical gaps and unavailable factor data are shown in the analysis. Historical themes use recorded membership snapshots. The quant database `quant.duckdb` is stored in the same data directory as the business database and should be included in backups.
