# Metrix

[中文](./README.md) · English · [Illustrated guide](./docs/workspace_en.md) · [Deployment](./docs/deployment_en.md) · [Changelog in Chinese](./CHANGELOG.md)

Metrix (Metric + Matrix) is an open-source workspace for A-share research. Follow market quotes and sector flows, use factor screening, backtesting, major holder tracking, short-term trading tools and 14:30 closing selection, and research company fundamentals with AI alongside portfolio management.

![Sector heatmap and industries ranked by net main fund flows, with sample data](./public/previews/en-light-rotation.webp)

## Quick start

Run the following command at the repository root.

```bash
docker compose up -d --build
```

1. Open [Metrix](http://127.0.0.1:8088). Under **Settings → Market data**, add a Fuyao API key, enable the source, and save.
2. Check the sync under **Instruments**, then search for a stock in **Market Workbench**. To track positions, create a brokerage account and add holdings under **My Portfolio**.
3. Enable a model under **AI models** to use Ask Me or Financial Analysis. Metrix supports OpenAI Chat Completions and Anthropic Messages.
4. Before using quantitative analysis, open **Quant data management**, choose data types and a date range, initialize all-market or selected instrument history, and inspect sync coverage.

**Access** — The workspace has no sign-in. Everyone who can reach it shares the same data and settings. Keep the default loopback binding. See the [deployment guide](./docs/deployment_en.md) for remote access and backups.

## Features

| Page | What you can do |
| --- | --- |
| Home and Market Workbench | Check market breadth and turnover, intraday quotes, forward-adjusted daily candles, moving averages, valuation, and drawdowns. |
| Sector Rotation | Compare daily and five-session returns, sector leaders, and net main fund flows. Inspect 10 or 20 sessions of northbound turnover. |
| Quant Analysis | Choose from 13 featured strategies or custom factors, compare historical backtests, track the top ten free-float shareholders, short-term sentiment and trade plans, and screen closing candidates at 14:30 on trading days. |
| Quant Data Management | Sync historical prices, valuation, financial reports, shareholders, classifications and minute bars, review data coverage and gaps, and retry sync jobs. |
| My Portfolio | Add positions in batches, filter by account, refresh prices, check P&L and unusual moves, and set take-profit plans. |
| Deep Research | Find A-share stocks and review company profiles, executives, shareholder transactions, events, valuation percentiles, and financial dashboards. Open Financial Analysis from the same page. |
| Ask Me | Ask follow-up questions, read streaming answers, stop or regenerate responses, and revisit conversations. |

![Account totals, unusual moves, and position details with sample data](./public/previews/en-light-portfolio.webp)

Metrix supports Chinese and English in light and dark themes. See the [illustrated guide](./docs/workspace_en.md) for filters, linked charts, and data definitions. You can also browse the [local product tour](http://127.0.0.1:8088/about#quant) and read feature and strategy guides in the [Help Center](http://127.0.0.1:8088/help). Screenshots use sample data.

## Runtime and development

The Vue 3 frontend and Fastify service use TypeScript and run in one Node.js 26 container. The first launch creates an empty SQLite database. Quant research creates a DuckDB database on demand. Both databases and the key share a data volume. See [settings](./docs/deployment_en.md#settings) and [local development](./docs/deployment_en.md#local-development).

## License

[MIT License](./LICENSE) | Copyright © 2026 bin.li
