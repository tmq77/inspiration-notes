// Exercise the real Electron overlay, title-bar button, and native Tools popup.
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
  let activePopup
  if(process.platform==='win32'){
    const showPopup=Menu.prototype.popup
    Menu.prototype.popup=function(opts){
      activePopup={menu:this,opts,shown:false}
      const captured=activePopup
      this.once('menu-will-show',()=>{captured.shown=true})
      return showPopup.call(this,opts)
    }
  }
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  async function waitFor(check,description){
    for(let i=0;i<150;i++){if(await check())return;await pause(40)}
    throw new Error('Timed out: '+description)
  }
  app.once('browser-window-created',(_event,win)=>{
    win.webContents.once('did-finish-load',()=>verify(win).then(()=>{
      console.log(process.platform==='win32'?
        'PASS: Windows Electron caption Tools button opens the native popup; command availability and modal gating verified.' :
        'PASS: Electron application menu fallback, native command availability, and modal gating.')
      app.exit(0)
    }).catch(err=>{console.error(err);app.exit(1)}))
  })
  async function verify(win){
    const contents=win.webContents
    assert.equal(contents.getURL(),'inspiration://notes/index.html')
    const run=(fn)=>contents.executeJavaScript('('+fn.toString()+')()',true)
    const hasCaption=process.platform==='win32'
    const applicationMenu=Menu.getApplicationMenu()
    let popup
    async function openMenu(){
      if(!hasCaption)return applicationMenu
      activePopup=null
      const hit=await run(()=>{
        const button=document.querySelector('#window-tools'),r=button.getBoundingClientRect()
        return {x:Math.floor(r.left+r.width/2),y:Math.floor(r.top+r.height/2)}
      })
      win.focus()
      contents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...hit})
      contents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...hit})
      await waitFor(()=>activePopup?.shown,'Electron native menu shown')
      assert.equal(activePopup.opts.window,win)
      assert.ok(activePopup.opts.x>=50&&activePopup.opts.x<=110)
      assert.ok(activePopup.opts.y>=30&&activePopup.opts.y<=40)
      assert.equal(await run(()=>document.querySelector('#window-tools').getAttribute('aria-expanded')),'true')
      return activePopup.menu
    }
    if(!hasCaption){
      assert.ok(applicationMenu.items.find(item=>item.label==='工具')?.submenu.items.length>=9)
      assert.equal(await run(()=>document.querySelector('#window-caption').hidden),true)
      await waitFor(()=>applicationMenu.getMenuItemById('tool-new-note').enabled,'tools enabled for registered project')
    }else{
      assert.equal(applicationMenu,null,'no duplicate application menu row')
      assert.equal(win.isMenuBarVisible(),false)
      await waitFor(()=>run(()=>{
        const caption=document.querySelector('#window-caption'),tools=document.querySelector('#window-tools')
        return !caption.hidden&&!tools.disabled&&caption.querySelector('img').naturalWidth>0
      }),'visible title bar and Tools for registered project')
      assert.deepEqual(await run(()=>{
        const caption=document.querySelector('#window-caption'), button=caption.querySelector('#window-tools')
        const brand=caption.querySelector('.caption-brand'), body=document.querySelector('.window')
        const r=caption.getBoundingClientRect(),b=button.getBoundingClientRect(),n=brand.getBoundingClientRect()
        const overlay=navigator.windowControlsOverlay,area=overlay?.getTitlebarAreaRect()
        return {below:body.getBoundingClientRect().top===r.bottom,narrow:r.height>=30&&r.height<=40,
          adjacent:b.left-n.right>=4&&b.left-n.right<=20,oneRow:Math.abs((n.top+n.bottom-b.top-b.bottom)/2)<=1,
          safe:!overlay?.visible||b.right<area.x+area.width,cap:getComputedStyle(caption).getPropertyValue('-webkit-app-region'),
          tool:getComputedStyle(button).getPropertyValue('-webkit-app-region')}
      }),{below:true,narrow:true,adjacent:true,oneRow:true,safe:true,cap:'drag',tool:'no-drag'})
      if(process.env.CAPTION_SCREENSHOT){
        await run(()=>{document.querySelector('#tree-files [title="样例.md"]').click();document.querySelector('#project-root').textContent='示例工作区'})
        await waitFor(()=>run(()=>Boolean(document.querySelector('#editor .ProseMirror h1'))),'sample note ready')
        fs.writeFileSync(path.resolve(process.env.CAPTION_SCREENSHOT),(await contents.capturePage()).toPNG())
      }
    }
    popup=await openMenu()
    const guide=popup.getMenuItemById('tool-usage-guide')
    assert.ok(guide.enabled)
    guide.click(guide,win)
    if(hasCaption)popup.closePopup(win)
    await waitFor(()=>run(()=>document.querySelector('.usage-guide')?.open),'offline guide opened from native menu')
    await waitFor(()=>!guide.enabled,'guide blocks nested tools')
    await run(()=>document.querySelector('.usage-guide .guide-header button').click())
    await waitFor(()=>guide.enabled,'guide closed')
    if(hasCaption)await waitFor(()=>run(()=>document.querySelector('#window-tools').getAttribute('aria-expanded')==='false'),'guide popup dismissed')
    popup=await openMenu()
    const newNote=popup.getMenuItemById('tool-new-note'),batch=popup.getMenuItemById('tool-batch-intake')
    assert.ok(newNote.enabled&&batch.enabled)
    batch.click(batch,win)
    if(hasCaption)popup.closePopup(win)
    await waitFor(()=>run(()=>Boolean(document.querySelector('dialog.intake-dialog[open]'))),'batch intake dialog')
    await waitFor(()=>!newNote.enabled,'commands unavailable behind modal')
    await run(()=>document.querySelector('dialog.intake-dialog').close())
    await waitFor(()=>newNote.enabled,'tools enabled after closing modal')
    if(hasCaption)await waitFor(()=>run(()=>document.querySelector('#window-tools').getAttribute('aria-expanded')==='false'),'caption popup dismissed')
    popup=await openMenu()
    const create=popup.getMenuItemById('tool-new-note')
    create.click(create,win)
    if(hasCaption)popup.closePopup(win)
    await waitFor(()=>run(()=>document.querySelector('#modal')?.open&&document.querySelector('#modalTitle').textContent.includes('新建 Markdown')),'create note dialog')
    assert.equal(fs.readdirSync(project).length,1,'no file created without confirmation')
  }
  require(path.join(appDir,'src/main.cjs'))
}
