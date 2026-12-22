# wb-freeframe · WorkBuddy 自由框选插件

给 **WorkBuddy** 的产物预览加一个统一的「自由框选模式」：

- 在预览画面上拖一个框 → 写修改意见（可以一条意见里写多点需求）→ 点「添加到对话框」或回车
- 系统把**这一块画面的截图**和**带编号的修改意见**成对放进 WorkBuddy 的输入框草稿
- **不会自动发送**：你检查一遍，自己点 WorkBuddy 的发送按钮（或原生回车），消息才会发出去
- 连续框选多次就是多条，编号递增，截图与意见按编号一一对应

WorkBuddy 目前只有 PPT 预览自带「自由框选模式」；本工具补上**文档（PDF / Word）、网页、视频**等其他预览类型。PPT 继续用 WorkBuddy 原生那个即可（本工具不会给 PPT 预览重复注入）。

![视频预览里的自由框选模式](docs/screenshot-video.png)

> 环境要求：Windows 10/11 或 macOS 11+、Node.js 22（需要全局 `WebSocket` 与 `fetch`）、WorkBuddy 桌面版（5.12.3 / 5.13.2 实测；**macOS 启动器已适配，并按官方 5.13.2 darwin 安装包静态核对，但尚未在 Mac 真机运行**，见下方「macOS 支持说明」）。
>
> 测试环境：Windows 11 + Node.js 22。WorkBuddy **5.12.3** 下四类预览全部链路实测通过；**5.13.2** 下已验证 Word/DOCX、HTML 网页、视频预览（真实“白色贵宾跳跃.mp4”任务）与主窗口注入通道（详见下方兼容性说明）。

---

## 怎么启动

在 `wb-freeframe` 目录下：

```bat
node launch.mjs --restart
```

或者直接双击 `start-freeframe.cmd`（Windows）/ `start-freeframe.command`（macOS，首次双击前如无执行权限，在终端运行一次 `chmod +x start-freeframe.command`）。

macOS 上如果自动找不到 WorkBuddy.app，手动指定可执行文件再启动：

```bash
export WORKBUDDY_EXE="/Applications/WorkBuddy.app/Contents/MacOS/Electron"
node launch.mjs --restart
```

- `--restart` 会先关闭正在运行的 WorkBuddy，再用 `--remote-debugging-port=9444` 重新启动它，然后在本窗口前台运行框选 host；**不要关掉这个黑窗口**（Ctrl+C 结束 host，WorkBuddy 会保持运行）。
- WorkBuddy 已经在带调试端口运行时，直接 `node launch.mjs` 即可（只启动 host，不会重启 WorkBuddy）。
- 其它命令：

```bat
node launch.mjs --restart     重启 WorkBuddy 并启动框选
node launch.mjs               复用已开启调试端口的 WorkBuddy，只启动框选 host
node launch.mjs --host-only   只跑 host（要求 WorkBuddy 已带端口运行）
node launch.mjs status        查看 WorkBuddy 进程 / CDP 端口 / 端口里的页面
node launch.mjs --debug       启动时设置 WBFF_DEBUG=1，把最后一次框选截图存到 logs\last-capture.png
```

首次用调试端口启动 WorkBuddy 时 Windows 可能弹出「Windows 安全中心警报」（WorkBuddy 防火墙）——点 **取消** 即可，不需要放开公用网络（调试端口只监听本机 127.0.0.1）。

---

## 怎么用

1. 按上面方式启动后，在 WorkBuddy 里打开一个对话，点开右侧任意产物预览：
   - **PDF** 预览（内置 PDF 阅读器）
   - **Word / DOCX** 预览（内置文档阅读器）
   - **网页 / HTML** 预览（右侧网页 iframe，或 miora-viewer 图片浏览页等独立查看页）
   - **视频** 预览（右侧 miora-viewer 查看页 iframe 里的 `<video>` 播放器；若遇到直接嵌在主窗口 DOM 里的 `<video>`，由 `main-ui.js` 兜底）
   - **图片** 查看页（miora-viewer 查看页等独立页）
