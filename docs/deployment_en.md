# Deploying Metrix

[中文](./deployment.md) · [Features](../README_en.md) · [Illustrated guide](./workspace_en.md)

This is a private, shared workspace without authentication. Everyone with access can change all records and service settings. Keep the loopback binding and use SSH forwarding for remote access.

## Docker

Run these commands at the repository root.

```bash
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:8088/ready
```

Open [the workspace](http://127.0.0.1:8088). The `metrix-ts` Compose project uses one Node.js 26 container and an independent `metrix-data` volume (normally named `metrix-ts_metrix-data` by Docker). It starts empty. Set `FRONTEND_PORT` if port 8088 is occupied. Stop the service and back up the full `/app/data` directory, including `secret.key`, SQLite files and `quant.duckdb` when initialized. Encrypt backups and do not delete the volume.

## Settings

Open [Market Data Config](http://127.0.0.1:8088/settings/market-data), add a Fuyao API key, then enable and save it. Only an active configuration allows Fuyao requests. Enabling the source starts an initial sync if the instrument list is empty. Check [Instruments](http://127.0.0.1:8088/settings/stock-basic) and run a manual sync if needed. Under Market data, set the minimum interval between requests (default 1100 ms) and the minimum cache duration for identical requests (default 30 seconds). Changes take effect without a restart. A 30-second global interval may require over 50 minutes for initial industry loading. Opening the dashboard or rotation page starts background loading. The last complete snapshot survives upstream failures. The project uses Fuyao constituents and quotes, Sina flows, Tencent minute data, Eastmoney disclosures and BaoStock calendar and turnover data. Allow outbound access to `public-api.baostock.com:10030` for BaoStock.

Choose OpenAI Chat Completions or [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create). Activating a model replaces the previous default for chat and financial analysis. Enter the model ID and a trusted service URL. You can supply the service root, a versioned base or the full endpoint. OpenAI uses /v1/chat/completions and Bearer authentication. Anthropic uses /v1/messages with an API key and a default output limit of 4096 tokens. Supply a new key when switching protocols or changing the endpoint. A connection test sends a short request and may incur charges. The service sends relevant prompts and market or portfolio context to the selected model.

Settings lists and save responses mask credentials. From localhost, 127.0.0.1 or [::1], use the eye in the editor to view a saved API key. It hides again on a second click, tab change, dialog close or after 30 seconds. Anyone with access to the local port or SSH tunnel can view these values. Restrict access to trusted users. Only use Compose’s `METRIX_LOOPBACK_PORT` with a loopback port binding.

Before using quantitative analysis, open [Quant data management](http://127.0.0.1:8088/settings/quant-data). Choose a date range, data types and instrument scope; blank stock codes initialize the available market. The default date range covers the previous five years. Review background job details and coverage, and retry gaps as needed. Closing selection also requires minute bars for the session and the preceding five trading sessions. After initial daily-price synchronization, the service catches up at startup and syncs after 18:00 on trading days. Source failures, restrictions and rate limits trigger automatic retries with randomized backoff, respecting provider cooldowns. Check the next automatic run and status on the data management page.

## Verify the workspace

- Open [Sector Rotation](http://127.0.0.1:8088/sector-rotation) and wait for the heatmap and flow ranking. The northbound chart fills the row if paired style indices are unavailable. Its latest session may precede the quote date. See [northbound turnover](./workspace_en.md#compare-northbound-turnover).
- Search for a synced instrument in [Market Workbench](http://127.0.0.1:8088/market-workbench). Create a [brokerage account](http://127.0.0.1:8088/settings/account-management) and enter positions manually in [My Portfolio](http://127.0.0.1:8088/portfolio). Refresh prices and check the timestamp. Empty portfolios skip the unusual moves request. See [portfolio checks](./workspace_en.md#add-and-check-holdings).
- Open [Quant Analysis](http://127.0.0.1:8088/quant). Confirm coverage for a featured or advanced and specialized strategy, run a screen, or save custom conditions in the Strategy library, then backtest a covered date range. Natural-language strategy generation requires an active AI model. Review incomplete jobs and gaps in Quant data management. See the [quant research guide](./workspace_en.md#quant-research).
- For remote use, run `ssh -N -L 127.0.0.1:8088:127.0.0.1:8088 your-host` locally and keep the tunnel open. Before upgrading, back up the data directory as described above. To deploy updated code or screenshots, run `docker compose up -d --build` from the original project directory. Restarting an existing container keeps its old assets.

## Troubleshooting

Open Settings → [Logs](http://127.0.0.1:8088/settings/logs) to filter Metrix API requests and background task failures by local time and severity. HTTP 4xx responses appear as warnings. HTTP 5xx responses and failed chat streams appear as errors. SQLite retains the latest 10,000 entries across both views from the first start of the updated server. Entries use route templates and omit headers, query strings, and request and response bodies. Reading logs creates no new entries. Run `docker compose logs --tail 100 metrix` for startup diagnostics.

Select Third-party → After close for HTTP requests and BaoStock TCP operations started since 15:00 today in Shanghai. Expand Breakdown for counts across all matching pages. Each row shows the originating route or task. Cache hits are excluded. HTTP duration measures time to response headers and the status is the upstream HTTP status. Logging of external requests starts after the upgrade. Existing logs are retained.

## Local development

Use Node.js 26 and the pinned pnpm version. Run `pnpm install --frozen-lockfile`, `pnpm check` and `pnpm test`. Run `pnpm dev` and `pnpm dev:web` in separate terminals for live development. Vite loads `src/main.ts` from the root `index.html`. Fastify serves the compiled site from `dist/web/`. To serve the built app on port 8080, use `pnpm build` and `pnpm start`. The default local directory is `data/`; it contains the SQLite database, encryption key and the quant database created on demand. Override it with `DATA_DIR`.
