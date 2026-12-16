# 庇护所秘录 · Horadric Archive

《QQ魔法卡片 Classic》收集炼卡玩法 × 《暗黑破坏神2：重制版（含 Reign of the Warlock）》34 套绿色套装、33 种符文与 98 种符文之语。

## Railway 一键部署指南

1. 在 Railway 中点击 **New Project → Deploy from GitHub Repo**，选择本仓库 `LIJUNYU-94/magicdiablo`。
2. Railway 会自动识别根目录下的 `Dockerfile` 与 `railway.json`，自动构建前端并启动 Node.js 一体化服务。
3. **持久化存档（强烈建议）**：
   - 在该 Service 的 **Volumes** 中添加一个 Volume，挂载路径填写：`/data`
   - 在 **Variables** 中添加两个环境变量：
     - `DATA_DIR=/data`
     - `JWT_SECRET=随便填一段你自己的长随机字符串`
4. 在 **Settings → Networking** 中点击 **Generate Domain**，即可在电脑和手机浏览器直接打开游玩！

## 本地开发

```bash
npm install
# 终端 1：启动后端 API（端口 3001）
npm run server:dev
# 终端 2：启动前端 Vite（端口 5173，自动代理 /api）
npm run dev
```

## Dev Mode

- 按 `Ctrl + Shift + D`（Mac：`Cmd + Shift + D`）输入密码解锁「立即完成 / 立即刷新」时间跳过工具。
