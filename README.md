# Web Game Demo

这是为黑客松互动空间准备的网页游戏 Demo 文件夹。

## 文件结构

- `index.html`：网页入口
- `opening.html`：横版开场动画，作为游戏入口的开场层
- `src/main.js`：Canvas 渲染、贪婪关玩法、输入与音频
- `src/opening-bridge.js`：开场动画结束后的淡出与游戏接管逻辑
- `src/styles.css`：横版全屏样式
- `assets/`：当前保持为空；本阶段不直接使用参考图片素材
- `docs/production-notes.md`：制作限制和交付备忘
- `docs/acceptance-checklist.md`：跑完后的检查清单
- `scripts/after-run-check.sh`：后续网页完成后的自检脚本
- `scripts/after-run-check.ps1`：Windows 环境下的等价自检脚本

## 跑完后检查

Unix/Git Bash 环境运行 `scripts/after-run-check.sh`，Windows PowerShell 环境运行
`scripts/after-run-check.ps1`，会做基础检查并打开本地预览。之后按
`docs/acceptance-checklist.md` 和最新计划书做视觉与玩法复查；不达标就继续改。

当前版本是《影》贪婪关 v2 双动作战斗切片：入口先播放横版开场动画，动画结束后淡出接入同一横屏比例的贪婪关。拖动或方向键移动，短滑/Shift 触发 Dash，点按/空格触发光击。光击可斩断预警触须并累积踉跄，踉跄满会主动逼出吐气破绽；破绽期夺光会显著降低“贪婪 · 胀”。胀清零露核后继续光击或 Dash 会重新鼓胀，贴近保持平静会拥抱收回并让玩家偏金一档。

调试预览时可在 URL 后加 `?opening=0` 或 `?skipOpening` 直接进入游戏。
