# 日序 · 个人生产力助手

日序是运行在 Windows 和 Android 上的个人工作台。可以离线使用，也可以连接 Supabase，用同一个账号在电脑和手机上同步记录。

[下载最新版](https://github.com/2277131799/rixu/releases/latest) · [历代版本](CHANGELOG.md) · [MIT 许可证](LICENSE)

本项目的原创源码采用 MIT 许可证。第三方依赖、运行库、模型和素材适用各自条款。

<details>
<summary>项目缘起（2026-12-15）</summary>

孩子的课程作业，本来目的是为了解决市面上日程管理软件收费、信息可能泄露风险的问题，就想着私人定制一个日程管理器。
主要的功能就是集成了日程管理、四象限任务安排、待办事项提醒、备忘录、番茄钟、健康管理和财务管理、生理期管理，可以说市面上已经有的功能都被我抄完了
但是考虑到手动一条一条输入太麻烦了，于是就想到能否借助AI助手帮自己代办，比如我只需要跟ai交代一下人物，AI代替我把事情办完了，我就可以省事。
进一步引出了我对AI秘书这个功能的想法，我能不能像老板一样，每天起床就听秘书来汇报，晚上睡前再接收秘书替我总结日程、帮我快速安排明天的行程。
目前具体实现还在构思中，欢迎各位大佬来体验，也希望各位能针对实际体验提供一些宝贵的建议，我将十分感谢！！！

</details>

## 运行

1. 在 Windows x64 上完整解压日序发行包，再双击文件夹中的 **Rixu.exe**。运行组件随包提供。
2. 关闭主窗口后，桌面秘书继续留在桌面。点击秘书可重新打开面板。右击秘书可退出日序。
3. 源码运行需要 Node.js 22 或以上。在项目目录执行 `npm ci`，再执行 `npm run desktop` 启动桌面版，或执行 `npm start` 使用 [浏览器入口](http://127.0.0.1:43771)。运行 `npm run build:windows` 可重新生成 Windows x64 目录。

Windows 版首次运行后使用 `%APPDATA%\日序` 保存工作区。迁移以前的记录时，先关闭日序，备份原来的 `.data/workspace.json`，再复制到该目录。登录账号后可在「账号与同步」中将本机旧工作区合并进当前账号。

Android 8.0 及以上的 64 位设备可安装 `日序.apk`。应用以竖屏打开，左上角「菜单」进入业务模块。用与 Windows 相同的邮箱账号登录即可同步。进入「秘书设置 → 外部大模型」，选择百炼、DeepSeek 或 OpenAI，填写 API 密钥后点「连接」。构建说明见 [Android 打包](android/README.md)。

## 账号与同步

1. 日序随包使用 `supabase/project.json` 中的共享 Supabase 项目。启动时用邮箱注册或登录，也可选择「继续本地使用」。在两台设备登录同一个邮箱账号，即可同步该账号的记录。
2. 项目管理员将 `supabase/migrations` 中的工作区迁移部署到目标项目，并在 Supabase Auth 启用邮箱密码登录。启用邮箱确认时，注册用户需先打开验证邮件。 [Supabase 邮箱与密码认证](https://supabase.com/docs/guides/auth/passwords)
3. 如需切换到自己的项目，可在登录页展开「连接同步项目」，填写项目地址和 `sb_publishable_` 开头的可发布密钥。源码也支持通过 `.env.local` 中的 `SUPABASE_URL` 和 `SUPABASE_PUBLISHABLE_KEY` 配置。 [Supabase API 密钥说明](https://supabase.com/docs/guides/api/api-keys)
4. 修改记录后日序会自动同步，也可以点击「立即同步」。不同记录的变更可以合并。同一字段同时改出不同内容时，日序会保留本机内容并提示选择保留哪一版工作区。暂时断网时，已登录的工作区仍可编辑。

同步覆盖任务、日程、备忘录、财务、健康等业务记录及操作记录。登录状态以首次登录为起点保留 30 天，重开应用自动恢复。Windows 使用 DPAPI，Android 使用 Keystore 保护本机凭据。应用不保存邮箱密码。工作区行级权限限制到当前账号，模型配置随设备保存。 [Supabase 行级权限](https://supabase.com/docs/guides/database/postgres/row-level-security)

## 使用方式

- 清单可以在横向分栏的分类列表和四象限卡片之间切换。卡片内可用鼠标拖动、滚轮或触摸上下滚动。轻点事项可完成、延后或取消。四象限视图内长按待办约三分之一秒后，可把它拖入其他象限。事项按日期、开始时间排序。
- 日程卡片覆盖前后七天。可点侧边卡片、拖动日期条，或左右滑动日程卡片切换日期。日程卡片获得焦点后也支持左右方向键。
- 侧边栏「规划」与待办共用日程记录。日视图按开始时间分组，周视图按周一至周日分栏，月视图在整月日历格内展示事项，年视图显示 12 个月。点击日期可查看当天全部安排，新增时会预填所选日期。
- 开始专注后，小窗显示剩余时间。每轮到点后可以选择「休息」「继续」或「结束」。休息完成后会等待选择。休息设为 0 时可以直接继续。Windows 有独立的番茄钟置顶小窗，桌面小窗不可用时可在应用窗口操作。
- 晨间和晚间简报到点后可在秘书面板查看。节日、还款、周期和其他提醒可在业务页面或通过秘书查询。
- 桌面秘书使用静态形象。拖到屏幕任一边缘并松手，会沿该边缘收起，只露出局部。把露出的部分拖回屏幕中间可恢复完整形象，单击可打开秘书面板。秘书会结合本地时间和安排问候「老板」。问候文案可选专业、热情或务实风格。

### 秘书语音

- 在秘书输入框下方点击「语音识别」，说完后检查输入框里的识别文字，再点击「发送」。交办后生成的事项会随同一账号同步，录音不会写入工作区。Windows 可调起系统语音输入，Android 可使用手机的普通话识别服务。两端都可以在「秘书设置 → 百炼语音」连接百炼，将录音交给百炼识别。
- 「秘书设置 → 秘书语音常开（Serena）」控制问候播报。日序进入工作区后预先准备一条个性化提醒和对应语音，首次打开秘书面板时播放。Windows 发行版随附离线 Serena。Android 使用百炼生成 Serena，再通过系统播放器播放。如果外部大模型选择了 DeepSeek 或 OpenAI，请到「百炼语音」填写中国内地的百炼密钥。百炼密钥只保存在当前设备。
- 财务页可新增资产账户、记录收支与转账、自定义分类并设置每月总预算及分类预算。选择日、月、年查看统计。日模式的折线展示截至所选日期的七天，周、月、年按自然周期与上一期对比。转账只改变账户余额，信贷与借入账户显示欠款余额。
- 导入 Excel 接受 `.xlsx`，每次最多 4 MB、1000 条。表头至少有「日期」和「金额」，也支持「收支」「说明」「分类」等列。没有收支方向时，负数是支出，正数是收入。启用本地模型后可按说明补充分类，预览中可以修改分类和选择关联账户，确认才入账。同一份原始文件只能导入一次。
- 健康页按日期和餐次添加多条食物，支持克、毫升和升。「最近」按记录使用次数降序排列。饮食套餐可设置每份热量并快速记录。运动按分钟换算示例能耗。内置食物和运动热量是参考值，可添加自己的条目。体重、身高和指定部位围度分别保存历史。

## 接入本地推理模型

日程、清单、番茄钟和秘书的内置指令可以直接使用。使用本地 AI 推理时，在接收电脑上另行安装 LM Studio，并下载支持结构化 JSON 输出的聊天模型。

1. 在 LM Studio 的 **Developer** 页面加载模型并启动本地服务。
2. 在日序「秘书设置」选择「OpenAI 兼容（如 LM Studio）」，本机服务地址填 `http://127.0.0.1:1234`。如在 LM Studio 中修改过端口，填写实际地址。
3. 点「获取模型列表」，选中需要的模型，或直接填写服务公布的模型标识。点「测试连接」运行一次推理，通过后勾选「使用本地模型解析指令」并保存。切换模型时重复这一步。
4. 在浮动秘书中可用一句话交办多项操作。例如「记摄入苹果 50 千卡，明天中午 12 点有一场重要紧急会议，叫学术研讨会」。涉及已有记录时，请写出记录名称。

Ollama 用户可在同一界面选择 Ollama 协议，默认地址为 `http://127.0.0.1:11434`。

解析指令时，本地模型接收当前指令、日期和分类选项。生成问候时使用本机时间和近期安排。Excel 分类时只发送收支类型、说明和已有分类。模型建议由日序校验，导入仍需在预览中确认。

使用 LM Studio 时，可以在「秘书设置」勾选「按需启动 LM Studio 并加载模型」。日序启动、再次打开秘书面板或发送指令时，会检查服务和已加载的模型，并在需要时启动服务、加载已下载的模型。首次加载期间，面板会显示正在连接。若自动连接失败，可在 LM Studio 的 Developer 页面启动本地服务、加载配置中的模型，再回到秘书面板点击「重新连接」。

### 本机模型接口

浏览器启动入口的默认地址为 `127.0.0.1:43771`，Windows EXE 使用动态本机端口。以下端点接收 JSON 请求体。

| 请求 | 用途 | 请求体示例 |
| --- | --- | --- |
| `POST /api/secretary/model-list` | 从 LM Studio 获取可选模型标识 | `{"protocol":"compatible","address":"http://127.0.0.1:1234"}` |
| `POST /api/secretary/model-test` | 验证指定模型能否返回结构化指令 | `{"protocol":"compatible","address":"http://127.0.0.1:1234","name":"替换为模型列表中的标识","autoStart":false}` |
| `POST /api/secretary/config` | 保存秘书配置及其中的 `model` 对象 | 在设置页面保存，或先用 `GET /api/secretary` 读取现有配置，再更新 `model`。自定义文案启用时需在请求中同时提供 `custom`。 |

LM Studio 适配器使用模型列表接口发现模型，用 Chat Completions 接口执行带 JSON Schema 的推理。模型能否适配以「测试连接」结果为准。[LM Studio 模型列表](https://lmstudio.ai/docs/developer/openai-compat/models) · [LM Studio 结构化输出](https://lmstudio.ai/docs/developer/openai-compat/structured-output) · [Ollama 结构化输出](https://docs.ollama.com/capabilities/structured-outputs)

## 统计口径

- 专注按自然日、周、月或年统计。专注时段跨午夜时按日切分。当前日均用本周期已过日数（含今天），上一期日均用上一完整周期日数。睡眠按醒来日期记账；平均值按有记录的日期计算。
- 健康页使用成人静息代谢方程结合活动系数和体重目标估算摄入，日净摄入为摄入减运动消耗。 [Mifflin–St Jeor 原始研究](https://pubmed.ncbi.nlm.nih.gov/2305711/?dopt=Abstract)
- FIRE 从起薪年龄开始按年限累积。目标本金等于年开支除以提取率。月净收入等于月开支加平均月储蓄，按工作期和退休期月开支一致、零增长和零通胀测算。
- 经期预计日期由最近一次实际开始日和设定周期计算。还款日超出当月天数时取当月末日。

## 项目结构

- **lib/business.mjs** 负责业务查询与调度，调用模块校验并通过本地存储提交。业务操作同时写入事实事件记录。
- **lib/secretary.mjs** 负责定时领取、简报模板、状态和中文指令路由。业务变更通过业务接口完成。
- **public/** 包含桌面窗口界面。**start.mjs** 提供本机回环服务与桌面启动。
- **lib/local-model.mjs** 负责本地模型适配和结构化指令校验。**desktop/focus-window.ps1** 提供 Windows 番茄钟置顶小窗。
- 在源代码仓库运行 **node --test** 可验证简报去重、业务路由、番茄钟、睡眠和重点计算。



<details>
<summary>English guide for the December 15, 2026 version</summary>

A course project originally designed to address two pain points of commercial schedule management software: subscription fees and the risk of personal data leakage. The goal was to build a private, custom schedule manager.

It integrates core functions including schedule management, Eisenhower Matrix task prioritization, to‑do reminders, note‑taking, Pomodoro timer, health tracking, personal finance tracking and menstrual cycle logging. In effect, it consolidates common features found in mainstream productivity applications.

Manual entry for every item is tedious, so the idea emerged of an AI assistant that can handle tasks on the user’s behalf. Users simply describe their requirements in natural language, and the assistant executes the operations automatically.

This further evolved into the concept of an AI secretary: the user receives a morning briefing on first opening the application, and an evening summary before bedtime, with the secretary reviewing completed work and arranging the next day’s schedule.

Implementation details are still under development. Feedback and hands‑on suggestions from testers are highly welcome.

# Rixu · Personal Productivity Assistant
Rixu is a local workstation running on Windows PC. After startup, Edge or Chrome opens in a standalone application window. The interface, records and reminder scheduler all run locally on the host machine.

## Running the Application
1. On a Windows x64 computer, fully extract **Distribution Package.zip** into a folder with write permissions.
2. Open the extracted **Rixu** folder and double‑click **Start Assistant.cmd**. The distribution package includes a bundled Node.js runtime. When running the source code directly, use Node.js 22 or later installed on your system.
3. If the browser does not launch automatically, visit the [Local Workbench](http://127.0.0.1:43771). Keep the starter process running to maintain service availability. Stop the local service by closing the starter terminal or pressing Ctrl+C. Shut down any older running instance of Rixu before updating.

The distribution package starts with an empty workspace. **.data/workspace.json** is created upon the first save. All records, including health, finance, cycle data and embedded images, are stored in this file. Copy the file as a backup after stopping the program. **runtime/LICENSE** within the package contains the license terms for the bundled Node.js runtime.

## Usage
- Switch views between a horizontal categorized list and Eisenhower Matrix cards. Cards support mouse dragging, scroll wheel and touch scrolling. Tap an item to mark it complete, postpone it or cancel it. Within the matrix view, long‑press a to‑do item for roughly one‑third of a second, then drag it to another quadrant. Items are sorted by date and start time.
- Schedule cards span seven days in the past and future. Navigate between dates by clicking side cards, dragging the date bar, or swiping the schedule cards horizontally. Left and right arrow keys also work when the schedule card is focused.
- The sidebar “Planning” shares the same schedule dataset as the to‑do list. Day view groups entries by start time; week view arranges entries in Monday‑to‑Sunday columns; month view displays items inside calendar cells for the whole month; year view shows all twelve months. Click a date to view all events for that day; newly created entries prefill the selected date.
- A draggable, always‑on‑top Pomodoro floating window can launch alongside Windows startup. Once focus mode begins, the floating window displays remaining time across other applications and remains visible even when the main window is minimized. After each Pomodoro round ends, select “Rest”, “Continue” or “Finish”. The program waits for confirmation after rest periods as well. If rest duration is set to 0, the session resumes immediately. After the final configured round, you may choose to rest or finish. Closing the starter terminal terminates the floating window service. If the desktop floating window is unavailable when running directly from the browser, a fallback timer and selection popup appear inside the main application window.
- The morning briefing triggers on the first launch of the day. The evening briefing runs within your configured time window while the application stays open. If the scheduled evening window is missed, open the secretary panel to request a summary manually. Each briefing is automatically delivered only once per day. Reminders for holidays, bill due dates, cycle alerts and other events are accessible on dedicated business pages or via secretary queries.
- The floating secretary accepts natural‑language commands in Chinese. Examples: “today’s to‑dos”, “tomorrow’s schedule”, “this week’s Pomodoro statistics”, “this month’s sleep records”, “next payment due”, “add to‑do: weekly report tomorrow at 10:30”, “postpone weekly report to tomorrow”, “mark weekly report done”, “check in English vocabulary”, “log lunch intake: 350 kcal”, “start sleep logging”. Complex configuration options are available on dedicated setting pages. Speech output uses Chinese voice packs supported by your browser.

## Connecting Local Inference Models
Built‑in commands for schedules, task lists, Pomodoro and the secretary work without extra setup. To enable local AI inference, install LM Studio separately on the host computer and download a chat model that supports structured JSON output.
1. Load the target model on LM Studio’s **Developer** page and start the local service.
2. In Rixu’s “Secretary Settings”, select “OpenAI‑compatible (e.g. LM Studio)”. Enter the local service address as `http://127.0.0.1:1234`. Use the custom address if you modified the port in LM Studio.
3. Click “Fetch Model List”, select the target model, or enter the model identifier exposed by the service directly. Click “Test Connection” to run a validation inference. After the test passes, enable “Use local model to parse commands” and save settings. Repeat this workflow when switching models.
4. Submit multiple operations within one natural‑language prompt through the floating secretary. Example: “log an apple intake of 50 kcal; schedule an important urgent meeting named academic seminar for tomorrow at 12:00”. When referencing existing records, use the exact record name.

For Ollama users, select the Ollama protocol on the same settings page. The default address is `http://127.0.0.1:11434`.

The local model receives only the user’s current instruction, the current date and category constraints. The model returns an ordered list of business commands. The secretary invokes Rixu’s business tools sequentially and displays execution results in the chat panel. If one operation fails validation, the error reason is shown while all valid commands continue to run. When model mode is disabled, built‑in natural‑language commands still function.

For LM Studio, you may enable “Start LM Studio and load model on demand” in Secretary Settings. Rixu checks the service status and loaded model on startup, when reopening the secretary panel, or when submitting a command. It will launch the service and load your configured model if necessary. A connection status indicator appears during the initial model load. If automatic connection fails, manually start the service and load the configured model in LM Studio’s Developer page, then return to the secretary panel and click “Reconnect”.

### Local Model API
Rixu’s API listens on `127.0.0.1:43771`. The following endpoints accept JSON request bodies.

| Request | Purpose | Request Body Example |
| --- | --- | --- |
| `POST /api/secretary/model-list` | Retrieve available model identifiers from LM Studio | `{"protocol":"compatible","address":"http://127.0.0.1:1234"}` |
| `POST /api/secretary/model-test` | Verify whether a specified model can return structured commands | `{"protocol":"compatible","address":"http://127.0.0.1:1234","name":"replace-with-model-id","autoStart":false}` |
| `POST /api/secretary/config` | Save secretary configuration including the `model` object | Save via the settings page, or read the existing configuration with `GET /api/secretary` then update the `model` field. Include the `custom` field if custom prompts are enabled. |

The LM Studio adapter discovers models via the model list endpoint and performs inference through Chat Completions with JSON Schema enforcement. Model compatibility is determined by the “Test Connection” result. References: [https://lmstudio.ai/docs/developer/openai-compat/models](https://lmstudio.ai/docs/developer/openai-compat/models) · [https://lmstudio.ai/docs/developer/openai-compat/structured-outputs](https://lmstudio.ai/docs/developer/openai-compat/structured-outputs) · [Ollama Structured Outputs](https://docs.ollama.com/capabilities/structured-outputs)

## Statistical Definitions
- Focus sessions are aggregated by calendar day, week, month or year. Focus blocks crossing midnight are split by date boundary. The current‑period daily average uses elapsed days within the period (including today). The previous‑period daily average uses all days of the completed cycle. Sleep entries are logged under the wake‑up date; averages are calculated only over days with valid records.
- The health module estimates calorie targets using the adult Mifflin–St Jeor resting metabolic rate formula, combined with activity factors and body weight goals. Net daily intake equals calorie intake minus exercise expenditure. [Mifflin–St Jeor original study](https://pubmed.ncbi.nlm.nih.gov/2305711/?dopt=Abstract)
- FIRE calculations begin at the user’s starting working age. Target principal equals annual expenditure divided by the withdrawal rate. Monthly net income equals monthly expenditure plus average monthly savings. The model assumes constant monthly spending during both working and retirement phases, with zero growth and zero inflation.
- Predicted menstrual start dates are calculated from the most recent actual start date and the configured cycle length. If a payment due date exceeds the number of days in its target month, it falls on the last day of that month.

## Project Structure
- **lib/business.mjs**: Handles business queries and scheduling, invokes validation modules and commits changes to local storage. Business state changes also write immutable event records.
- **lib/secretary.mjs**: Manages scheduled briefing triggers, briefing templates, runtime state and natural‑language command routing. All business mutations go through business interfaces.
- **public/**: Contains desktop UI assets. **start.mjs**: Implements the local loopback service and desktop bootstrap logic.
- **lib/local-model.mjs**: Implements adapters for local models and structured output validation. **desktop/focus-window.ps1**: Implements the always‑on‑top Pomodoro floating window for Windows.
- Run **node --test** in the source repository to validate briefing deduplication, command routing, Pomodoro timers, sleep tracking and core calculation logic.

</details>

## 1.3.0 内测版

- 安卓底部导航包含「应用、事项、规划、总览、我的」。目标、好友查找和朋友圈放在应用页。
- 勾选完成事项后可填写备注。备注同步到同一账号的工作区。目标可按层级拆分，目标页以年度范围内的最终子目标统计完成率。
- Windows 的秘书设置支持通义千问、DeepSeek 及自动选择已配置的服务；云模型密钥只保存在本机。安卓「百炼语音」可点击连接或测试复验已有密钥。
- 好友界面可按完整邮箱发申请、同意或拒绝申请、查看好友空间和发送文本消息。个人空间的四项展示默认关闭，开启后只对已确认的好友可见。朋友圈支持图文、评论和点赞。
