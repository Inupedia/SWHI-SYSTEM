# SWHI System 设计体系规范

## 1. 视觉语言与材质分层（L0 – L3）

- **L0 桌面与透明菜单栏**：顶部菜单栏默认完全透明悬浮于壁纸之上，依据壁纸顶缘亮度自动切换明暗文字墨色（`data-menubar-tone="dark" | "light"`），在 `frosted` 下转为轻磨砂，在 `solid` / `high-contrast` / `reduce-transparency` 下退回不透明实色。程序坞胶囊轻薄通透，背景、边框与阴影全部读取 `--swhi-shell-dock-*`，应用图标采用统一柔和顶光与底影，不渲染厚重立体按钮感。
- **L1 导航与浮层玻璃（Regular vs Clear vs Frosted）**：仅用于窗口标题栏（`.swhi-titlebar-glass`）、侧栏（`.macos-sidebar-glass`）、浮动应用工具栏（`.macos-header-glass`，带滚动触发的 Scroll Edge Effect）、控制中心/通知中心（Regular Glass `.swhi-glass-regular`）、Spotlight/应用切换器（Clear Glass `.swhi-glass-clear`）、启动台（居中自适应网格，最大宽 `960px`）与桌面小组件（读取 `--swhi-shell-widget-*`）。
- **L2/L3 高对比实色正文**：应用窗口内容主体（`.swhi-window-body`）、主舞台画布（`.macos-stage-surface`）、文件列表、数据表格、复杂表单、GIS 信息面板与业务 iframe 内容区恒为实色背景（`--swhi-window-surface` / `--background` / `--card`），严禁全窗毛玻璃与多层无意义嵌套卡片。状态与领域语义色不随强调色改变。
- **排印**：只使用 `text-display`、`text-page-title`、`text-detail-title`、`text-section-title`、`text-body`、`text-control`、`text-supporting`、`text-caption`、`text-metric`。密度由系统 `fontScale` 控制。详见根目录 `DESIGN.md`。
- **字体栈**：完全自托管系统字体栈（`-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif`），零外部 Google Fonts CDN 请求。数字使用 `.tabular`。

## 2. OverlayManager Z-Index 层级契约

| 层级 | Token | 值 | 说明 |
|---|---|---|---|
| 壁纸层 | `--z-wallpaper` | `0` | 原创 SVG/渐变山峦壁纸 |
| 桌面小组件 | `--z-widgets` | `10` | `WidgetBoard` 网格 |
| 应用窗口 | `--z-windows-base` | `20+` | Core 顺序不变；画面层叠压缩到不超过 `480`，留在菜单栏之下 |
| 顶部菜单栏 | `--z-menubar` | `500` | 固定 `28px`，全局状态与入口 |
| 窄屏提示 | `--z-notice` | `540` | 视口过窄时的提示 |
| 系统设置窗口 | `--z-settings` | `560` | `system-surface`，非业务 App |
| 启动台 | `--z-launchpad` | `600` | 全屏模糊网格，Escape 关闭 |
| 程序坞呼出条 | `--z-dock-reveal` | `610` | 自动隐藏时的边缘热区 |
| 程序坞 | `--z-dock` | `620` | 位于启动台之上，支持下/左/右位置 |
| Spotlight | `--z-spotlight` | `650` | `Ctrl/Meta+K`，关闭恢复原焦点 |
| 小组件库 | `--z-widget-gallery` | `660` | 桌面小组件目录 |
| 控制中心/通知/AI | `--z-panel` | `680` | 顶栏右侧下拉浮层 |
| 系统横幅 | `--z-banner` | `690` | 桌面警告条 |
| 模态对话框 | `--z-dialog` | `860` | Dialog、Alert、Sheet、Drawer |
| 菜单与弹出层 | `--z-popover` | `880` | Popover、下拉、右键和选择；可从对话框内打开 |
| 提示 | `--z-tooltip` | `890` | 不透明弹出表面，仍低于锁屏 |
| 隐私锁屏 | `--z-lock` | `900` | 服务端锁屏全屏遮罩 |

## 3. 业务页面组件

- 页面骨架使用 `PageLayout`、`PageHeader`、`WorkspaceToolbar`。筛选内容放在 `FilterPanel`，数据表使用 `DataTable`（与 `RecordTable` 同一实现）。
- 领域语义使用 `ProjectStatus`、`ProjectPhase`、`TaskProgress`、`ApprovalTimeline`、`EngineeringAlert`、`GisLegend`、`ObjectStatus`。险情、预警、关注读取 `--swhi-color-domain-*`，不使用强调色。属性见 `docs/design/component-api.md`。
- 文件应用把常驻动作、浏览工具和选中项操作分成三层。选中项操作只在有选择时出现。

