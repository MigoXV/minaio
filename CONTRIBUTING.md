# 为 MinaIO 贡献代码

在 [MinaIO GitHub 仓库](https://github.com/MigoXV/minaio)创建分支或派生仓库，以 `dev` 为开发基线。通过 Pull Request 提交改动，并附上验证结果。

```sh
git clone https://github.com/MigoXV/minaio.git
cd minaio
git switch -c my-change origin/dev
MINIO_API_REQUESTS_MAX=10000 CGO_ENABLED=0 go test -tags kqueue,dev ./...
pnpm --dir console/web-app install --frozen-lockfile
CI=true pnpm --dir console/web-app test --watchAll=false --runInBand
```

Go 和 Console 工具链见[项目说明](README.md)与[控制台构建说明](console/README.md)。Console 行为变更使用回环地址上的隔离实例验收。

同步上游时，可添加独立的 MinIO 上游远端，并在分支上检查冲突及兼容性：

```sh
git remote add upstream https://github.com/minio/minio.git
git fetch upstream
```
