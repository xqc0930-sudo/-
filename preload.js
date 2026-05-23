// preload.js - 此项目使用 nodeIntegration: true，
// 不需要通过 contextBridge 暴露 API
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('electronAPI', {});