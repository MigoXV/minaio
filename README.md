# MinaIO

MinaIO 是基于 MinIO 的 S3 兼容对象存储服务，提供 Web 控制台、存储桶和访问管理，以及图像、音频、视频、PDF 和文本对象预览。项目沿用 [GNU AGPL v3](LICENSE)。上游项目及其贡献者见 [MinIO 源码](https://github.com/minio/minio)、[NOTICE](NOTICE) 和 [Console 源码来源](console/UPSTREAM.md)。

## 开发环境

需要 Go 1.24.8、Node.js 24 和 pnpm 10.33.0。

- `cmd/` 和 `internal/` 是对象存储服务端。
- `console/api/`、`console/models/` 和 `console/pkg/` 是控制台 Go 接口及配套代码。
- `console/web-app/` 是可独立开发的 React 前端。
- `ops/` 是镜像发布及内网部署工具。

### 启动后端

在仓库根目录执行：

```bash
MINIO_ROOT_USER=localadmin \
MINIO_ROOT_PASSWORD=local-development-only \
MINIO_BROWSER_REDIRECT_URL=http://127.0.0.1:3000 \
go run . server \
  --address 127.0.0.1:9000 \
  --console-address 127.0.0.1:9001 \
  .local/dev-data
```

Go 在启动时编译服务端；修改 Go 源码后重启进程即可。使用独立的 `.local/dev-data` 保存开发数据。

### 启动前端

另开一个终端：

```bash
cd console/web-app
pnpm install
pnpm dev
```

打开 <http://127.0.0.1:3000>，使用上面的本地测试账号登录。React 开发服务器支持热更新。浏览器通过开发代理访问控制台 API 和 WebSocket。S3 客户端连接 <http://127.0.0.1:9000>。

开发前端默认监听回环地址，若需要调整端口，可通过 `PORT` 配置。后端 Console 地址可通过前端进程的 `MINAIO_CONSOLE_API_URL` 配置，默认是 `http://127.0.0.1:9001`。

## 构建完整二进制

生产构建将前端静态资源嵌入 Go 二进制。在仓库根目录执行：

```bash
pnpm --dir console/web-app install --frozen-lockfile
pnpm --dir console/web-app build
CGO_ENABLED=0 go build -mod=readonly -tags kqueue,consoleembed -o minaio .
```

```bash
MINIO_ROOT_USER=localadmin \
MINIO_ROOT_PASSWORD=local-development-only \
./minaio server --address 127.0.0.1:9000 --console-address 127.0.0.1:9001 .local/dev-data
```

完整二进制的控制台入口为 <http://127.0.0.1:9001>。Go 模块路径为 `github.com/MigoXV/minaio`，历史标签 `v0.1.0` 对应改名前的模块。默认的 `go run`、`go build` 和 `go install` 生成 API 服务，`consoleembed` 标签要求存在已构建的前端资源。

## 构建镜像

在仓库根目录手动指定镜像标签：

```bash
docker build -t registry.cn-hangzhou.aliyuncs.com/migo-dl/minaio:0.3.1a1 .
```

生产候选镜像的构建与验证步骤见[容器发布说明](ops/minio-lan/container/README.md)。MinaIO 通过替换已验证的镜像升级，服务端原地更新已停用。

- [控制台构建与回归测试](console/README.md)
- [内网部署与运行验证](ops/minio-lan/README.md)
- [贡献指南](CONTRIBUTING.md)

`docs/` 含上游 MinIO 功能参考，其中的 MinIO 官方镜像、下载地址和历史示例仍指向上游。
