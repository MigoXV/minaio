# MinaIO 容器构建与发布

在仓库根目录构建并手动指定标签。

```bash
docker build -t registry.cn-hangzhou.aliyuncs.com/migo-dl/minaio:0.3.1a1 .
```

默认构建使用工作树中的源码，包括未提交的文件。Git 元数据排除在构建上下文之外；如未提供 `MINIO_BUILD_REVISION` 和 `MINIO_BUILD_COMMIT_TIME` 构建参数，服务端显示构建时间和全零提交 ID。镜像标签不决定服务端版本。

Dockerfile 使用 `registry.cn-hangzhou.aliyuncs.com/migo-dl/node:24-alpine-pnpm-builder` 编译控制台和 Go 服务。构建校验 Go 1.24.8 压缩包的上游 SHA-256，使用 pnpm 10.33.0 与前端锁文件，并通过 `consoleembed` 标签嵌入前端静态资源。

最终的 `scratch` 镜像启动 `/usr/local/bin/minaio`，提供 `minio` 兼容链接，包含静态链接二进制、构建镜像的公共 CA 证书、Go 的上海时区数据和 UID 1000 用户。私密运行文件及对象数据应保存在开发仓库之外。

每次发布手动在 `registry.cn-hangzhou.aliyuncs.com/migo-dl/minaio` 下选择标签，必要时标明目标平台。隔离验收后执行 `docker push "$image"` 并记录仓库返回的摘要。MinaIO 通过切换已验证的镜像升级，服务端原地更新已停用。

可选构建参数包括 Go 下载及依赖镜像 `GO_DOWNLOAD_BASE`、`GOPROXY`，以及用于保留旧版控制台静态资源的 `MINIO_PREVIOUS_CONSOLE_URL`。如果代理监听 Docker 宿主机的回环地址，可在本地 Linux 构建器添加 `--network host --allow network.host` 以及 `--build-arg HTTP_PROXY --build-arg HTTPS_PROXY --build-arg NO_PROXY`。

生产容器使用宿主机网络，两个后端监听地址为 127.0.0.1:19000 和 127.0.0.1:19001。现有 HTTPS 网关继续在 LAN 的 9000 和 9001 端口提供服务。

- 将生产数据目录挂载到 `/data`，可写的 MinIO 主目录挂载到 `/var/lib/minio`，证书目录挂载到 `/certs`。
- 将非私密配置挂载到 `/etc/minio/runtime.env`，管理员凭据文件挂载到 `/run/secrets`。
- 设置 `MINIO_CONFIG_ENV_FILE`、`MINIO_ROOT_USER_FILE` 和 `MINIO_ROOT_PASSWORD_FILE` 对应这些挂载路径。凭据文件变量使用相对 `/run/secrets` 的文件名。
- 使用 Docker 的 `unless-stopped` 重启策略。生产容器运行期间，保持旧 MinIO systemd 服务停止。

切换前先使用空的独立数据目录测试镜像。迁移时预复制生产数据，停止旧服务，完成并验证最后一次离线同步，将原数据目录保留为冷快照。

`cutover-once.sh` 执行最后一次同步、移除旧服务、启动固定镜像并运行只读验收。该脚本用于一次性迁移，已有生产容器时会拒绝替换。

如果容器验收失败，先停止容器，再使用保留的宿主机二进制和新生产数据目录启动服务。容器接受写入后，旧快照仅用于保留迁移前的数据。

后续控制台或服务端发布应先使用已构建镜像、空的独立数据目录和合成凭据运行，执行 `console/test-management.mjs` 及浏览器冒烟测试。停止测试容器后执行：

```bash
bash ops/minio-lan/container/promote-candidate.sh <已验证的镜像>
```

发布脚本记录只读对象清单、保持 HTTPS 网关活跃，仅替换后端容器，检查两个端口及对象清单。验收失败时恢复已停止的上一容器，验收成功后保留上一镜像和容器供手动回滚。
