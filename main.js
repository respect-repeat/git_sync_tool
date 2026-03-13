const { app, BrowserWindow, ipcMain, dialog, Menu, globalShortcut } = require("electron")
const path = require("path")

const { startServer } = require("./server")

let apiPort = 3210

// 选择仓库/目标目录的对话框
ipcMain.handle("select-repo", async (_event, defaultPath) => {
  return dialog.showOpenDialog({
    properties: ["openDirectory"],
    defaultPath: defaultPath || undefined
  })
})

ipcMain.handle("select-dest", async (_event, defaultPath) => {
  return dialog.showOpenDialog({
    properties: ["openDirectory", "createDirectory"],
    defaultPath: defaultPath || undefined
  })
})

// 向渲染进程暴露 API 基地址（动态端口）
ipcMain.handle("get-api-base", async () => {
  return `http://localhost:${apiPort}`
})

function createWindow() {

  Menu.setApplicationMenu(null)

  const win = new BrowserWindow({
    width: 900,
    height: 700,
    autoHideMenuBar: true,
    icon: path.join(__dirname, "renderer", "icon.ico"),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  })

  win.setMenuBarVisibility(false)
  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (devServerUrl) {
    // 开发环境：加载 Vite 开发服务器
    win.loadURL(devServerUrl)
    if (!app.isPackaged) {
      win.webContents.once("did-frame-finish-load", () => {
        win.webContents.openDevTools({ mode: "detach" })
      })
    }
  } else {
    // 生产环境：加载打包后的静态文件
    win.loadFile(path.join(__dirname, "renderer", "dist", "index.html"))
  }

}

app.whenReady().then(async () => {
  try {
    // 启动 API 服务；如果 3210 被占用则自动换端口
    const { port } = await startServer(3210)
    apiPort = port
  } catch (err) {
    console.error("Failed to start server:", err)
  }
  createWindow()
  // 允许手动切换 DevTools，打包后默认不自动打开
  const toggleDevTools = () => {
    const focused = BrowserWindow.getFocusedWindow()
    if (focused) focused.webContents.toggleDevTools()
  }
  globalShortcut.register("F12", toggleDevTools)
  globalShortcut.register("CommandOrControl+Shift+I", toggleDevTools)
})

app.on("will-quit", () => {
  globalShortcut.unregisterAll()
})
