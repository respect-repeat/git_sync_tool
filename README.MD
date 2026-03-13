# Git Sync Tool

一个用于**在网络隔离环境中同步 Git 变更**的桌面工具。

读取仓库提交差异，将变更文件复制到目标目录并保持目录结构，同时记录同步历史。

---

## 功能

- 选择仓库与目标目录
- 读取当前分支与全部提交记录（可搜索）
- 预览差异与提交记录（弹窗显示）
- 同步变更文件到目标目录
- 冲突检测与确认覆盖
- 同步历史记录
- 错误日志记录

---

## 使用说明

1. 选择仓库
2. 选择目标目录
3. 选择基准提交（支持搜索）
4. 预览差异
5. 同步

> 注意：同步只复制新增/修改文件，不会复制删除文件。

---

## 数据与日志位置

### 开发环境

- 历史记录：`./history.json`
- 同步基准：`./.sync-bases/`
- 错误日志：`./logs/error.log`

### 打包后（安装目录）

- 历史记录：`<安装目录>\history.json`
- 同步基准：`<安装目录>\.sync-bases\`
- 错误日志：`<安装目录>\logs\error.log`

> 如果安装在 `Program Files` 可能需要管理员权限写入。

---

## 开发

```bash
npm install
npm run dev
```

- 前端：Vite + React + TypeScript + Tailwind CSS
- 后端：Node.js + Express
- 桌面：Electron

---

## 打包（带安装向导）

```bash
npm run dist
```

输出目录：`release/`

---

## 项目结构

```
C:\Users\12626\Desktop\git_sync_tool
├─ main.js            # Electron 主进程
├─ server.js          # Git diff / 同步逻辑
├─ package.json
├─ history.json       # 同步历史（运行时生成）
├─ .sync-bases\       # 上次同步基准（运行时生成）
├─ logs\              # 错误日志（运行时生成）
├─ renderer\
│  ├─ index.html
│  ├─ public\
│  │  └─ icon.png
│  ├─ src\
│  │  ├─ App.tsx
│  │  ├─ main.tsx
│  │  └─ styles.css
│  └─ icon.ico
└─ release\           # 打包输出
```

---

## 备注

- 同步不会自动压缩（已移除压缩功能）。
- 选择仓库后可点击“刷新”重新读取分支与提交记录（适用于切换分支后更新）。

License: MIT
