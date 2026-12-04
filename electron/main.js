const { app, BrowserWindow, shell } = require('electron')
const { startLauncherServer, cleanupAll, PORT } = require('../launcher/server')

process.on('uncaughtException', (err) => {
  console.error('[Electron] Error no capturado (controlado):', err && err.stack ? err.stack : err)
})
process.on('unhandledRejection', (reason) => {
  console.error('[Electron] Promesa rechazada (controlada):', reason)
})

let mainWindow = null
let serverUrl = ''

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  async function createMainWindow() {
    if (!serverUrl) {
      const started = await startLauncherServer(PORT)
      serverUrl = started.url
    }

    mainWindow = new BrowserWindow({
      width: 1280,
      height: 840,
      minWidth: 920,
      minHeight: 640,
      title: 'Minecraft Bot Companion',
      backgroundColor: '#090c10',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    })

    mainWindow.once('ready-to-show', () => {
      if (mainWindow) mainWindow.show()
    })

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 1200,
            height: 800,
            backgroundColor: '#090c10',
            autoHideMenuBar: true
          }
        }
      }
      if (url && /^https?:\/\//i.test(url)) {
        shell.openExternal(url).catch(() => {})
      }
      return { action: 'deny' }
    })

    mainWindow.on('closed', () => {
      mainWindow = null
    })

    await mainWindow.loadURL(serverUrl)
  }

  app.whenReady().then(() => {
    createMainWindow().catch((err) => {
      console.error('[Electron] Error iniciando ventana principal:', err)
      app.quit()
    })
  })

  app.on('window-all-closed', () => {
    cleanupAll()
    app.quit()
  })

  app.on('before-quit', () => {
    cleanupAll()
  })
}
