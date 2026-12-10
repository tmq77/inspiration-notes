const { EventEmitter } = require('node:events')
const test = require('node:test')
const assert = require('node:assert/strict')
const { installNoteWindowGuard } = require('../src/note-window-guard.cjs')

test('note window rejects renderer-driven page, frame, and redirect navigation', () => {
  const web = new EventEmitter()
  web.setWindowOpenHandler = handler => { web.open = handler }
  installNoteWindowGuard(web)
  for (const type of ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']) {
    let calls = 0
    web.emit(type, { preventDefault() { calls++ } }, 'https://example.test/')
    assert.equal(calls, 1, type)
  }
  assert.deepEqual(web.open({ url: 'https://example.test/' }), { action: 'deny' })
  // Same-document note links are handled by the app, not by a webContents navigation hook.
  assert.equal(web.listenerCount('did-navigate-in-page'), 0)
})
