import { contextBridge, ipcRenderer } from 'electron'
contextBridge.exposeInMainWorld('prayer', {
  data: () => ipcRenderer.invoke('prayer-data'),
  dismiss: () => ipcRenderer.send('prayer-dismiss')
})