2. 预览区域右上角会出现「**自由框选模式**」开关（PPT 预览没有这个开关，因为 PPT 自己右上角已有 WorkBuddy 原生的「自由框选模式」）。
3. 打开开关 → 在预览内容上按住鼠标拖出一个蓝框 → 在浮出的输入框里写意见（可写多点需求，可回车换行）。
4. 按 `Enter`（或 `Ctrl+Enter`、或点「添加到对话框」）→ 右下角提示「已添加到对话框（第 N 条），请确认后发送」。
5. WorkBuddy 输入框里会出现：
   - 一张截图附件（命名 `freeframe-opinion-N-<时间戳>.png`）
   - 一段文字：`【框选修改意见 N｜对应图片 N】` + 你的意见
   - 多次框选会按顺序排列：第 1 张图、意见 1、第 2 张图、意见 2……
6. 确认无误后，**点 WorkBuddy 自己的发送按钮**（或输入框原生回车）把草稿发出去。不发就一直留在输入框里。

取消与修正：输入框浮层里可点「取消」或按 `Esc`；写空意见时不会添加，会提示「请先填写修改意见」；拖框后如果滚动了画面或预览区域发生变化，选区自动取消，需要重新框选。

如果输入框里原本已有文字或图片，新意见会接在后面，编号自动接着当前草稿里已有的截图数往后排（例如草稿里已有 1 张图，新意见就是「对应图片 2」）。

---

## 支持范围与已验证情况

| 预览类型 | 处理方式 | 验证情况 |
| --- | --- | --- |
| PDF | 预览子页面 `…/static/pdf/pc.html` 注入 `page-ui.js` | 5.12.3 已实测：28 页 PDF，滚轮滚动（0→300→600）、滚动后框选、截图（280×65）与编号意见进草稿；5.13.2 上注入正常，但该版本自带的 PDF 预览本身打开超时（见下方说明） |
| Word / DOCX | 预览子页面 `…/static/doc/pc.html` 注入 `page-ui.js` | 5.12.3 已实测：SOP 文档，滚轮滚动、框选、截图（300×75）与编号意见进草稿；5.13.2 已复测通过（滚动 0→300→0、选区截图、编号意见进草稿） |
| 网页 / HTML | 主窗口内 OOPIF iframe（`about:srcdoc`）注入 `page-ui.js`；截图由主页面同一区域裁切 | 5.12.3 已实测：网页预览连续框选两条，截图与编号意见成对进草稿；5.13.2 已复测通过 |
| 图片查看页（miora-viewer 等） | 作为 `iframe` target 注入 `page-ui.js`（host 已匹配 `/static-html/` 与 `miora-viewer.html`） | 与视频同一个 miora-viewer 查看页；选区截图/编号意见流程一致，图片本身未单独实测 |
| 视频 | miora-viewer 查看页 iframe（`/static-html/<hash>/miora-viewer.html?...`，内嵌 `<video>`）注入 `page-ui.js`；截图优先在页面内直接对 `<video>` 取帧，选区不在视频画面内时回退为主窗口 CDP 截图；主窗口 DOM 内嵌 `<video>` 时由 `main-ui.js` 兜底 | **5.13.2 真实任务“生成白色贵宾犬跳跃视频”实测**：点开“白色贵宾跳跃.mp4”后右上角出现开关；拖选 290×140 → 填意见“测试视频框选2：把画面里的狗狗放大一点” → 0.6 秒内提示「已添加到对话框（第 1 条），请确认后发送」，截图（496×239，视频画面帧）与编号意见成对进草稿；无需等待主窗口截图（窗口最小化/被遮挡时主窗口 CDP 截图曾卡住 50 秒以上并触发超时，已用页面内视频取帧规避）。5.12.3 下曾用主窗口合成视频验证过 `main-ui.js` 路径（370×190 视频画面截图进草稿） |
| PPT | **不注入**，使用 WorkBuddy 原生「自由框选模式」 | WorkBuddy 原生能力 |

> 说明：测试时用「拖选 → 添加 → 检查 WorkBuddy 输入框草稿和裁剪截图 → 清理草稿」完成验证，未真的点击发送；发送动作使用 WorkBuddy 原生输入框（文字与附件都在草稿里，发送时一并发出）。

