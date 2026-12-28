import { contextBridge, ipcRenderer } from 'electron'
import {
  exposeElectronApi,
  exposeGlobal,
  exposeI18next,
  exposeRuntime,
  exposeSettings,
  exposeScreenRest,
  exposeUtils
} from './utils/context-bridge-exposers.js'

exposeElectronApi()
exposeGlobal()
exposeI18next()
exposeRuntime()
exposeSettings()
exposeScreenRest()
exposeUtils()

contextBridge.exposeInMainWorld('prayerCfg', {
  pickAudio: () => ipcRenderer.invoke('prayer-pick-audio'),
  preview: () => ipcRenderer.invoke('prayer-preview'),
  today: () => ipcRenderer.invoke('prayer-today'),
  ayat: () => ipcRenderer.invoke('prayer-ayat')
})
