# MinaIO 控制台

## Mina UI 组件迁移

控制台使用 `@eacsu/mina-ui@0.5.0-alpha.0`、`@eacsu/mina-audio@0.3.0-alpha.0`、`@eacsu/mina-charts@0.5.0-alpha.1`。组件与样式从包直接导入，构建不依赖开发机上的组件库源码。[共享组件](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=456-438)与原画板沿用白垣、苍渊两套颜色变量。

- [登录](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=182-628)保留品牌和动态曲线。首次[许可确认](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=180-728)可展开 FAQ，须明确确认或退出。
- [存储桶](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=174-628)使用 ResourceCard。点卡片浏览对象，配置图标单独进入桶设置。创建后遇到列表缓存滞后时会自动复查，最多两次。
- 顶栏通过点击或键盘展开菜单。手机将页面入口合并到导航菜单。[外观设置](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=182-636)可跟随系统或固定主题，返回时保留工作区状态。顶栏主题按钮支持单击切换和右键或 Shift+F10 切换跟随模式。
- 系统管理共用 Mina UI 标签页。概览使用 CardGrid、Card 和 Dropdown。对象浏览、上传、媒体、桶配置和访问管理使用同一套表单、菜单和弹层。按 Ctrl+K 或 ⌘K 可搜索可见页面和存储桶。右键单击文件名可以打开预览、详情和下载菜单。
- React 与 React DOM 使用 19.3.1。MDS 1.1.5 内置 React 18 的 JSX 运行时。pnpm 安装时应用版本绑定的 MDS 补丁，让旧控件复用应用的 `react/jsx-runtime`。升级 MDS 时需重新核对。

[本地补充组件与回收清单](./MINA-UI.md)列出了实现文件、设计稿和回归入口。

## 2026-12-14 MinaIO 控制台设计同步

[Figma 功能对照](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=184-1041) 链接当前业务页。下方早期设计记录仅供追溯。

- [浏览对象](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=174-630)时，单击文件名或按 Enter 直接预览。目录名进入目录。详情在桌面打开 320 px 侧栏，在手机打开底部面板。对象行高 42 px，行内操作高 32 px。桌面管理页常规行高 44 px，长字段可换行。常规表单控件高 40 px。
- 文字路径可直接回到上级，长路径用省略号收起祖先目录。「同级目录」支持切换层级，「编辑路径」保留键盘操作与异步补全。
- 批量删除按勾选列表确认，详情删除按当前对象确认。递归目录和全部版本单独提示影响。失败项保留供重试。上传队列支持重试单个文件或全部失败项，跳过已取消和已完成的文件。
- 分享默认选择服务端允许的最长时限，上限 7 天。界面按实际秒数显示，时限获取失败后可重试。历史回溯按本地时间输入，提交 UTC 时间。新建路径用于进入前缀，上传后才有实际对象。
- 点击音频对象直接打开 Mina Audio 原生分析窗口。桌面使用参数侧栏，手机使用全屏工作台和参数抽屉。
- [存储桶配置](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=176-630)分为访问策略和版本控制。切换标签或更新版本状态保留策略草稿。[访问管理](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=173-631)可搜索组成员、按行移除、创建自定义策略和更新关联。内置策略在控制台只读，新密钥秘密值仅在创建后展示一次。
- [系统管理](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=173-632)包含驱动器容量、六类配置字段目录和许可证。取消首次许可确认会退出登录。[登录与外观](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=173-633)使用 MinaIO 标志和白垣、苍渊双主题。桌面顶栏高 64 px，宽度不超过 600 px 时顶栏高 56 px。

### 系统概览

[桌面端](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=176-628)和[移动端](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=288-305)使用同一接口 `GET /api/v1/manage/overview`，沿用 `admin:ServerInfo` 权限。

- 页面可见时每分钟刷新一次。返回页面时，距最近一次成功刷新已满一分钟会补刷。请求失败时标明数据已过期，收到 401 或 403 时清除上次的结果。
- 存储桶、对象、版本、删除标记和对象占用来自后台扫描，可能晚于实际写入。统计错误或初始化时显示「—」。刷新时间表示页面最近一次成功读取数据的时间。
- 磁盘容量来自数据路径所在的文件系统，包含其他应用占用的空间。各驱动器分开列示，避免重复累加共享文件系统。占用率达到 80% 时提示余量偏低，达到 90% 时提示接近满盘。
- Mina Charts 用当前快照绘制单盘已用与可用分布，剩余差额归为其他。多盘以同一单位对比在线驱动器，保留各盘路径、告警和原始读数。容量缺失、无效或离线的驱动器只进入明细。
- 多节点部署会自动展开出现异常的节点。存储桶配置和访问管理入口在「更多操作」中，按当前账号权限显示。

### 接口兼容性

