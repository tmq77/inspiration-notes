// Validates launch arguments through real main, preload and renderer; no package
// or Windows shell integration is used. Run after building the app.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {spawnSync}=require('node:child_process')
const os=require('node:os')
const path=require('node:path')
const appDir=path.join(__dirname,'..')

if(!process.versions.electron){
  assert.ok(fs.existsSync(path.join(appDir,'dist','index.html')),'build the app before running the desktop launch smoke')
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'inspiration-launch-e2e-'))
  try{
    const flags=process.platform==='linux'?['--no-sandbox','--ozone-platform=headless','--disable-gpu']:[]
    const result=spawnSync(require('electron'),[...flags,__filename],{
      env:{...process.env,HOME:temporary,XDG_CACHE_HOME:path.join(temporary,'cache'),INSPIRATION_LAUNCH_SMOKE:temporary},
      encoding:'utf8',timeout:35000
    })
    if(result.error)throw result.error
    if(result.status!==0)throw new Error((result.stdout||'')+'\n'+(result.stderr||''))
    console.log(result.stdout.trim())
  }finally{fs.rmSync(temporary,{recursive:true,force:true})}
}else{
  const {app,BrowserWindow}=require('electron')
  const temporary=process.env.INSPIRATION_LAUNCH_SMOKE
  assert.ok(temporary)
  const profile=path.join(temporary,'profile'),project=path.join(temporary,'Notes'),externalRoot=path.join(temporary,'Elsewhere')
  for(const dir of [profile,project,externalRoot])fs.mkdirSync(dir)
  const cold=path.join(project,'中文 工作.md'),warm=path.join(project,'在同一个窗口.md'),external=path.join(externalRoot,'临时 阅读.md')
  const initial='# 第一次打开\n\n这篇笔记仍然留在项目中。'
  fs.writeFileSync(cold,initial);fs.writeFileSync(warm,'# 第二次打开\n');fs.writeFileSync(external,'# 外部临时笔记\n')
  fs.writeFileSync(path.join(profile,'projects.json'),JSON.stringify([{id:'existing',root:project}]))
  app.setPath('userData',profile);app.setPath('sessionData',profile)
  process.argv.push(cold)
  // Linux headless CI cannot bind the singleton Unix socket. Keep the real
  // main/preload/IPC/renderer path, but inject the OS-produced event inputs.
  let singletonData
  app.requestSingleInstanceLock=data=>{singletonData=data;return true}
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  async function until(check,label){
    for(let turn=0;turn<160;turn++){
      if(await check())return
      await pause(40)
    }
    throw new Error('Timed out waiting for '+label)
  }
  async function validate(win){
    const run=(fn,...args)=>win.webContents.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')',true)
    const current=()=>run(()=>document.querySelector('#doc-name')?.textContent)
    assert.deepEqual(singletonData,{notesLaunchFiles:[cold]})
    await until(async()=>await current()===path.basename(cold),'project note opened from cold launch')
    await until(()=>win.isVisible(),'window shown after editor ready')
    const send=file=>app.emit('second-instance',{},['irrelevant-and-reordered'],externalRoot,{notesLaunchFiles:[file]})
    send(warm)
    await until(async()=>await current()===path.basename(warm),'second project note opened in existing editor')
    assert.equal(BrowserWindow.getAllWindows().length,1)
    assert.equal(await run(name=>[...document.querySelectorAll('#tabs button')].some(b=>b.textContent.includes(name)),path.basename(cold)),true)
    send(external)
    await until(()=>run(()=>document.querySelector('dialog.note-reader[open] .nr-paper')?.textContent.includes('外部临时笔记')),'external file opened in temporary reader')
    assert.equal(await current(),path.basename(warm))
    assert.equal(BrowserWindow.getAllWindows().length,1)
    assert.equal(fs.readFileSync(cold,'utf8'),initial)
  }
  app.once('browser-window-created',(_e,win)=>{
    assert.equal(win.isVisible(),false,'cold window starts hidden')
    const problems=[]
    win.webContents.on('console-message',details=>{if(details?.level==='error'&&problems.length<10)problems.push(String(details.message).slice(0,400))})
    win.webContents.on('preload-error',(_e,file,e)=>problems.push(file+': '+e.message))
    win.webContents.once('did-finish-load',()=>validate(win).then(()=>{
      console.log('PASS: cold project launch, warm project tab, and external temporary reader in one real Electron window.')
      app.exit(0)
    }).catch(error=>{console.error(error,...problems);app.exit(1)}))
  })
  require(path.join(appDir,'src','main.cjs'))
}
