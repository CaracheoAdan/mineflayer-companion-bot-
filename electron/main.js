const path = require('path')
const fs = require('fs')
const { app, BrowserWindow, shell, Tray, Menu, nativeImage, Notification, globalShortcut } = require('electron')
const { startLauncherServer, cleanupAll, PORT } = require('../launcher/server')

app.commandLine.appendSwitch('disable-gpu-shader-disk-cache')
app.commandLine.appendSwitch('disk-cache-size', '0')
app.commandLine.appendSwitch('disable-features', 'SkiaGraphite')

process.on('uncaughtException', (err) => {
  console.error('[Electron] Error no capturado (controlado):', err && err.stack ? err.stack : err)
})
process.on('unhandledRejection', (reason) => {
  console.error('[Electron] Promesa rechazada (controlada):', reason)
})

let mainWindow = null
let tray = null
let serverUrl = ''
let isQuitting = false
let notifiedTrayOnce = false

function getAppIconPath() {
  const ico = path.join(__dirname, '..', 'assets', 'icon.ico')
  const png = path.join(__dirname, '..', 'assets', 'icon.png')
  if (process.platform === 'win32' && fs.existsSync(ico)) return ico
  if (fs.existsSync(png)) return png
  return undefined
}

function setupSystemTray() {
  if (tray) return
  const iconPath = getAppIconPath()
  if (!iconPath) return
  try {
    const img = nativeImage.createFromPath(iconPath)
    tray = new Tray(img)
    tray.setToolTip('Minecraft Bot Companion')
    const menu = Menu.buildFromTemplate([
      {
        label: 'Abrir Minecraft Bot Companion',
        click: () => {
          if (mainWindow) {
            mainWindow.show()
            if (mainWindow.isMinimized()) mainWindow.restore()
            mainWindow.focus()
          }
        }
      },
      { type: 'separator' },
      {
        label: 'Salir y detener todo',
        click: () => {
          isQuitting = true
          cleanupAll()
          app.quit()
        }
      }
    ])
    tray.setContextMenu(menu)
    tray.on('double-click', () => {
      if (mainWindow) {
        mainWindow.show()
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.focus()
      }
    })
  } catch (err) {
    console.error('[Electron] No se pudo crear System Tray:', err.message)
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (!mainWindow.isVisible()) mainWindow.show()
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  async function createMainWindow() {
    if (!serverUrl) {
      const started = await startLauncherServer(PORT)
      serverUrl = started.url
    }

    const iconPath = getAppIconPath()

    mainWindow = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 960,
      minHeight: 620,
      title: 'Minecraft Bot Companion',
      icon: iconPath,
      backgroundColor: '#1e1e1e',
      autoHideMenuBar: true,
      titleBarStyle: process.platform === 'win32' ? 'hidden' : 'default',
      ...(process.platform === 'win32'
        ? { titleBarOverlay: { color: '#252526', symbolColor: '#cccccc', height: 34 } }
        : {}),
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
            icon: iconPath,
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

    mainWindow.on('close', (e) => {
      if (!isQuitting && tray) {
        e.preventDefault()
        mainWindow.hide()
        if (!notifiedTrayOnce && Notification.isSupported()) {
          notifiedTrayOnce = true
          try {
            new Notification({
              title: 'Minecraft Bot Companion',
              body: 'Minimizado a la bandeja del sistema. Tu mundo y bot siguen activos. Haz clic derecho en el ícono para salir.'
            }).show()
          } catch (_) {}
        }
      }
    })

    mainWindow.on('closed', () => {
      mainWindow = null
    })

    setupSystemTray()
    try {
      globalShortcut.register('CommandOrControl+Shift+V', () => {
        if (mainWindow && mainWindow.webContents) {
          mainWindow.webContents.executeJavaScript('if (typeof toggleVoiceOrder === "function") toggleVoiceOrder();').catch(() => {})
        }
      })
      globalShortcut.register('CommandOrControl+Shift+P', () => {
        if (mainWindow && mainWindow.webContents) {
          mainWindow.webContents.executeJavaScript('if (typeof sendBotCmd === "function") sendBotCmd("para");').catch(() => {})
        }
      })
    } catch (_) {}
    await mainWindow.loadURL(serverUrl)
  }

  app.whenReady().then(() => {
    createMainWindow().catch((err) => {
      console.error('[Electron] Error iniciando ventana principal:', err)
      app.quit()
    })
  })

  app.on('window-all-closed', () => {
    if (isQuitting) {
      cleanupAll()
      app.quit()
    }
  })

  app.on('will-quit', () => {
    try { globalShortcut.unregisterAll() } catch (_) {}
  })

  app.on('before-quit', () => {
    isQuitting = true
    cleanupAll()
  })
}
