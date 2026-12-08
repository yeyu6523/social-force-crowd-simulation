'use strict';

const path = require('node:path');
const { app, BrowserWindow, shell } = require('electron');

function openSimulation() {
  const window = new BrowserWindow({
    width: 1440,
    height: 980,
    minWidth: 400,
    minHeight: 500,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0a1423',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'https://doi.org/10.1038/35035023') {
      void shell.openExternal(url).catch(console.error);
    }
    return { action: 'deny' };
  });
  window.once('ready-to-show', () => window.show());
  void window.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(openSimulation);
app.on('window-all-closed', () => app.quit());
