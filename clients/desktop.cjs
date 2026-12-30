const { app, BrowserWindow, session, Menu } = require("electron");
const path = require("node:path");

let mainWindow;
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler(
      (_contents, _permission, callback) => callback(false),
    );
    mainWindow = new BrowserWindow({
      title: "VeltrixHire Offline",
      width: 1280,
      height: 840,
      minWidth: 380,
      minHeight: 550,
      backgroundColor: "#090f19",
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        devTools: false,
      },
    });
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    mainWindow.webContents.on("will-navigate", (event) =>
      event.preventDefault(),
    );
    mainWindow.loadFile(path.join(__dirname, "dist", "index.html"));
  });
  app.on("window-all-closed", () => app.quit());
}
