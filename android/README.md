# 日序 Android 构建

APK 支持 Android 8.0 及以上的 arm64-v8a 和 x86_64 设备。WebView 复用日序界面，内部 Node.js 运行时复用现有业务路由和 Supabase 同步。竖屏菜单提供所有业务入口。模型 API 密钥由 Android Keystore 保护并保存在当前设备。

秘书面板可在允许使用麦克风后识别普通话。连接百炼语音后，日序把本次录音发送给百炼识别。识别结果先显示在指令框，用户确认发送后才执行。开启「秘书语音常开（Serena）」后，应用会用百炼生成和问候文本一致的语音，再由 Android 系统播放器播报。使用 DeepSeek 或 OpenAI 时可在「秘书设置 → 百炼语音」单独连接中国内地百炼密钥。

## Windows 构建

1. 安装 JDK 17 或以上，以及 Android SDK Platform 35、Build Tools 35.0.0、NDK r28c。
2. 将工具按构建脚本的路径放入 `dist/.android-toolchain`。解压 [Node.js Mobile 24.22.1-0 Android Lite](https://github.com/fogtape/nodejs-mobile/releases/tag/v24.22.1-0) 到其中的 `mobile` 目录并核对发布页的 SHA-256。`-Jdk` 和 `-NodeRuntime` 可指定其他位置。
3. 在仓库运行 `npm ci` 和 `pwsh -File android/build-apk.ps1`，得到 `dist/Rixu-Android-版本.apk`。包含非 ASCII 路径时，可在临时 ASCII 盘符或目录下构建，以兼容 Windows 版 Android 工具。

构建首次生成设备签名，保存在忽略的 `dist/.android-signing`。更新 APK 时使用相同签名，密钥库与密码应分别安全备份。程序通过 HTTPS 访问 Supabase 和用户选择的模型服务。外部模型会接收本次指令及相关上下文，账单外部分类须在导入时单独勾选。
