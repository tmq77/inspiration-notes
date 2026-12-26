const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawnSync}=require('node:child_process')
const appDir=path.resolve(__dirname,'..')

if(!process.versions.electron){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'inspiration-window-close-'))
  try{
    const flags=process.platform==='linux'?['--no-sandbox','--ozone-platform=headless','--disable-gpu']:[]
    const result=spawnSync(require('electron'),[...flags,__filename],{
      env:{...process.env,HOME:temp,XDG_CACHE_HOME:path.join(temp,'cache'),CLOSE_SMOKE_ROOT:temp},
      encoding:'utf8',timeout:26000
    })
    if(result.error)throw result.error
    if(result.status!==0)throw new Error((result.stdout||'')+'\n'+(result.stderr||''))
    console.log(result.stdout.trim())
  }finally{fs.rmSync(temp,{recursive:true,force:true})}
}else{
  const {app,dialog}=require('electron')
  const root=process.env.CLOSE_SMOKE_ROOT,profile=path.join(root,'profile'),project=path.join(root,'纸页手账')
  const file=path.join(project,'周末灵感.md')
  const original='# 周末灵感\n\n周六整理书架。\n\n> 有些灵感，来自留白。\n'
  fs.mkdirSync(profile);fs.mkdirSync(project)
  fs.writeFileSync(path.join(profile,'projects.json'),JSON.stringify([{id:'mock',root:project}]))
  fs.writeFileSync(file,original)
  app.setPath('userData',profile);app.setPath('sessionData',profile)
  app.requestSingleInstanceLock=()=>true
  let nativePrompts=0
  dialog.showMessageBox=async()=>{nativePrompts++;return {response:0}}
  async function waitFor(check,description){
    for(let i=0;i<130;i++){if(await check())return;await new Promise(r=>setTimeout(r,40))}
    throw new Error('Timed out: '+description+'; native prompts: '+nativePrompts)
  }
  app.once('browser-window-created',(_event,win)=>{
    win.webContents.once('did-finish-load',()=>verify(win).catch(e=>{console.error(e);app.exit(1)}))
  })
  async function verify(win){
    const contents=win.webContents,run=fn=>contents.executeJavaScript('('+fn.toString()+')()',true)
    await waitFor(()=>run(()=>[...document.querySelectorAll('#tree-files button')].some(x=>x.textContent.includes('周末灵感.md'))),'tree loaded')
    await run(()=>{
      [...document.querySelectorAll('#tree-files button')].find(x=>x.textContent.includes('周末灵感.md')).click()
    })
    await waitFor(()=>run(()=>!!document.querySelector('#editor .ProseMirror p')),'note editable')
    await run(()=>{
      const p=document.querySelector('#editor .ProseMirror p')
      p.closest('.ProseMirror').focus()
      const selection=getSelection();selection.collapse(p.firstChild,p.firstChild.length)
    })
    await contents.insertText(' 下周再添一盏阅读灯。')
    await waitFor(()=>run(()=>document.querySelector('#status').dataset.dirty==='true'),'draft marked dirty')
    win.close()
    const isOpen=()=>run(()=>Boolean(document.querySelector('#close-prompt[open]')))
    await waitFor(isOpen,'branded close dialog')
    assert.equal(nativePrompts,0)
    assert.equal(await run(()=>document.activeElement?.value),'0','safe action receives focus')
    assert.equal(await run(()=>document.querySelector('#close-prompt').textContent.includes('周末灵感.md')),true)
    const discard=await run(()=>{
      if(matchMedia('(forced-colors:active)').matches)return null
      const style=getComputedStyle(document.querySelector('#close-prompt [data-close-action=discard]'))
      return {fill:style.backgroundColor,text:style.color}
    })
    if(discard){
      const [red,green,blue,alpha=1]=discard.fill.match(/[\d.]+/g).map(Number)
      assert.ok(alpha===1&&red>green*2&&red>blue*2,'discard has a solid danger-red background')
      assert.equal(discard.text,'rgb(255, 255, 255)','discard label stays white')
    }
    if(process.env.CLOSE_DIALOG_SCREENSHOT){
      await run(async()=>{
        document.querySelector('#close-prompt-files li').textContent='D:/Notes/纸页手账/周末灵感.md'
        const sidebar=document.querySelector('#project-root')
        if(sidebar)sidebar.textContent='D:/Notes/纸页手账'
        await Promise.allSettled(document.querySelector('#close-prompt').getAnimations().map(a=>a.finished))
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
      })
      fs.writeFileSync(process.env.CLOSE_DIALOG_SCREENSHOT,(await contents.capturePage()).toPNG())
    }
    contents.sendInputEvent({type:'keyDown',keyCode:'Escape'})
    contents.sendInputEvent({type:'keyUp',keyCode:'Escape'})
    await waitFor(async()=>!await isOpen()&&await run(()=>!document.querySelector('.window').inert),'Escape returns to editor')
    assert.equal(await run(()=>document.querySelector('#editor').textContent.includes('阅读灯')),true)
    assert.equal(await run(()=>document.querySelector('#status').disabled),false,'cancelling close re-enables saving')
    assert.equal(fs.readFileSync(file,'utf8'),original)
    const vault=path.join(profile,'draft-recovery-v1')
    assert.ok(fs.readdirSync(vault).length,'backup exists after cancelling')
    win.close()
    await waitFor(isOpen,'second exit prompt')
    assert.equal(await run(()=>!!document.querySelector('#close-prompt button[data-close-action=keep]')),true)
    win.once('closed',()=>{
      assert.equal(fs.readFileSync(file,'utf8'),original)
      assert.ok(fs.readdirSync(vault).length,'keep leaves the recovery draft on disk')
      console.log('PASS real Electron styled exit dialog, safe focus, Escape, and durable draft recovery')
    })
    await run(()=>document.querySelector('#close-prompt button[data-close-action=keep]').click())
  }
  require(path.join(appDir,'src/main.cjs'))
}
