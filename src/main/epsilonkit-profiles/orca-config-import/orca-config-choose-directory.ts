import { BrowserWindow, dialog, type OpenDialogOptions, type WebContents } from 'electron'
import { defaultOrcaDataDirectory } from './orca-config-source'

/** The main process owns this picker; the renderer can only ask for a source kind. */
export async function chooseOrcaDataDirectory(webContents?: WebContents): Promise<string | null> {
  const ownerWindow = webContents ? BrowserWindow.fromWebContents(webContents) : null
  const options: OpenDialogOptions = {
    title: 'Choose an Orca data folder to import from',
    defaultPath: defaultOrcaDataDirectory(),
    properties: ['openDirectory', 'showHiddenFiles']
  }
  const result = ownerWindow
    ? await dialog.showOpenDialog(ownerWindow, options)
    : await dialog.showOpenDialog(options)
  return result.canceled ? null : (result.filePaths[0] ?? null)
}
