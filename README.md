# MinaIO

MinaIO 是基于 MinIO 的 S3 兼容对象存储服务，提供内置 Web 控制台、存储桶和访问管理，以及图像、音频、视频、PDF 和文本对象预览。项目沿用 [GNU AGPL v3](LICENSE)。上游项目及其贡献者见 [MinIO 源码](https://github.com/minio/minio)和 [NOTICE](NOTICE)。

## 构建镜像

在仓库根目录手动指定镜像标签：

```bash
docker build -t registry.cn-hangzhou.aliyuncs.com/migo-dl/minaio:0.3.0a1 .
```

## 从源码运行

使用 Go 1.24.8。从 MinaIO 的提交检出源码后，在仓库根目录执行：

```sh
CGO_ENABLED=0 go build -mod=readonly -tags kqueue -o ./minaio .
export MINIO_ROOT_USER=localadmin
export MINIO_ROOT_PASSWORD=local-development-only
./minaio server --address 127.0.0.1:9000 --console-address 127.0.0.1:9001 ./data-bin
```

在浏览器打开 <http://127.0.0.1:9001>。现有 S3 客户端可连接 <http://127.0.0.1:9000>。以上账户和密码仅用于本地测试。

Go 模块路径为 `github.com/MigoXV/minaio`。从远端安装时，给 `go install github.com/MigoXV/minaio@<提交SHA>` 指定包含新模块路径的提交。历史标签 `v0.1.0` 对应改名前的模块。本地 `make install` 会安装 `minaio`，并在 `minio` 路径空闲时创建兼容链接。

## 构建定制控制台与发布镜像

开发构建通过 `bash ops/minio-lan/build.sh` 将定制控制台嵌入 `.local/minaio`。生产候选镜像的构建与验证步骤见[容器发布说明](ops/minio-lan/container/README.md)，镜像仓库为 `registry.cn-hangzhou.aliyuncs.com/migo-dl/minaio`。MinaIO 通过替换已验证的镜像升级，服务端原地更新已停用。

- [定制控制台构建与回归测试](console-custom/README.md)
- [内网部署与运行验证](ops/minio-lan/README.md)
- [贡献指南](CONTRIBUTING.md)

`docs/` 含上游 MinIO 功能参考，其中的 MinIO 官方镜像、下载地址和历史示例仍指向上游。