## 4. 无障碍与降级策略

- **主题**：支持 `light`、`dark`、`system` 三态持久化与即时同步至已连接 SDK 应用。
- **减弱动态效果**：响应操作系统 `prefers-reduced-motion: reduce` 及用户偏好开关 `.swhi-reduce-motion`。
- **降低透明度**：用户可开启 `.swhi-reduce-transparency`，立即关闭 `backdrop-filter` 改为高对比实色表面。
- **键盘与触控可达性**：所有菜单、Dock 图标、窗口交通灯、Spotlight、Launchpad 与设置分类均提供按钮与键盘方向键/快捷键操作，不依赖双击或右键作为唯一入口；紧凑控制项通过 `touch-target` 在粗指针触控屏上提供至少 `44×44px` 不可见点击区而不破坏桌面端视觉尺寸。聚焦窗口支持 Ctrl/⌘W 关闭、Ctrl/⌘M 最小化、Ctrl/⌘⌥F 缩放、Ctrl/⌘` 切换。有未保存内容时关闭会先确认。
- **质量门禁**：`pnpm check:design` 校验领域色不跟随强调色、外壳点击区分立、文件三层工具栏、领域组件导出，以及第一方应用纯文本渲染。端到端测试在隔离数据库中截取登录、桌面、程序坞、启动台、Spotlight 与窗口的明暗基线。

## 5. 即时通讯交互原型

[交互原型](../../examples/message-prototype/index.html) · [22 秒操作演示](../../examples/message-prototype/demo.mp4) · [现有实现与验收要点](#现有实现与验收要点)

拉取仓库后，用浏览器打开 `examples/message-prototype/index.html`。请保留整个目录，无需安装依赖或启动服务。原型展示拟议的交互，线上消息应用仍使用现有实现。

**设计目标**　群里说「这张图可以出了」时，读者能顺手核对说的是哪张图、哪一版、谁确认了、接下来由谁做。打开相关资料后，聊天内容和正在写的回复都还在。

![项目群里的图纸核对、人物提及和任务引用](../../examples/message-prototype/views/desktop.png)

### 先试这一段对话

1. 在「青溪水库设计群」点消息里的蓝色 `@林知夏`，看她的专业和部门。点「在此提及」，姓名进入草稿。光标放在标记后，第一次按退格选中整个标记，再按一次删除。也可以点标记，在菜单中移除。
2. 点图纸，放大看消力池上方的 **28.00** 标注。按 `Esc` 回到聊天。回复里的数字和图纸一致，讨论对象为固定的 V3。
3. 在正文里输入 `@林` 或用拼音首字母 `@lzx` 找人，回车确认。通过工具栏的加号引用任务。点紫色任务标记，再点「查看详情」查看负责人。
4. 用回形针选最近文件或项目文件。移除附件后，只保留自己写的内容。右上角「…」可开启「模拟下次发送失败」，发送时继续输入下一条，点击失败消息旁的「重试」。
5. 按 `⌘ K` 或 `Ctrl K` 搜人或找会话。点左下角月亮切换深色模式。

以上均为单机演示，人物、图纸、消息及任务为示例。不会发给同事，不访问文件服务，不上传文件。刷新页面即还原。

### 聊天里哪些内容需要成为一个整体

| 对象 | 怎么认 | 怎么操作 |
| --- | --- | --- |
| 普通文字 | 跟随正文，不额外装饰 | 自由编辑。邮件地址、粘贴的姓名保留纯文本 |
| 会话成员 | 小头像和蓝色 `@姓名` 同行，浅蓝背景。本人发出的浅蓝气泡里改用白底 | 候选来自会话成员，按方向键选择。整段插入或移除。收到后点开名片，可私聊或提及 |
| 提到我 | 浅琥珀底，保留头像和 `@`。会话摘要另有「有人@我」 | 在「@我」筛选中找回相关会话。正式接入按用户 ID 判断，避免同名误认 |
| 任务 | 紫色行内标记，状态图标和标题一体 | 查看详情、负责人和完成状态。由消息创建的任务保留回到原消息的入口 |
| 项目 | 文件夹图标与项目名称 | 查看所属项目和项目群，按需进入项目群 |
| 图纸与文件 | 独立文件卡，图纸直接露出缩略图。文件名在上，大小和版本在下 | 快速预览、放大、还原、关闭。无权限的示例禁选。真实接入时需要按接收人权限决定能显示的元数据 |
| 引用回复 | 气泡内一条短引文，左侧细线，正文另起一行 | 点击定位到原消息，短暂强调后消退 |

**输入和阅读使用同一套对象。** 用户选中的姓名与成员 ID 一起移动和删除。每次选取只在光标处插入一个标记，不再重复显示为独立标签。普通文字既不自动获得链接，也不会触发通知。附件独立保存，移除一张文件卡就移除这次选取。

[成员候选](../../examples/message-prototype/views/mention.png)　[名片](../../examples/message-prototype/views/contact.png)　[任务详情](../../examples/message-prototype/views/task.png)　[选附件](../../examples/message-prototype/views/chooser.png)　[快速预览](../../examples/message-prototype/views/preview.png)

### 页面节奏与状态

| 区域 | 设计决定 | 处理的情况 |
| --- | --- | --- |
| 左侧会话 | 浅灰侧栏，人物用圆形肖像，项目用圆角水景图标。每行两层信息，标题、未读数优先，摘要超长截断 | 同事、项目和部门混排时可以快速扫读。切走后有未发内容的会话显示草稿 |
| 顶栏 | 展示会话名、人数与类型。常用的搜索、文件、成员直接可达，其他操作收进「…」 | 点头像组打开成员面板。私聊以对方的部门和专业替代群信息 |
| 消息区 | 纯白或深灰实色底，收到的消息靠左，自己发出的靠右。用 15 px 正文、13 px 姓名、约 12 px 时间区分阅读层次 | 回复、点赞和更多操作悬停或键盘聚焦后出现，触屏保留可点的「…」。不为每条消息常驻一列按钮 |
| 输入区 | 保持底部稳定。内容在上，表情、提及、附件、引用在下，发送按钮靠右。输入框高亮边缘标明焦点 | 回车优先选人，候选收起后才发送。Shift + Enter 换行。附件面板优先在草稿上方展开 |
| 侧边详情 | 宽窗并列，空间不足时覆盖。会话列表在 1024 px 以下收进左侧，右侧详情在 1280 px 以下覆盖显示 | 群成员、历史记录、任务详情共用同一区域，避免挤出第三个窄栏 |
| 发送反馈 | 已提交内容变为原会话中的一条气泡，新草稿立即可写。失败提示紧贴该条消息 | 可原地重试，切换会话后继续编辑。正式接入需要保留同一次发送的幂等标识 |

[常用窗口](../../examples/message-prototype/views/default.png)　[群成员](../../examples/message-prototype/views/members.png)　[深色模式](../../examples/message-prototype/views/night.png)　[小窗口](../../examples/message-prototype/views/small-window.png)　[窄屏](../../examples/message-prototype/views/compact.png)　[失败重试](../../examples/message-prototype/views/retry.png)

#### 动效的用途

- 选中成员时，标记在光标处轻微放大再回到原尺寸，约 230 ms。正文不做整行重播。选中待删时改成实色，明确删除范围。
- 候选与操作菜单以 190 ms 淡入和小幅上移出现，125 ms 收起。切换过滤结果时只更新列表，键盘焦点留在输入区。[展开逐帧图](../../examples/message-prototype/views/open.png) · [收起逐帧图](../../examples/message-prototype/views/close.png)
- 侧面板从右侧进入，约 220 ms。预览关闭后回到触发位置。系统启用减少动态效果时，去掉缩放和平移，保留短淡入淡出。

### 正式接入时的约束

1. **编辑器与消息契约。** 使用现有 `MessageSegment` 存放有顺序的文字与资源，摘要和关联列表从同一份分段生成。旧消息按原字段兼容展示。跨段选择、撤销重做、输入法组词、粘贴纯文本和同名成员需要专门验证。
2. **桌面与文件服务。** 将轻量选择器、快速预览作为宿主可提供的两种交互，保留权限、版本和跨源隔离。项目管理或目录操作才需要显式「在文件中打开」。固定版本失效要说明原因，不能换成最新版本。本机上传、授权共享均未在原型中实现。
3. **实时消息。** 需要后端确认发送、重试去重与成员身份，其他成员离开时只刷新名单。阅读历史时保留锚点，新消息到达显示提示，按实际可见范围更新已读。原型不连接 SSE，也不会发送真实的提及通知。
4. **群管理。** 原型支持浏览和检索成员、发起私聊。移除成员、转让群主和退出前应说明影响，取消时不发送请求。
5. **视觉落地。** 原型独立运行。实际产品应通过 `@swhi/system-ui` 使用主题、语义字号、图标、焦点管理和动效，按宿主字体缩放及高对比模式复测。原型中的尺寸以默认字号为准。

### 现有实现与验收要点

优先核对发送对象、附件版本和草稿。下表列出正式应用的接入位置，原型里用本地数据演示的部分仍需在真实会话中验证。

| 操作 | 现有实现与风险 | 验收要点 | 代码位置 |
| --- | --- | --- | --- |
| 移除附件 | 选取一次同时写入附件和正文引用，移除附件后仍可能发出文件 | 按文件和版本去重。清空最后一个附件且无其他内容时禁发。保留用户另行插入的引用 | [选取与发送](../../apps/message/src/useMessageWorkspace.ts#L351) · [移除](../../apps/message/src/App.tsx#L139) · [转任务](../../services/message-api/src/routes/collaboration-bff.ts#L141) |
| 其他成员离群 | 离群事件可能移除本地会话，导致草稿丢失 | 他人离开只更新成员。本人离开才清理会话 | [服务端广播](../../services/message-api/src/routes/stream.ts#L59) · [事件处理](../../apps/message/src/useMessageStream.ts#L93) · [草稿清理](../../apps/message/src/useMessageWorkspace.ts#L278) |
| 发送后继续输入 | 回执前的旧内容可能与下一条混在一起，其他会话也可能被禁发 | 按会话和消息 ID 隔离待发内容。延迟、失败和重试均不覆盖新草稿 | [发送状态](../../apps/message/src/useMessageWorkspace.ts#L368) · [输入与回车](../../apps/message/src/MessageComposer.tsx#L80) |
| 管理群聊 | 移除、转让、退出会立即生效，群主退出可能触发自动接任 | 操作前明确群名、相关人员和接任规则，允许取消 | [群操作](../../apps/message/src/GroupMembersDrawer.tsx#L107) · [接任逻辑](../../services/message-api/src/routes/members.ts#L215) |
| 在句中提及 | 按全文末尾的 `@` 打开通用资源弹窗，容易干扰邮箱输入，也会漏掉句中输入 | 在光标处匹配当前会话成员。输入法组词时不抢回车，Esc 收起候选并保留输入。删除标记同步删除关联 | [触发条件](../../apps/message/src/MessageComposer.tsx#L82) · [资源弹窗](../../packages/system-ui/src/patterns/resource-picker.tsx#L175) · [成员接口](../../apps/message/src/api.ts#L166) · [消息分段](../../packages/system-contracts/src/message.ts#L31) · [消息显示](../../apps/message/src/MessageTimeline.tsx#L163) |
| 选取和预览文件 | 宿主将两种请求都路由至文件应用，预览错误可能被忽略 | 在聊天内选取和预览，关闭后还原焦点。区分无权、版本失效和加载失败。只有明确选择「在文件中打开」才切窗 | [选取](../../apps/system/src/application-host/files-intent-router.ts#L301) · [预览](../../apps/system/src/application-host/files-intent-router.ts#L429) · [启动窗口](../../apps/system/src/services/workspace-controller.ts#L127) · [版本选择](../../apps/files/src/features/intents/useFilesPicker.ts#L191) · [预览异常](../../apps/message/src/useMessageWorkspace.ts#L450) |
| 翻阅历史 | 活跃窗口收到新消息会滚动并标读 | 仅接近底部或本人主动发送时跟随。其他时候保留位置，提示新消息数量，进入可见范围再标读 | [滚动](../../apps/message/src/MessageTimeline.tsx#L49) · [已读](../../apps/message/src/useMessageStream.ts#L65) |

- [发起私聊](../../apps/message/src/MessageDialogs.tsx#L100)时，点已选人员旁的移除按钮应清空选择。[会话搜索](../../apps/message/src/ConversationSidebar.tsx#L90)的提示词应与可搜索字段一致。
- [创建部门群](../../apps/message/src/MessageDialogs.tsx#L117)时，若只复制名称，应明确写「使用部门名称」。若支持绑定，应保存部门标识。创建失败时保留已填信息。
- [消息转任务](../../apps/message/src/MessageTimeline.tsx#L219)放在消息菜单中，转为任务后为有权限的用户提供「查看任务」。[窄窗口](../../apps/message/app.manifest.json#L19)优先保留正文可读宽度，详情面板覆盖显示。
