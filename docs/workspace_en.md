# Metrix illustrated guide

[中文](./workspace.md) · [Back to the README](../README_en.md) · [Deployment and settings](./deployment_en.md)

These screenshots show the current interface with sample quotes, positions, conversations, and reports. With the default local deployment, you can also browse the [product tour](http://127.0.0.1:8088/about#features).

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

**Evaluate All** groups positions by stock code and submits up to ten stocks per request. Use an individual row to analyze a single stock or edit a take-profit plan. Plans track targets, percentages, and status. They never place orders. Deleting a brokerage account also removes its positions.

## Read a stock report

Enable a model and start a report in **Stock Analysis**. Once it finishes, select the record on the left to compare the quote, research summary, technical indicators, and cost distribution. Open the full report for details. A configured Feishu bot can deliver the report.

![Stock analysis history and research brief](../public/previews/en-light-research.webp)

## Analyze financial statements

In **Deep Research**, search for an A-share stock by code, company name, or abbreviation. The search area keeps up to 20 recently opened stocks in the current browser. The section list opens company profiles, executives, shareholder transactions, top 10 free shareholders, company events, valuation percentiles, and the financial dashboard. **Performance and Growth** sits directly below **Financial Dashboard**. Company and valuation data come from Eastmoney. Daily candles and the financial dashboard use THS Fuyao.

These sections cache data in SQLite for 24 hours per stock by default. Unexpired data remains available after a service restart. Once closing data becomes available, Company Overview reuses the cached daily candles until the next trading session. Earnings disclosures show year-to-date and single-quarter figures for each reporting period. Single-quarter figures include year-over-year and quarter-over-quarter changes.

Select a stock to open the research sections. **Financial Analysis** displays the saved report for that stock. Configure Fuyao, sync the stock list, and enable an AI model. Select **Analyze financials** to create a report or **Analyze again** to update a saved report. Metrix retrieves five years of consolidated income statements, balance sheets, and cash flow statements. Charts compare the same reporting period across years.

## Ask follow-up questions

In **Ask Me**, include a stock name or code in your question. Stop an answer as it streams, copy it, or regenerate it. Select a previous conversation to continue it. Choose a trusted model service because requests may include relevant market and portfolio context.

![Sample conversation about Kweichow Moutai’s price and trading volume](../public/previews/en-light-chat-hero.webp)

## Revisit a market review

In **Market Review**, select a date on the left to read the summary and full report. When starting a review manually, check the proposed trading date. See [settings](./deployment_en.md#settings) for the automatic review schedule and data requirements.

![Market Review history, summary, and index performance in dark mode](../public/previews/en-dark-review.webp)
