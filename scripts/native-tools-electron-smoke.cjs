// Validate the real Electron main/preload/renderer path without faking a web header.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawnSync}=require('node:child_process')
const appDir=path.resolve(__dirname,'..')

if(!process.versions.electron){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'inspiration-native-tools-'))
  try{
    assert.ok(fs.existsSync(path.join(appDir,'dist','index.html')),'build the renderer first')
    const flags=process.platform==='linux'?['--no-sandbox','--ozone-platform=headless','--disable-gpu']:[]
    const result=spawnSync(require('electron'),[...flags,__filename],{
      env:{...process.env,HOME:temp,XDG_CACHE_HOME:path.join(temp,'cache'),NATIVE_MENU_SMOKE:temp},
      encoding:'utf8',timeout:35000
    })
    if(result.error)throw result.error
    if(result.status!==0)throw new Error((result.stdout||'')+'\n'+(result.stderr||''))
    console.log(result.stdout.trim())
  }finally{fs.rmSync(temp,{recursive:true,force:true})}
}else{
  const {app,Menu}=require('electron')
  const tmp=process.env.NATIVE_MENU_SMOKE,profile=path.join(tmp,'profile'),project=path.join(tmp,'Notes')
  fs.mkdirSync(profile);fs.mkdirSync(project)
  fs.writeFileSync(path.join(profile,'projects.json'),JSON.stringify([{id:'mock',root:project}]))
  fs.writeFileSync(path.join(project,'样例.md'),'# 示例\n')
  app.setPath('userData',profile);app.setPath('sessionData',profile)
  app.requestSingleInstanceLock=()=>true
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  async function waitFor(check,description){
    for(let i=0;i<150;i++){if(await check())return;await pause(40)}
    throw new Error('Timed out: '+description)
  }
  app.once('browser-window-created',(_event,win)=>{
    win.webContents.once('did-finish-load',()=>verify(win).then(()=>{
      console.log('PASS: actual Electron Tools menu dispatch, project enablement, modal gating, and no web header.')
      app.exit(0)
    }).catch(err=>{console.error(err);app.exit(1)}))
  })
  async function verify(win){
    const menu=Menu.getApplicationMenu()
    assert.ok(menu.items.find(item=>item.label==='工具')?.submenu.items.length>=9)
    if(process.platform!=='darwin')assert.equal(win.isMenuBarAutoHide(),false)
    const contents=win.webContents
    assert.equal(contents.getURL(),'inspiration://notes/index.html')
    const run=(fn)=>contents.executeJavaScript('('+fn.toString()+')()',true)
    assert.equal(await run(()=>document.querySelector('.app-header,.app-tools')!==null),false)
    const newNote=menu.getMenuItemById('tool-new-note'),batch=menu.getMenuItemById('tool-batch-intake')
    await waitFor(()=>newNote.enabled&&batch.enabled,'tools enabled for registered project')
    batch.click(batch,win)
    await waitFor(()=>run(()=>Boolean(document.querySelector('dialog.intake-dialog[open]'))),'batch intake dialog')
    await waitFor(()=>!newNote.enabled,'commands unavailable behind modal')
    await run(()=>document.querySelector('dialog.intake-dialog').close())
    await waitFor(()=>newNote.enabled,'tools enabled after closing modal')
    newNote.click(newNote,win)
    await waitFor(()=>run(()=>document.querySelector('#modal')?.open&&document.querySelector('#modalTitle').textContent.includes('新建 Markdown')),'create note dialog')
    assert.equal(fs.readdirSync(project).length,1,'no file created without confirmation')
  }
  require(path.join(appDir,'src/main.cjs'))
}