### WorkBuddy 5.13.2 兼容性说明（2026-12-21 实测）

- WorkBuddy 在重启时可能自动装上已下载的新版本（本次从 5.12.3 自动升到了 5.13.2）。
- 5.13.2 下已复测通过：主窗口注入（`main-ui.js`）、Word/DOCX 预览框选（滚动、拖选、截图、编号意见进草稿）、HTML 网页预览框选（iframe 注入、截图 420×45、编号意见进草稿）、视频预览框选（2026-12-22 补测：真实“白色贵宾跳跃.mp4”任务，miora-viewer iframe 注入 + 页面内视频取帧，0.6 秒完成添加）。主窗口输入框、任务列表、预览 iframe 的选择器在 5.13.2 中没有变化。
- 5.13.2 的 **PDF 预览**：预览页 target（`/static/pdf/pc.html`）能打开、本工具开关也能注入，但新版内置 PDF 编辑器在本次环境中页面空白，WorkBuddy 主日志报 `[ArtifactOpen] open failed … "suffix":"pdf" … "reason_code":"timeout"`（其 DOM 也换成了新的 `#workbench-root` / `#grid-root` 编辑器，不再是 `#viewerContainer`）。这是 WorkBuddy 5.13.2 自身打开 PDF 超时，不是框选脚本报错。
- 如果 PDF 对你重要，可临时固定到已验证的 5.12.3 版本启动：

  ```powershell
  $env:WORKBUDDY_EXE='<WorkBuddy 安装目录>\versions\5.12.3\WorkBuddy-app.exe'; node launch.mjs --restart
  ```

  或等 WorkBuddy 后续版本修复 PDF 预览后直接使用新版本。
- 如果 `launch.mjs --restart` 之后 WorkBuddy 自己又重启了一遍（丢失调试端口），重新运行一次即可。

### macOS 支持说明（启动器已适配，官方 5.13.2 安装包已静态核对；未在 Mac 真机运行）

- 官方 macOS 版确实存在：官网下载与更新接口（`https://www.workbuddy.cn/v2/update?platform=workbuddy-darwin-arm64`）给出 darwin-arm64 / darwin-x64 安装包（5.13.2）。
- 对官方 `WorkBuddy-darwin-arm64-5.13.2.46730741` 安装包做了静态核对（用 HTTP Range 读取 zip 目录、Info.plist 和 app.asar，没有在 Mac 上运行）：
  - `Info.plist`：`CFBundleName=WorkBuddy`、`CFBundleIdentifier=com.tencent.workbuddy.mac`、`CFBundleExecutable=Electron`、最低系统 macOS 11.0；`Contents/MacOS/` 下主程序就是 `Electron`（arm64 Mach-O）。
  - `app.asar` 的 `package.json` 与 Windows 5.13.2 一致（`@genie/workbuddy-desktop` 5.13.2，`main = main/index.js`），Renderer 资源数量一致（各 4168 个，仅构建 hash 不同）。
  - 本插件依赖的页面钩子（`conversation-input__box`、`data-slate-editor`、`data-content-block-type`、`cr-clickable-path`、`mediaPreviewContent`、`artifact-slot-panel__card`、`ai-page-html-editor__frame`、`miora-viewer`、`/static/pdf/`、`/static/doc/`、`/static/slide/` 等）在 macOS 包里的出现次数与 Windows 版完全相同 —— 两边是同一套前端代码，注入选择器一致。
  - WorkBuddy 主进程自带 `WORKBUDDY_REMOTE_DEBUGGING_PORT` 环境变量开关（会执行 `app.commandLine.appendSwitch('remote-debugging-port', …)` 并放行 `127.0.0.1` / `localhost` 的调试来源），macOS 与 Windows 的主进程代码同源。`launch.mjs` 启动时会同时传入该环境变量与 `--remote-debugging-port=9444`。
