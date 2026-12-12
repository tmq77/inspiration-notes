// Run after building the app. Linux CI uses headless Electron; no OS browser is opened.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const appDir = process.env.NOTE_ELECTRON_APP_DIR || path.join(__dirname, '..')

if (!process.versions.electron) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'inspiration-link-native-'))
  try {
    assert.ok(fs.existsSync(path.join(appDir, 'dist', 'index.html')), 'build the app before running the Electron link smoke')
    const args = [__filename]
    if (process.platform === 'linux') args.unshift('--no-sandbox', '--ozone-platform=headless', '--disable-gpu')
    const cache = path.join(temp, 'cache')
    fs.mkdirSync(cache)
    const result = spawnSync(require('electron'), args, {
      env: { ...process.env, HOME: temp, XDG_CACHE_HOME: cache, TEST_NOTE_LINK_DIR: temp },
      encoding: 'utf8', timeout: 45000,
    })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error((result.stdout || '') + '\n' + (result.stderr || ''))
    console.log(result.stdout.trim())
  } finally {
    fs.rmSync(temp, { recursive:true, force:true })
  }
} else {
  const { app, shell, BrowserWindow } = require('electron')
  const temp = process.env.TEST_NOTE_LINK_DIR
  assert.ok(temp)
  const data = path.join(temp, 'profile'), project = path.join(temp, 'Notes')
  fs.mkdirSync(data); fs.mkdirSync(project)
  const webURL = 'https://example.test/notes'
  const source = '# 链接验证\n\n[网页](' + webURL + ')\n\n[本章](#本地标题)\n\n[另一篇](other.md)\n\n## 本地标题\n\n保留未保存的改动。\n'
  fs.writeFileSync(path.join(project, 'test.md'), source)
  fs.writeFileSync(path.join(project, 'other.md'), '# 相邻笔记\n\n只在灵感内打开。\n')
  fs.writeFileSync(path.join(data, 'projects.json'), JSON.stringify([{ id:'fixture', root:project }]))
  app.setPath('userData', data); app.setPath('sessionData', data)
  // Each smoke process has an isolated profile. The production singleton is unrelated
  // to link handling and requires a Unix socket prohibited in headless CI.
  app.requestSingleInstanceLock = () => true
  const external = []
  shell.openExternal = async url => { external.push(url) }
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
  async function until(get, label) {
    for (let n = 0; n < 160; n++) {
      const value = await get()
      if (value) return value
      await pause(35)
    }
    throw Error('Waited for ' + label)
  }
  app.once('browser-window-created', (_event, win) => {
    const errors=[]
    win.webContents.on('console-message',details=>{if(details?.level==='error'&&errors.length<12)errors.push(String(details.message).slice(0,500))})
    win.webContents.on('preload-error',(_event,file,error)=>errors.push(file+': '+error.message))
    win.webContents.once('did-finish-load', () => validate(win).then(() => {
      console.log('PASS: real Electron visual/split/reader links; editor URL, window and dirty draft preserved.')
      app.exit(0)
    }).catch(err => { console.error(err,...errors); app.exit(1) }))
  })
  async function validate(win) {
    const contents = win.webContents, entry = contents.getURL()
    assert.equal(entry, 'inspiration://notes/index.html')
    const run = (fn, ...args) => contents.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')', true)
    const find = (selector, label) => run((s,v) => [...document.querySelectorAll(s)].some(x => x.textContent.trim() === v && x.getClientRects().length), selector, label)
    async function click(selector, label, ctrlKey=false) {
      await until(() => find(selector,label), label)
      assert.equal(await run((s,v,ctrlKey) => {
        const el = [...document.querySelectorAll(s)].find(x => x.textContent.trim() === v && x.getClientRects().length)
        el.dispatchEvent(new MouseEvent('click', { bubbles:true, cancelable:true, ctrlKey }))
        return true
      }, selector, label, ctrlKey), true)
    }
    async function clickID(id) {
      await until(() => run(id => {
        const button = document.getElementById(id)
        if (!button?.getClientRects().length || button.disabled) return false
        button.click(); return true
      }, id), id)
    }
    const assertIntact = () => {
      assert.equal(contents.getURL(), entry)
      assert.equal(BrowserWindow.getAllWindows().length, 1)
    }
    await click('#tree-files button .tree-label', 'test.md')
    const vis = '.ProseMirror'
    await until(() => find(vis+' h1','链接验证'), 'visual editor ready')
    await run(sel => {
      const editor = document.querySelector(sel), paragraph = editor.lastElementChild
      editor.focus()
      document.getSelection().collapse(paragraph, paragraph.childNodes.length)
      return document.execCommand('insertText', false, ' 草稿验证')
    }, vis)
    await until(() => run(s => document.querySelector(s).textContent.includes('草稿验证'),vis), 'unsaved visual marker')
    await click(vis+' a', '网页')
    assert.deepEqual(external, [])
    await click(vis+' a', '网页', true)
    await until(() => external.length===1, 'visual external dispatch')
    await click(vis+' a', '本章', true)
    assertIntact()
    await clickID('split')
    await click('#preview a', '网页')
    await until(() => external.length===2, 'preview external dispatch')
    await click('#preview a', '另一篇')
    await until(() => run(() => document.querySelector('#doc-name')?.textContent==='other.md'), 'local app navigation')
    assertIntact()
    await until(() => find('#link-return span','test.md'), 'visible back link to original note')
    await clickID('link-return')
    await until(() => find('#preview h1','链接验证'), 'return to split editor')
    assert.equal(await run(() => document.querySelector('#link-return').hidden),true)
    await clickID('more-note-tools')
    await clickID('read-note')
    await click('.nr-paper a', '网页')
    await until(() => external.length===3, 'reader external dispatch')
    assert.deepEqual(external,[webURL,webURL,webURL])
    assertIntact()
    await run(() => document.querySelector('dialog.note-reader [aria-label="关闭阅读"]').click())
    assertIntact()
    assert.equal(await run(() => document.querySelector('#preview')?.textContent.includes('草稿验证')),true)
    assert.equal(fs.readFileSync(path.join(project,'test.md'),'utf8'),source)
  }
  require(path.join(appDir,'src','main.cjs'))
}
