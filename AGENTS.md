# AGENTS.md

本文件用于约束本仓库的默认开发流程，目标是减少重复沟通、减少返工，并让改动和当前项目结构保持一致。

如果本文件与仓库中的脚本、工作流、代码现状不一致，以实际可执行内容为准，并在相关改动中顺手修正文档，避免规则继续漂移。

前端专属规范存放在 `src/AGENTS.md`，与本文件的通用规范一同生效。

# 项目结构
- 默认开发入口为根目录 package.json。使用 pnpm，锁文件为 pnpm-lock.yaml。
- 前端源码位于 `src/`，静态资源位于 `public/`。`index.html` 和 `vite.config.ts` 位于根目录。前端采用 Vue 3、TypeScript 和 Vite。开发前阅读 src/AGENTS.md。
- 服务端位于 server/，采用 TypeScript、Fastify 和 Node 内置 SQLite。前后端共享类型与行业目录位于 shared/。
- Vite 仅将网页构建到 `dist/web/`，服务端及共享代码分别编译到 `dist/server/` 和 `dist/shared/`。
- 在根目录执行 pnpm check、pnpm test 和 pnpm build。接口基线位于 tests/endpoints.txt。

# 通用规范
- 使用驼峰命名法。
- 重复逻辑必须抽离成方法。
- 逻辑分支超过2个时，必须设计模式。
- 禁止使用 `if` 嵌套 `if`。
- 无用的代码、注释、文件、目录、配置、图片、文档、测试代码需要删除。

# 分支规范
## 1. 默认分支
默认分支为 `master`

## 2. 默认开发流程
1. 需求分支：创建 `feature` 分支，命名规则为 `feature/xxx`
2. 迭代分支：创建 `iteration` 分支，命名规则为 `iteration/xxx`
3. 缺陷分支：创建 `bugfix` 分支，命名规则为 `bugfix/xxx`