- 框选浮层（`page-ui.js` / `main-ui.js`）、CDP host（`host.mjs`）、截图与导入草稿的脚本都是跨平台的 Node / 浏览器脚本，不依赖 Windows API。
- 平台差异集中在 `launch.mjs`：macOS 下从 `/Applications/WorkBuddy.app` 或 `~/Applications/WorkBuddy.app` 的 `Contents/MacOS/` 找非 Helper 的主程序（实际文件名 `Electron`），用 `ps` 找 WorkBuddy 进程，`SIGTERM`（必要时 `SIGKILL`）结束后重新启动 WorkBuddy。
- 如果 WorkBuddy 不在上述目录，设置 `export WORKBUDDY_EXE="/Applications/WorkBuddy.app/Contents/MacOS/Electron"`（以你机器上的实际路径为准）；可运行 `node launch.mjs status` 查看识别的程序、进程、CDP 端口与页面 target。
- **仍需在 Mac 真机上确认的部分**：系统首次启动授权 / 登录态等环境差异；如果注入后预览右上角没有出现开关，或草稿没有进入输入框，请把 `node launch.mjs status` 的输出和预览页的 target 列表发到 issue，就能按需补充适配。
- 如果 macOS 提示没有权限或「无法打开」脚本：在终端执行 `chmod +x start-freeframe.command`；Node 用 Homebrew 安装时脚本已把 `/opt/homebrew/bin`、`/usr/local/bin` 加进 PATH。

---

## 原理

WorkBuddy 的官方插件体系（技能 / 连接器）没有 UI 注入入口，而且 app.asar 启用了完整性校验，直接改安装包很麻烦。本工具走的是**外部启动器 + Node CDP host**：

1. `launch.mjs` 用 `--remote-debugging-port=9444` 启动 WorkBuddy（或复用已带端口的实例），并启动 `host.mjs`。
2. `host.mjs` 通过 Chrome DevTools Protocol 连接 `127.0.0.1:9444`：
   - 轮询 `/json/list`：PDF / Word / HTML 等预览会把各自的页面出现在 target 列表里（`type: page/iframe`，URL 含 `/static/…` 或 `/miora-viewer.html`），host 连接到这些 target 并注入 `page-ui.js`；
   - 同时连到真正的 WorkBuddy **主窗口**（含 `.conversation-input__box` / `.conversation-list-content` 的那个 `renderer/index.html`），注入 `main-ui.js`。主窗口里若有活动预览区内的 `<video>`，右上角会出现开关并自动贴靠；截图用主窗口同一坐标区域。
   - WorkBuddy 可能打开额外的 `renderer/index.html` 小窗口（如 HTML 预览独立窗），host 只认带聊天列表/输入框的主窗口。
3. 你在浮层里点「添加到对话框」时，浮层把自己的视口坐标（iframe 里换算到主页面坐标；主窗口 `main-ui.js` 直接用主页面坐标）发给 host：
   - **视频预览里的选区**：`page-ui.js` 先在页面内判断选区是否完全落在某个可见 `<video>` 的渲染内容框里（按 `object-fit` 的 contain/cover/fill/none 计算），是则用 canvas `drawImage(video, …)` 直接裁出该视频帧的 PNG（base64 随 submit payload 的 `image` 字段发送，不依赖窗口可见性，毫秒级）；host 收到 `image` 后直接使用；否则回退下一步的 CDP 截图；
   - host 用 `Page.captureScreenshot { clip }` 截出选区（此时浮层自己隐藏，不会出现在截图里；主窗口最小化/被遮挡时该调用可能很慢，浮层等待上限已调到 30 秒）；
   - 然后在主窗口的 WorkBuddy 输入框里执行：先把选区的 PNG 以合成 `paste` 事件粘成输入框内联图片块，再用 CDP `Input.insertText` 写入 `【框选修改意见 N｜对应图片 N】\n你的意见`；
   - 校验草稿里确实有这张图和这段文字后，回传成功给浮层显示 toast。全程不发消息。

---

## 文件说明

