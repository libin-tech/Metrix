# 在自己的服务器上使用 Metrix

Metrix 的所有访问者都能查看和修改同一套持仓、对话和 API 配置。请让服务只在回环地址上监听。远程使用时，可通过 SSH 端口转发访问工作台。

## 启动和访问

1. 在服务器上按照[Docker 部署步骤](./deployment.md#docker-部署)启动服务。首次启动自动创建空的 SQLite 数据库。
2. 在服务器上执行 `docker compose ps`，确认只发布了 `127.0.0.1:8088`。无需发布其他端口。
3. 在本地终端执行下列命令，把 `your-host` 换成你的 SSH 主机名。若更改了服务器的 `FRONTEND_PORT`，同步替换命令中最后一个端口号。

```bash
ssh -N -L 127.0.0.1:8088:127.0.0.1:8088 your-host
```

保持终端打开，在本地浏览器访问 [Metrix](http://127.0.0.1:8088)。按 Ctrl+C 关闭隧道。不要把工作台或 `/api` 直接暴露到公网。

## 持久化与备份

Compose 中的 `metrix-data` 卷保存整个 `/app/data` 目录。默认项目名为 `metrix-ts`，Docker 中对应的卷名通常为 `metrix-ts_metrix-data`。普通停止和重新创建容器会保留数据。删除卷会丢失所有记录。

为保证 SQLite、量化数据库 `quant.duckdb` 和密钥一致，以下示例在停服期间复制完整目录。量化数据库按需创建，首次使用前可能尚不存在。

```bash
umask 077
backupDir="backups/metrix-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backupDir"
docker compose stop metrix
docker compose cp metrix:/app/data/. "$backupDir"
docker compose start metrix
test -s "$backupDir/metrix.db" && test -s "$backupDir/secret.key"
```

备份包含解密密钥，需加密保存。恢复时使用同一版本，在隔离的空目录还原全部文件并确保运行用户可读写。切勿覆盖正在使用的数据卷。

## 更新后检查

完成备份后，在原项目目录按[部署指南](./deployment.md#验证工作台)重新构建并检查工作台。保持 Compose 项目名和卷配置不变。若原有账户、持仓和报告同时消失，先核对当前实例挂载的数据卷，再决定是否恢复备份。不要删除旧卷。
