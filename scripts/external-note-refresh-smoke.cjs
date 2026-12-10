const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerExternalNoteRefresh}=require('../src/external-note-refresh.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-external-refresh-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const local=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!local.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
      res.setHeader('Content-Type',mime[path.extname(local)]||'application/octet-stream')
      res.end(await fs.readFile(local))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(tmp,'外部变动验证')
    await fs.mkdir(root)
    const first=path.join(root,'手账.md'),second=path.join(root,'草稿.md'),raceFile=path.join(root,'竞态.md')
    const para=(label,n)=>Array.from({length:n},(_,i)=>label+' '+(i+1)+'。窗外亮着，留在原处。').join('\n\n')
    const original='# 原笔记\n\n'+para('开头',24)+'\n\n## 需要继续写的章节\n\n'+para('继续写',24)+'\n'
    await fs.writeFile(first,original);await fs.writeFile(second,'# 草稿基线\n');await fs.writeFile(raceFile,'# 正在编辑\n\n这段留在本机。\n')
    const ws=new Workspace(path.join(tmp,'settings.json'))
    const p=await ws.add(root)
    const handlers=new Map(),checks=[]
    registerExternalNoteRefresh((name,fn)=>handlers.set(name,fn),{workspace:ws})
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1250,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(14000)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    let raceRead=null
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{
        if(method==='externalNoteProbe')checks.push(args)
        if(method==='read'&&args[1]==='竞态.md'&&raceRead){
          const held=raceRead;raceRead=null;held.detect()
          await held.release
        }
        return {ok:true,value:await (handlers.get(method)?handlers.get(method)(...args):ws[method](...args))}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','open','list','mkdir','create','read','save','image','relocate','externalNoteProbe'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=()=>{}
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const nav=file=>page.locator('#tree-files [title="'+file+'"]')
    const editor=page.locator('.ProseMirror')
    await nav('手账.md').click()
    await editor.getByRole('heading',{name:'原笔记',exact:true}).waitFor()
    const focusHeading=editor.getByRole('heading',{name:'需要继续写的章节',exact:true})
    await focusHeading.evaluate(h=>{
      const pane=h.closest('.pane')
      pane.scrollTop+=h.getBoundingClientRect().top-pane.getBoundingClientRect().top-14
    })
    await focusHeading.click()
    await page.keyboard.press('Home');await page.keyboard.press('Shift+End')
    assert.equal(await page.evaluate(()=>getSelection().toString()),'需要继续写的章节')
    await fs.writeFile(first,'# 外部新增\n\n'+para('插入',12)+'\n\n'+original)
    await editor.getByRole('heading',{name:'外部新增',exact:true}).waitFor()
    await page.waitForFunction(()=>{
      const h=[...document.querySelectorAll('.ProseMirror h2')].find(x=>x.textContent==='需要继续写的章节')
      return Boolean(h&&Math.abs(h.getBoundingClientRect().top-h.closest('.pane').getBoundingClientRect().top)<70)
    })
    await page.waitForFunction(()=>getSelection().toString()==='需要继续写的章节')
    assert.equal(await page.locator('#status').getAttribute('data-dirty'),'false')
    await nav('竞态.md').click()
    const raceHeading=editor.getByRole('heading',{name:'正在编辑',exact:true})
    await raceHeading.waitFor()
    let detect,reopenRead
    const detected=new Promise(resolve=>{detect=resolve})
    raceRead={detect,release:new Promise(resolve=>{reopenRead=resolve})}
    try{
      await fs.writeFile(raceFile,'# 磁盘替换候选\n')
      let readTimeout
      try{await Promise.race([detected,new Promise((_,reject)=>{readTimeout=setTimeout(()=>reject(Error('外部读取没有开始')),9500)})])}
      finally{clearTimeout(readTimeout)}
      await raceHeading.click();await page.keyboard.press('End')
      // Sends real editor input with an application-level composition gate.
      // This verifies the race boundary, not the native Windows Pinyin UI.
      await page.evaluate(()=>window.dispatchEvent(new CompositionEvent('compositionstart')))
      await page.keyboard.insertText(' 已提交拼音短语')
      await page.waitForFunction(()=>document.querySelector('.ProseMirror h1')?.textContent.includes('已提交拼音短语'))
      reopenRead()
      await page.waitForTimeout(160)
      assert.equal(await page.locator('#external-note-check').isVisible(),false)
      assert.match(await editor.locator('h1').textContent(),/已提交拼音短语/)
      await page.evaluate(()=>window.dispatchEvent(new CompositionEvent('compositionend')))
      await page.locator('#external-note-check').waitFor()
      assert.match(await editor.locator('h1').textContent(),/已提交拼音短语/)
      assert.equal(await fs.readFile(raceFile,'utf8'),'# 磁盘替换候选\n')
    }finally{reopenRead?.()}
    await nav('草稿.md').click()
    await editor.getByRole('heading',{name:'草稿基线',exact:true}).waitFor()
    await page.locator('#split').click()
    const source=page.locator('.cm-content')
    await source.fill('# 本地未保存的改动\n')
    await page.waitForFunction(()=>document.querySelector('#status').dataset.dirty==='true')
    const disk='# 其他编辑器保存的版本\n'
    await fs.writeFile(second,disk)
    const warning=page.locator('#external-note-check')
    await warning.waitFor()
    assert.match(await source.innerText(),/本地未保存的改动/)
    assert.equal(await page.locator('#modal').isVisible(),false)
    if(process.env.NOTES_SCREENSHOTS)await page.screenshot({path:path.join(process.env.NOTES_SCREENSHOTS,'095-external-refresh.png')})
    await warning.click()
    await page.getByRole('dialog',{name:'原文件已变更'}).waitFor()
    await page.locator('#compare-disk').getByText(disk.trim(),{exact:true}).waitFor()
    await page.locator('#compare-mine').getByText('# 本地未保存的改动',{exact:true}).waitFor()
    await page.locator('#cancel').click()
    assert.equal(await fs.readFile(second,'utf8'),disk)
    // A known-disappeared clean tab must not automatically adopt a new note
    // created at the old location, even if it has the same basename.
    await page.locator('#tabs .tab-open[title$="手账.md"]').click()
    const visual=page.locator('.ProseMirror')
    await visual.getByRole('heading',{name:'外部新增',exact:true}).waitFor()
    await fs.rename(first,path.join(root,'移动后的手账.md'))
    await warning.waitFor()
    await fs.writeFile(first,'# 占用旧名字的新文件\n')
    await warning.click()
    await page.locator('#compare-disk').getByText(/占用旧名字的新文件/).waitFor()
    await page.locator('#cancel').click()
    assert.equal(await visual.getByRole('heading',{name:'外部新增',exact:true}).count(),1)
    assert.equal(await visual.getByRole('heading',{name:'占用旧名字的新文件',exact:true}).count(),0)
    assert.ok(checks.length>0&&checks.every(([id,rel])=>id===p.id&&['手账.md','草稿.md','竞态.md'].includes(rel)))
    assert.deepEqual(errors,[])
    console.log('PASS: automatic disk refresh, exact caret/section preservation, dirty side-by-side compare, unchanged files, and safe same-name replacement, and delayed refresh preserves a composition-gated visual edit.')
  }finally{
    await browser?.close();server.close();await fs.rm(tmp,{force:true,recursive:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
