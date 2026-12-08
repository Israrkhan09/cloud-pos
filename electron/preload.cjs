const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('__POS_DESKTOP__', {
    notifyReady: () => {
        try {
            ipcRenderer.send('pos:app-ready');
        } catch {}
    },
});
