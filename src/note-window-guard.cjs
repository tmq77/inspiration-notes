// The editor window never doubles as a browser. Local note links are dispatched
// by the editor, and explicit web links go through validated shell IPC instead.
function installNoteWindowGuard(contents) {
  const cancel = event => event.preventDefault()
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  for (const name of ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']) {
    contents.on(name, cancel)
  }
}

module.exports = { installNoteWindowGuard }
