# MinaIO 的 Mina UI 迁移与可回收组件

控制台直接引用 `@eacsu/mina-ui@0.5.0-alpha.0` 的组件、主题和样式。业务组合位于 `console/web-app/src/custom`，直接随 Console 源码维护。

[第一批共享组件](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=456-438)与[本批补充组件](https://www.figma.com/design/GM2b1hNNlKvKUxanutF1kw/MinIO?node-id=476-450)使用原文件中的白垣、苍渊主题。后者收录 14 个组件或尺寸示例。它们包含应用内组合和已有组件的业务状态，回收建议见下表。

## 建议回收到 Mina UI 的能力

| 建议顺序 | 能力 | 当前实现 | 提取边界与验收条件 |
| --- | --- | --- | --- |
| 1 | 多行输入和代码编辑框 | [Forms.tsx](web-app/src/custom/controls/Forms.tsx)、[values.ts](web-app/src/custom/controls/values.ts) | 复用 Field 的标签、错误和只读状态。长行横向滚动，行号与文本纵向同步。语法校验由使用方提供，策略权限留在应用。 |
| 1 | 本地日期和时间选择器 | [LocalDateTime](web-app/src/custom/controls/Forms.tsx) | 组合 Input、Popover、Select 和 IconButton。支持直接输入、闰年、跨月、时分秒与最大日期。由业务层执行 UTC 转换。 |
| 1 | 进度条 | [Progress.tsx](web-app/src/custom/controls/Progress.tsx) | 提供可访问名称、百分比和无明确进度的状态。重试、取消及队列管理留在 ObjectUpload。 |
| 2 | 响应式数据表 | [ManagementV2.tsx](web-app/src/custom/ManagementV2.tsx)、[objectWorkspace.css](web-app/src/custom/objectWorkspace.css)、[v2.css](web-app/src/custom/v2.css) | 桌面使用带列标题的紧凑表格，窄屏将主字段、摘要和操作排成列表行。保留排序、勾选、长文件名截断和键盘操作。允许业务指定哪些字段进入摘要。 |
| 2 | 响应式详情和表单弹层 | [ObjectDetailsPanel.tsx](web-app/src/custom/ObjectDetailsPanel.tsx)、[V2.tsx](web-app/src/custom/V2.tsx) | 组合 Dialog、Drawer 和桌面侧栏。在 700 px 及以下使用底部抽屉。关闭嵌套弹层恢复焦点，处理中允许应用显式保留取消操作。 |
| 2 | 快捷搜索 | [CommandBar.tsx](web-app/src/custom/CommandBar.tsx) | 组合 SearchInput、ListRow 和响应式弹层。支持输入法、方向键、回车和 Esc。数据来源、快捷键注册和权限过滤归应用管理。 |
| 3 | 可编辑面包屑与同级目录选择 | [ObjectBreadcrumbs.tsx](web-app/src/custom/ObjectBreadcrumbs.tsx)、[WorkspacePopover.tsx](web-app/src/custom/WorkspacePopover.tsx) | Breadcrumb 已复用，异步补全、同级菜单和键盘焦点由应用组合。对象前缀编码与目录请求留在 MinaIO。 |

## 已有组件的使用边界

- 对象、用户组和策略的可见动作使用 Button、IconButton、Tooltip、Dropdown 或 ContextMenu。单击文件名直接预览，详情操作独立，勾选用于批量处理。
- 登录、筛选、标签、时限和媒体设置使用 Mina UI 的输入、复选框、选择器与滑杆。音频预览使用 Mina Audio 的工作台与播放控件，系统概览使用 Mina Charts 的占比图与分组柱图。
- 通用确认使用 ConfirmDialog。需要展示影响范围、勾选全部版本或按项重试的操作使用业务表单。未保存内容在站内跳转和浏览器后退时显示确认弹层。
- 浏览器仍负责文件与目录的系统选择窗口，以及刷新、关闭页面时的离开提醒。文件输入保持隐藏。音频和视频元素只承担播放，音频播放条由 Mina Audio 提供。
- 原生语义表格、表单、链接、多行输入和折叠区域保留键盘与辅助技术支持。相关布局和状态样式位于 [controls.css](web-app/src/custom/controls/controls.css) 和各工作区样式文件中。

## 验收

按 [README 的隔离环境说明](README.md) 运行测试。测试写入临时桶和账户，请使用回环实例。

| 入口 | 覆盖范围 |
| --- | --- |
| [test-v2.mjs](test-v2.mjs) | 两套主题、紧凑表格、320 px 和 390 px 手机、上传失败恢复、日期与分享、焦点、策略草稿、真实 IAM 操作和权限 |
| [test-v2-media.mjs](test-v2-media.mjs) | 音频格式、播放和分析状态、窗口跳转、错误降级、视频和 PDF |
| [test-management.mjs](test-management.mjs) | 管理接口、低权限用户、版本控制与桶策略 |
| [values.test.ts](web-app/src/custom/controls/values.test.ts) | 本地时区、无效时间、月历和 JSON 错误位置 |
