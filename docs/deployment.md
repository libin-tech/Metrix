# Metrix 部署指南

[English](./deployment_en.md) · [功能介绍](../README.md) · [图文使用指南](./workspace.md) · [远程访问和备份](./private-deployment.md)

Metrix 为免登录的单工作台。任何可以访问它的人都能操作账户、持仓、对话和 API 配置。请保持回环地址绑定，禁止直连公网。

## Docker 部署

在仓库根目录运行以下命令。无需预先设置密码、创建表或安装采集脚本。

```bash
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:8088/ready
```

浏览器打开 [工作台](http://127.0.0.1:8088)。新服务使用 Compose 项目 `metrix-ts` 和独立数据卷（Compose 卷名 `metrix-data`，默认实际名称为 `metrix-ts_metrix-data`）。首次启动为空库，不读取旧版配置、账户或报告。若旧服务占用了 8088，可用 `FRONTEND_PORT=8090 docker compose up -d --build` 并访问新端口。

## 首次配置

1. 打开 [行情数据配置](http://127.0.0.1:8088/settings/market-data)，新增同花顺 Fuyao 配置，输入 API Key，启用并保存。未启用配置时不会请求 Fuyao。首次启用会尝试同步标的，也可以在[标的数据](http://127.0.0.1:8088/settings/stock-basic)中手动同步。
2. 打开工作台或行业轮动。首次请求在后台加载行业目录、成分、日线、报价和新浪资金。分批记录进度，当前核准的 90 个行业代码位于 `shared/industries.ts`。目录更改需核对后更新，缺项不会覆盖上一份完整结果。领涨股取有成交的 Fuyao 成分，主力净额为新浪 `r0_net` 逐股相加，5 日涨幅按行情日与前五个交易日的收盘点位计算。主力资金和报价的更新时间可能不同。
3. 在行情数据配置中按服务商额度设置最小请求间隔，默认 1100 毫秒。若每 30 秒只能请求一次，填 30000，首次加载行业可能超过 50 分钟。缓存时间独立设置，默认同一请求至少缓存 30 秒。保存即生效，无需重启。
4. 在 [AI 模型](http://127.0.0.1:8088/settings/ai-model)中选择 OpenAI 或 Anthropic，填写服务地址、模型名称和密钥。启用某个模型会停用先前的默认模型。运行测试会调用选定的服务。模型会收到所问问题、相关行情、新闻，以及问题涉及的持仓信息，请使用可信服务。
5. 在[券商账户](http://127.0.0.1:8088/settings/account-management)创建账户，再到[我的持仓](http://127.0.0.1:8088/portfolio)新增标的并刷新行情。添加账户不会自动导入券商数据。
6. 使用量化分析前，打开[量化数据管理](http://127.0.0.1:8088/settings/quant-data)，选择日期、数据类型和股票范围。留空股票代码可初始化全市场，默认日期区间为近五年。同步任务在后台执行；查看数据覆盖和历史记录详情，按缺失记录补齐数据。尾盘选股还需同步当日与前 5 个交易日的分钟行情。首次日线初始化后，服务启动时补齐历史缺口，交易日 18:00 后自动同步；遇到数据源故障、风控或限流时按随机递增间隔自动重试，并遵守数据源要求的暂停时间。页面可查看下次自动同步时间和状态。

设置列表和保存结果只显示密钥掩码，修改服务地址时请重新填写密钥。从本机通过 localhost、127.0.0.1 或 [::1] 打开设置时，编辑框中的眼睛按钮可临时显示已保存的 API Key。再次点击、切换标签页、关闭弹窗或等待 30 秒后会隐藏。工作台免登录，能通过本机端口或 SSH 隧道访问的用户都可查看，请仅限可信用户使用。Compose 的 `METRIX_LOOPBACK_PORT` 仅适用于回环地址端口映射。

交易日历与历史成交优先使用 BaoStock，需允许向 `public-api.baostock.com:10030` 建立出站连接。日历缺项会通过 HTTPS 查询 `www.szse.cn`。行情备用接口使用 `qt.gtimg.cn` 和 `push2his.eastmoney.com`。主备接口的覆盖范围见[数据源与缺项补齐](./workspace.md#数据源与缺项补齐)。

## 验证工作台

- 打开[行业轮动](http://127.0.0.1:8088/sector-rotation)，等待首次同步完成，检查热力图与资金排行。缺少风格指数配对时，北向成交额会自动铺满整行。成交额图使用沪深港通历史数据，更新时间可早于行情时间。详见[北向成交额图例](./workspace.md#对比北向成交额)。
- 在[行情工作台](http://127.0.0.1:8088/market-workbench)搜索一个已同步的标的并打开日 K。空仓时不会请求个股异动。已录入持仓但缺少价格或异动时，请核对 Fuyao 是否启用、报价时间和当前筛选条件。详见[持仓核对步骤](./workspace.md#录入和核对持仓)。
- 进入[量化分析](http://127.0.0.1:8088/quant)，确认历史数据已覆盖所选策略的因子和日期范围。选择一套精选或进阶及专题策略运行筛选，也可在策略库保存自定义条件，再用已覆盖的日期进行回测。自然语言生成策略需要启用 AI 模型。在量化数据管理中检查未完成任务或缺失记录。详见[量化分析使用指南](./workspace.md#量化分析)。
- 更新代码或预览图片后，Docker 部署需在原项目目录重新执行 `docker compose up -d --build`。仅重启现有容器不会替换镜像内的网页。升级前请先[备份数据](./private-deployment.md#持久化与备份)。

## 模型协议

连接测试、财报分析和聊天共用同一套模型配置。可填写服务根地址、含版本的 API 地址或完整端点。自定义网关带路径前缀时请包含版本，例如 `https://example.org/proxy/v1`。

| 协议 | 默认请求地址 | 认证及生成参数 |
| --- | --- | --- |
| OpenAI Chat Completions | https://api.openai.com/v1/chat/completions | Bearer 密钥，可设置温度。无需认证的兼容服务可留空密钥 |
| [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create) | https://api.anthropic.com/v1/messages | 使用 `x-api-key` 和 `anthropic-version: 2023-06-01`，最大输出默认为 4096 Token |

切换协议会重置地址并清空模型名称和密钥。更换地址后须重新输入密钥。Anthropic 的 [流式响应](https://platform.claude.com/docs/en/build-with-claude/streaming) 仅展示正文，未收到结束事件时标记为中断。连接测试会向所选服务发送一次简短请求，可能产生费用。

## 本地开发

建议使用 Node.js 26 与包清单指定的 pnpm 版本。开发环境默认在仓库的 `data/` 下创建 SQLite 数据库和 `secret.key`，量化数据按需写入同目录的 `quant.duckdb`。可用 `DATA_DIR` 指定独立目录。业务数据库、量化数据库与密钥需一同备份。

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
pnpm start
```

Vite 从根目录的 `index.html` 加载 `src/main.ts`。生产构建将网页输出到 `dist/web/`，由 Fastify 提供静态文件。构建后访问 [本地服务](http://127.0.0.1:8080)。开发时在两个终端分别执行 `pnpm dev` 和 `pnpm dev:web`，访问 [Vite](http://127.0.0.1:5173)。前端代理转发 API、流式聊天和 WebSocket。`pnpm check` 检查服务端、共享类型、测试和前端独立 TypeScript 模块。Vue 单文件组件通过生产构建和页面回归检查。

## 故障排查

打开「设置 → [日志管理](http://127.0.0.1:8088/settings/logs)」查看 Metrix 的接口请求、错误和后台任务异常。可按浏览器本地时间和级别筛选。4xx 记为警告，5xx 和流式对话失败记为错误。日志从新版服务启动后开始记录，SQLite 合计保留最近 10,000 条。页面只显示路由模板和必要的诊断信息，不记录请求头、查询参数、请求正文或响应正文。查看日志本身不会产生新记录。

选择「第三方接口 → 今日收盘后」，可查看北京时间当日 15:00 起发起的 HTTP 请求和 BaoStock TCP 调用。展开「接口汇总」查看当前筛选条件下各接口的调用次数。明细显示触发请求的本地路由或后台任务。缓存命中不计入。HTTP 耗时统计到收到响应头，状态码反映上游 HTTP 响应。第三方日志从升级后开始采集，旧日志会保留。

- `/health` 检查进程，`/ready` 检查本地数据库并返回行情配置状态。上游限流不会让容器重启。
- `docker compose logs --tail 100 metrix` 查看启动和服务错误。重启使用 `docker compose restart metrix`。
- 缺少行情时检查密钥、请求间隔、交易日及源端限制。盘前、停牌或上游异常时可能只有较早的快照。行业方案未使用旧版演示数据兜底。
- 构建和运行命令均从仓库根目录执行，前后端共用根目录包清单和锁文件。