管理接口 `/api/v1/manage/buckets/{bucket}/policy` 的 PUT 只接受非空策略对象序列化后的字符串。提交空字符串会返回 HTTP 400。移除已保存的桶策略须显式使用 DELETE。详见 [OpenAPI](management-openapi.yaml)。Console 删除补丁按完整对象键或以斜杠结尾的目录前缀匹配，枚举失败会向客户端报告错误。

### 隔离验收

准备候选构建和仅监听回环地址的独立实例。首次验收需安装浏览器及 FFmpeg，先执行媒体测试生成后续界面回归所需的音视频样本。以下命令会创建和删除测试数据。

在仓库根目录准备独立验收账号，并安装 Playwright 浏览器。

```bash
mkdir -p .local/design-sync-test
printf '%s\n' 'MINIO_ROOT_USER=localadmin' 'MINIO_ROOT_PASSWORD=local-development-only' > .local/design-sync-test/env
chmod 600 .local/design-sync-test/env
pnpm --dir console/web-app exec playwright install chromium
```

使用上述凭据启动隔离实例，S3 使用 19100 端口，嵌入式控制台使用 19101 端口。若验收开发模式，将前端端口设为 19201，代理目标设为 `http://127.0.0.1:19101`，并将媒体及管理接口测试的控制台地址调整为 `http://127.0.0.1:19201`。完整界面回归 `test-v2.mjs` 用于验收嵌入式候选构建。

```bash
TEST_FFMPEG=ffmpeg MINIO_TEST_S3=http://127.0.0.1:19100 MINIO_TEST_CONSOLE=http://127.0.0.1:19101 MINIO_TEST_ENV=.local/design-sync-test/env node console/test-v2-media.mjs
MINIO_TEST_S3=http://127.0.0.1:19100 MINIO_TEST_ENV=.local/design-sync-test/env node console/test-v2.mjs http://127.0.0.1:19101
node console/test-management.mjs http://127.0.0.1:19100 http://127.0.0.1:19101 .local/design-sync-test/env
```

`test-v2.mjs` 校验真实上传、重试、分享下载、标签、版本恢复、IAM 管理、双主题、控件几何和权限；截图及报告位于 `.local/figma-v2/acceptance/`。`test-v2-media.mjs` 补充选区试听、参数侧栏、跨窗口往返定位、损坏和超限文件验证。两个脚本均限制为回环隔离实例。下方 10 月 23 日内容保留为历史说明，其旧画板编号和控件尺寸不适用于 v2。

## 2026-10-23 设计同步

同步当前 Figma 的单栏登录、共享字段、连续管理表格、对象详情操作和预览容器。登录、校验失败及提交中使用同一 330px 表单，按钮下预留 44px 反馈区；凭据错误与服务故障分别提示。登录与管理字段桌面为 32px 高、2px 圆角，窄屏管理页沿用较大的操作热区。主题仍共享既有语义颜色。

播放和暂停共用固定 88×32 控件及 16×16 图标槽，时间码使用等宽数字。关闭入口为带可访问名称的图标按钮；主按钮悬停保持主题配色。许可证页仅同步布局和主题角色，沿用现有产品与许可内容。

`web-app/src/screens/LoginPage/` 是登录页源码，认证继续使用原有 API、会话与重定向。新增登录错误映射单元测试和完整设计截图验收：

```bash
node console/test-design-sync.mjs http://127.0.0.1:19100 http://127.0.0.1:19101 .local/design-sync-test/env
MINIO_TEST_S3=http://127.0.0.1:19100 MINIO_TEST_CONSOLE=http://127.0.0.1:19101 MINIO_TEST_ENV="$PWD/.local/design-sync-test/env" node console/test-preview.mjs
```

设计验收只允许显式指定的回环测试实例，截图和报告保存在 `.local/design-sync-test/screenshots/`。音频回归可用 `TEST_FFMPEG` 生成格式样本，也会复用 `.local/audio-tests/` 中已生成的样本；运行时不依赖 FFmpeg。生产小范围验收默认从现有生产 secrets 读取凭据，也可显式传入 `MINIO_TEST_ENV`；秘密值不写入测试输出。

## 管理工作区（已上线首批）

`/manage` 提供系统概览、存储桶配置、用户、组、策略、我的访问密钥和只读系统配置字段目录。用户、组、策略与服务账号通过同源 `/api/v1/manage/*` 接口访问；Console 使用现有会话的 STS 凭据调用 MinIO Admin/S3 API。浏览器不持有 root 密钥，列表不返回用户或服务账号秘密值；创建访问密钥时只回显一次。写请求要求同源 `Origin`，实际操作再次由 MinIO 权限校验。配置目录只读取 help 元数据，不回显当前密钥字段值。接口契约见 [`management-openapi.yaml`](management-openapi.yaml)，完整实施状态见 [`PRODUCT_PLAN.md`](PRODUCT_PLAN.md)。

当前运行版的七个页面已同步至 [Figma 管理工作区](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw?node-id=104-921)，每页有白垣和苍渊两种可编辑画板。画板全部使用示例数据。

## 音频对象预览


