const { app, BrowserWindow, dialog, ipcMain, webContents } = require('electron');
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

let mainWindow;
let webviewWc = null;     // webview 的 webContents
let interceptorSet = false;
const foundFiles = new Map();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      webviewTag: true,              // 启用 webview
      nodeIntegration: true,
      contextIsolation: false,
    }
  });

  mainWindow.loadFile('index.html');

  // IPC: webview 加载完成后，拿到其 webContents 并注册拦截器
  ipcMain.on('webview-ready', (event, id) => {
    try {
      webviewWc = webContents.fromId(id);
      if (!webviewWc || webviewWc.isDestroyed()) return;
      setupInterceptor();
    } catch (e) {
      console.error('webview-ready 处理失败:', e);
    }
  });

  // IPC: 下载文件
  ipcMain.on('download-file', (event, fileName) => {
    const url = foundFiles.get(fileName);
    if (!url) return;

    const downloadsPath = app.getPath('downloads');
    const defaultPath = path.join(downloadsPath, fileName);

    const isPdf = fileName.toLowerCase().includes('.pdf');
    const filters = isPdf
      ? [{ name: 'PDF 文件', extensions: ['pdf'] }]
      : [{ name: 'PowerPoint 文件', extensions: ['pptx', 'ppt'] }];

    dialog.showSaveDialog(mainWindow, {
      title: '保存文件',
      defaultPath: defaultPath,
      filters: filters
    }).then(result => {
      if (!result.canceled && result.filePath) {
        downloadFile(url, result.filePath, fileName);
      }
    }).catch(err => {
      console.error('对话框错误:', err);
    });
  });
}

function setupInterceptor() {
  if (!webviewWc || interceptorSet) return;
  interceptorSet = true;

  const ses = webviewWc.session;
  ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    const url = details.url;
    if (url.includes('.pdf') || url.includes('.ppt')) {
      console.log('[拦截到文件]', url);
      handleFoundFile(url);
    }
    callback({ cancel: false });
  });
}

function handleFoundFile(url) {
  let fileName = '';
  try {
    const urlObj = new URL(url);
    const nameParam = urlObj.searchParams.get('name');
    if (nameParam) {
      fileName = decodeURIComponent(nameParam);
    } else {
      fileName = path.basename(url).split('?')[0];
    }
  } catch {
    fileName = path.basename(url).split('?')[0];
  }

  fileName = fileName.replace(/[\\/:*?"<>|]/g, '_');

  if (!path.extname(fileName)) {
    if (url.includes('.pdf')) fileName += '.pdf';
    else if (url.includes('.pptx')) fileName += '.pptx';
    else if (url.includes('.ppt')) fileName += '.ppt';
  }

  if (!foundFiles.has(fileName)) {
    foundFiles.set(fileName, url);
    console.log('[添加到文件列表]', fileName);
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('file-found', { fileName, url });
    }
  }
}

function downloadFile(url, savePath, fileName) {
  const protocol = url.startsWith('https') ? https : http;
  const req = protocol.get(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Referer': 'https://courses.cuc.edu.cn/',
    }
  }, (res) => {
    if (res.statusCode === 200) {
      const writeStream = fs.createWriteStream(savePath);
      res.pipe(writeStream);
      res.on('end', () => {
        writeStream.end();
        dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: '下载完成',
          message: `文件已保存到：${savePath}`
        });
      });
    } else if (res.statusCode === 302 || res.statusCode === 301) {
      downloadFile(res.headers.location, savePath, fileName);
    } else {
      dialog.showErrorBox('下载失败', `服务器返回状态码：${res.statusCode}`);
    }
  });

  req.on('error', (err) => {
    dialog.showErrorBox('请求错误', err.message);
  });

  req.end();
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});