| 文件 | 作用 |
| --- | --- |
| `launch.mjs` | 启动器（Windows 已实测 / macOS 已适配未实测）：检测/重启 WorkBuddy 并开启 CDP 端口，然后前台运行 host |
| `start-freeframe.cmd` | Windows 双击入口，等价于 `node launch.mjs --restart` |
| `start-freeframe.command` | macOS 双击入口，等价于 `node launch.mjs --restart` |
| `host.mjs` | Node host：连接 CDP、注入浮层、处理选区截图与 WorkBuddy 草稿编排 |
| `page-ui.js` | 注入到预览页面（PDF / DOCX / HTML iframe / miora-viewer 视频与图片查看页）的浮层脚本（Shadow DOM、开关、拖选、意见输入框、滚轮/按键/滚动取消等；视频选区可在页面内直接取帧） |
| `main-ui.js` | 注入到 WorkBuddy 主窗口的浮层脚本（主窗口 DOM 内嵌 `<video>` 的兜底路径，浮层贴靠到活动预览区，不遮挡聊天输入框） |
| `cdp-eval.mjs` | host 使用的 CDP 小连接库（也被 `shot.mjs`/调试脚本复用） |
| `shot.mjs` | 开发调试：用 CDP 给某个 target 截图，`node shot.mjs main out.png` |
| `logs/` | 运行日志：`host.log`、`launcher.log`；`--debug` 时最后一次截图 `last-capture.png` |

---

## 已知限制与注意

- **需要带调试端口启动 WorkBuddy**：会重启 WorkBuddy 一次（`launch.mjs --restart`），请先保存好正在编辑的内容；重启后未发送的输入框草稿会丢。
- **WorkBuddy 自己更新后会丢掉调试端口**：重新运行 `node launch.mjs --restart`。WorkBuddy 内部页面结构（输入框类名、预览 target 路径等）升级后也可能变化；本工具在 Windows 版 5.12.3 上四类预览全部测试通过，Windows 版 5.13.2 上 Word/HTML/视频测试通过（该版本 PDF 预览受 WorkBuddy 自身打开超时影响）；**macOS 版仅完成启动器适配和官方安装包静态核对，尚未真机验证**。
- **调试端口只在本次运行开启**：CDP 9444 只监听本机回环地址；能访问本机 9444 端口的本地程序都能控制 WorkBuddy 页面，这是调试端口本身的性质。不用时 Ctrl+C 结束 host，正常退出 WorkBuddy 再正常打开即可关闭端口。
- 截图通过 CDP 以设备像素比（1~2 倍）截取；超大画面也能截，但超大选区文件会更大。
- 主窗口有多个预览/多个 WorkBuddy 窗口时：host 只认带聊天输入框的主窗口；其它独立预览小窗不在注入范围。
- 在「自由框选模式」开启时，滚轮仍可正常滚动 PDF / DOCX / 网页（`page-ui.js` 会把滚轮转发给对应的滚动容器，并把 PageUp/PageDown/方向键等转发给滚动容器）。视频预览的浮层不拦截滚轮按键。
- 视频预览（miora-viewer 查看页）已用真实任务端到端验证：只有选区完全落在 `<video>` 的画面内时才会走页面内取帧（毫秒级、不产生播放按钮/工具栏等浮层叠加）；若选区包含播放器控件、周边空白或视频被拖动/缩放后画面不完整，会回退到 CDP 截图，此时主窗口最小化/被遮挡可能较慢（30 秒超时后不会写草稿，可重新框选）。主窗口 DOM 内嵌 `<video>` 的 `main-ui.js` 路径用真实 mp4 播放器 + 模拟预览区节点验证过；若 WorkBuddy 的视频预览 DOM 结构有差异（不是 `.mediaPreviewContent` 内的 `<video>`），可在 `main-ui.js` 的 `findTarget()` 里调整容器选择器。
- 这不是 WorkBuddy 官方插件市场的插件，不需要也不修改 `app.asar`；所有逻辑都在本目录的 JS 文件里，WorkBuddy 保持原样（只多带一个启动参数）。
- 所有截图和意见只进入 WorkBuddy 当前对话的输入框草稿，不会写入本目录（除非 `WBFF_DEBUG=1` 时保存 `logs/last-capture.png`）。

---

## License

MIT © 2026 zhusheng0312-cpu。详见 [LICENSE](LICENSE)。
