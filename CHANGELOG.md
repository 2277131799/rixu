# 日序版本记录

发行版本提供 Windows x64 ZIP 和 SHA-256 校验值。从 1.2.0 起也提供 Android APK。前三个版本的源码归档来自各发行包随附的应用文件，通过独立的 `codex/version-archive` 分支保存。最新版标签对应 `main` 的发布提交。

| 版本 | 变化 | 发行包 |
| --- | --- | --- |
| [1.3.0](https://github.com/2277131799/rixu/releases/tag/v1.3.0) | 修复 Serena 音频兼容，增加 Windows 云模型、事项完成反馈、安卓五栏导航、目标、好友和朋友圈。 | `推广版本.zip`（Web、Windows、Android） |
| [1.2.0](https://github.com/2277131799/rixu/releases/tag/v1.2.0) | 双端秘书语音识别，安卓原生 Serena 播报和沙漏图标。两端支持 30 天自动登录。 | `Rixu-Windows-x64-1.2.0.zip`、`Rixu-Android-1.2.0.apk` |
| [2026.12.20 Supabase](https://github.com/2277131799/rixu/releases/tag/v2026.12.20-supabase) | 邮箱登录与跨端同步。秘书只保留离线 Serena，登录后预载首条提醒，打开面板播放。 | `Rixu-Windows-x64-Supabase.zip` |
| [2026.12.20 Serena](https://github.com/2277131799/rixu/releases/tag/v2026.12.20-serena) | 默认音色改为 Qwen3-TTS Serena。Windows 包内置离线模型，另提供百炼云端音色选项。 | `Rixu-Windows-x64-Serena.zip` |
| [2026.12.19 桌面版](https://github.com/2277131799/rixu/releases/tag/v2026.12.19-desktop) | Electron 桌面应用，提供静态桌面秘书、四边收起与 Windows 女声。 | `Rixu-Windows-x64.zip` |
| [2026.12.13 便携版](https://github.com/2277131799/rixu/releases/tag/v2026.12.13-portable) | 随包提供 Windows Node.js 运行时，通过启动脚本打开独立浏览器窗口，支持 LM Studio 本地模型切换。 | `Rixu-Portable-Windows-x64.zip` |

仓库的早期源码与原作者的中英文使用说明可在 [2026-12-15 的 Git 版本](https://github.com/2277131799/rixu/tree/248f9f3) 查看。

## SHA-256

```text
632d75dac5b846533fa6767b492f5da2b94bbd08dedcd0adafac0980bd32ed46  Rixu-Windows-x64-Supabase.zip
8d0a769b2e239ee16b79da3ee433e0a0e611bc2aef6f407526dcc3634254aebc  Rixu-Windows-x64-Serena.zip
65d06f067967d0af370853adb23f7b785c296aae94c562f86220b297827249fd  Rixu-Windows-x64.zip
b3aa5645d35fe6c17760bf9b6591e508eae828f234329412de90fc79a864635c  Rixu-Portable-Windows-x64.zip
```