使用 `@eacsu/mina-audio/workbench` 的 `AudioAnalysisDialog` 和同一音源的 `useAudioPlayer`。默认暂停，选区试听、声道、FFT、帧移、频率轴、动态范围、色带与计算后端由组件库管理。控制台负责鉴权地址、对象版本与关闭时的路由恢复。下载可从对象列表或详情进入。

WAV、MP3、FLAC 直接将对象地址交给原生窗口。工作台自行管理流式分析、窗口定位和波形索引。跨窗口跳转时保留视图，压缩格式定位可能需要从头顺序解码。

其他浏览器能解码的短音频将第一声道转换为内存中的浮点 WAV 供工作台分析，播放仍使用原文件。转换上限为 64 MiB、10 分钟和解码后 128 MiB PCM。超限或转换失败时保留播放及下载，浏览器无法播放时提示下载。

## 开发与可重复构建

```bash
cd console/web-app
pnpm install
pnpm dev
```

后端直接使用仓库根目录的 `go run` 命令，见[开发环境说明](../README.md#开发环境)。前端通过同源代理转发 `/api` 和 `/ws/objectManager`，热更新使用 React 开发服务器的 `/ws` 路径。

pnpm 使用扁平的 `node_modules` 布局兼容现有 CRA 依赖，锁文件保留原有组件版本。PDF.js 在 Node.js 中使用的可选原生 `canvas` 依赖不参与浏览器预览，因此在依赖配置中排除，避免未编译的原生模块影响 Jest。


生产镜像的 Go 和前端都在 Docker 内编译，命令见[容器发布说明](../ops/minio-lan/container/README.md)。下方命令用于需要单独输出本地候选二进制的开发场景。

```bash
MINIO_PREVIOUS_CONSOLE_URL=http://127.0.0.1:19001/ bash console/build-candidate.sh
```

Console 源码来自固定上游版本，见[来源说明](UPSTREAM.md)。前端以 pnpm 10.33.0 和锁文件构建，Go 使用 `consoleembed` 构建标签将静态资源嵌入 MinaIO。

原 `minio/mds` 下载地址已不可用。此锁文件通过 `bexsoft/mds` 镜像获取**相同 Git 提交** `400914d72cb3ffa27d600e0ae1f17ece2182ec22` 的 MDS 1.1.5；没有切换到镜像的新版本。依赖及原项目许可证均保持不变。

构建通过 `web-app/scripts/worker-public-path.cjs` 让 Webpack 从脚本 URL 推导解码 Worker 的分块地址。默认 CSP 的 `script-src` 允许 MP3 和 FLAC 解码所需的 `wasm-unsafe-eval`。自定义网关或实例策略时保留此配置。

## 验证

单元测试在准备好的前端工作目录中执行：

```bash
cd console/web-app
CI=true pnpm test audioAnalysis.test.ts --watchAll=false --runInBand
```

媒体测试见上文「隔离验收」。设置 `TEST_FFMPEG` 为本地 FFmpeg 可执行路径，可额外生成六种短音频和超过十分钟的 MP3、FLAC。`test-preview.mjs` 复用同一套回环测试。

## Figma 工作区同步

设计来源：MinIO 控制台归档，文件 `GM2b1hNNlKvKUxanutF1kw`。实现对象浏览、对象详情、音频工作台和外观主题；设计画板中的文件名、音频图形和测量值均由实际数据提供。

- 白垣 / 苍渊共享布局和语义颜色，默认跟随系统；偏好保存在浏览器 `minio-appearance` 中。首次绘制前解析主题，切换保留播放、选区和已完成的分析。
- `web-app/src/custom/` 存放主题、组件和从设计下载的图标。音频预览、工作区及对象删除功能直接维护于对应源码中。

### 已运行实例的候选发布

按[容器发布说明](../ops/minio-lan/container/README.md)构建并手动打 tag。

```bash
# 先用独立数据目录与合成账户在 19100/19101 验证：
node console/test-management.mjs http://127.0.0.1:19100 http://127.0.0.1:19101 .local/management-test/env
# 验证后把测试容器停掉，再执行：
bash ops/minio-lan/container/promote-candidate.sh registry.cn-hangzhou.aliyuncs.com/migo-dl/minaio:0.3.1a1-amd64
```

将 `MINIO_PREVIOUS_CONSOLE_URL` 设为构建容器可达的控制台地址，可保留上一版静态资源供已打开的标签页加载。`promote-candidate.sh` 先记录只读 S3 清单，只停后端容器、保留网关 PID，再用新镜像启动同一数据挂载；健康、HTTPS 与清单校验失败时自动启动旧容器。旧镜像和停机容器保留，测试实例绝不能与生产共享数据。原 `console/deploy.mjs` 面向旧的主机 systemd 部署，不应用于当前容器生产服务。

容量口径测试见 `web-app/src/custom/overview.test.ts`，音频读取限制见 `web-app/src/screens/Console/Buckets/ListBuckets/Objects/Preview/audioAnalysis.test.ts`。
