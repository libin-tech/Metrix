# Metrix

中文 · [English](./README_en.md) · [图文使用指南](./docs/workspace.md) · [部署指南](./docs/deployment.md) · [变更记录](./CHANGELOG.md)

Metrix（Metric + Matrix）是面向 A 股研究的开源工作台。你可以从行业资金流向定位板块，查看个股行情和持仓异动，再用 AI 整理个股评估与收盘复盘。

![行业轮动中的一级行业热力图和主力资金净流入排行，示例数据](./public/previews/zh-CN-light-rotation.webp)

## 快速启动

在仓库根目录运行以下命令。

```bash
docker compose up -d --build
```

1. 打开 [Metrix](http://127.0.0.1:8088)，进入「设置 → 行情数据」，添加同花顺 Fuyao 的 API Key，启用并保存。
2. 在「标的数据」确认同步完成，进入「行情工作台」搜索股票。想跟踪自己的持仓，先在「券商账户」创建账户，再到「我的持仓」新增标的。
3. 使用问一问、标的评估或大盘复盘时，在「AI 模型」中启用一个模型。支持 OpenAI Chat Completions 和 Anthropic Messages。

**访问范围**　工作台免登录，所有访问者共享数据和设置。默认只绑定本机。远程访问和备份请参阅[私有部署说明](./docs/private-deployment.md)。

## 功能特性

| 页面 | 主要操作 |
| --- | --- |
| 首页与行情工作台 | 查看市场广度、成交额与个股分时、前复权日 K、均线、估值和回撤。 |
| 行业轮动 | 对照当日与近 5 日行业表现、领涨股和主力净流入，回看近 10 或 20 个交易日的北向成交额。 |
| 我的持仓 | 分账户批量录入，刷新行情核对盈亏，按当前列表查看异动，设置止盈计划并发起评估。 |
| 标的评估 | 结合行情、技术指标、筹码分布与资讯生成报告，可通过飞书机器人推送。 |
| 问一问 | 围绕标的多轮提问，查看流式回答，停止或重新生成回复，回看历史对话。 |
| 大盘复盘 | 手动生成复盘或在交易日盘后自动生成，按日期回看报告。 |

![我的持仓中的账户汇总、当日异动和持仓明细，示例数据](./public/previews/zh-CN-light-portfolio.webp)

界面支持中英文和明暗主题。[图文使用指南](./docs/workspace.md)介绍筛选、图表联动和数据口径，也可以打开本地的[产品介绍页](http://127.0.0.1:8088/about#features)切换预览。截图使用示例数据，仅供演示。

## 运行与开发

Vue 3 前端和 Fastify 服务使用 TypeScript，在同一个 Node.js 26 容器中运行。首次启动会创建空的 SQLite 数据库。数据库与密钥保存在同一个数据卷中。详见[首次配置](./docs/deployment.md#首次配置)和[本地开发](./docs/deployment.md#本地开发)。

## 许可证

[MIT License](./LICENSE) | Copyright © 2026 bin.li
