const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-type-'))
  const dist=path.join(__dirname,'../dist')
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.ttf':'font/ttf','.otf':'font/otf'}
      const bytes=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(bytes)
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const roots=['生活手账','工作笔记'].map(name=>path.join(tmp,name))
    for(const dir of roots)await fs.mkdir(dir)
    for(const folder of ['日记','会议'])await fs.mkdir(path.join(roots[0],folder))
    const first=path.join(roots[0],'日记','今天.md'), second=path.join(roots[0],'会议','今天.md')
    await fs.writeFile(first,'# 河边的傍晚\n\n散步时，想起要记录今天的云。\n\n## 今天留下一件小事\n走过河边时停了一会儿。\n')
    await fs.writeFile(second,'# 产品评审\n\n确认草稿独立保存。\n\n```js\nconst value = 3\n```\n')
    await fs.writeFile(path.join(roots[1],'工作索引.md'),'# 工作索引')
    const ws=new Workspace(path.join(tmp,'settings.json'))
    const A=await ws.add(roots[0]);const B=await ws.add(roots[1])
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1250,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(9000)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{
        return {ok:true,value:await ws[method](...args)}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','open','list','mkdir','create','read','save','image','relocate'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=value=>{window.guard=value}
      window.notes.onCloseCheck=(check,resume)=>{window.checkClose=()=>{const state=check();resume();return state}}
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const file=name=>page.getByRole('button',{name,exact:true})
    await file('日记').click()
    await page.locator('#tree [title="日记/今天.md"]').click()
    await page.locator('.ProseMirror h1').getByText('河边的傍晚').waitFor()
    await page.locator('#tree').getByRole('button',{name:'会议',exact:true}).click()
    await page.locator('#tree [title="会议/今天.md"]').click()
    await page.locator('.ProseMirror h1').getByText('产品评审').waitFor()
    await page.locator('#tabs [title="日记/今天.md"]').click()
    const editor=page.locator('.ProseMirror')
    await editor.locator('h1').getByText('河边的傍晚').waitFor()
    await editor.locator('h1').click();await page.keyboard.press('End');await page.keyboard.insertText(' 未保存')
    await page.waitForFunction(()=>document.querySelector('#status').dataset.dirty==='true')
    const mount=await editor.elementHandle()
    const settings=page.getByRole('button',{name:'设置',exact:true})
    const dialog=page.getByRole('dialog',{name:'设置'})
    const cdp=await page.context().newCDPSession(page)
    await cdp.send('DOM.enable');await cdp.send('CSS.enable')
    async function rendered(selector){
      const {root}=await cdp.send('DOM.getDocument')
      const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector})
      const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId})
      return fonts
    }
    const local='http://127.0.0.1:'+server.address().port
    const initialAccent=await page.evaluate(()=>document.documentElement.style.getPropertyValue('--accent'))
    const external=[],fontRequests=[]
    page.on('request',r=>{
      if(!r.url().startsWith(local+'/')&&!r.url().startsWith('data:'))external.push(r.url())
      if(r.resourceType()==='font')fontRequests.push(r.url())
    })
    const openType=async()=>{
      await settings.click()
      await dialog.getByRole('button',{name:'笔记排版',exact:true}).click({timeout:2500})
      await dialog.getByRole('heading',{name:'笔记排版',exact:true}).waitFor()
    }
    const font=dialog.getByRole('combobox',{name:'笔记字体'})
    const size=dialog.getByRole('slider',{name:'正文字号'})
    const leading=dialog.getByRole('slider',{name:'正文行距'})
    await openType()
    assert.equal(await font.inputValue(),'system')
    await font.selectOption('yuan')
    await size.fill('14')
    assert.equal(await editor.evaluate(el=>getComputedStyle(el).fontSize),'14px')
    await size.fill('16')
    await leading.fill('1.9')
    assert.equal(await editor.evaluate(el=>getComputedStyle(el).fontSize),'16px')
    assert.equal(await editor.evaluate(el=>getComputedStyle(el).lineHeight),'30.4px')
    await page.evaluate(()=>document.fonts.ready)
    for(const sel of ['#type-sample p','.ProseMirror p']){
      const glyphs=await rendered(sel)
      assert(glyphs.some(f=>f.isCustomFont&&f.postScriptName==='LXGW975YuanSC-400W'),sel)
    }
    if(process.env.NOTES_SCREENSHOTS)await page.screenshot({path:process.env.NOTES_SCREENSHOTS+'/01-type-settings.png'})
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    assert.equal(await editor.evaluate(el=>getComputedStyle(el).fontSize),'15px')
    assert.equal(await mount.evaluate(el=>el===document.querySelector('.ProseMirror')),true)
    assert.match(await editor.innerText(),/未保存/)
    assert.doesNotMatch(await fs.readFile(first,'utf8'),/未保存/)
    await openType()
    await font.selectOption('song');await size.fill('16')
    await dialog.getByRole('button',{name:'应用排版'}).click()
    await dialog.waitFor({state:'hidden'})
    await page.evaluate(()=>document.fonts.ready)
    assert((await rendered('.ProseMirror h1')).some(f=>f.isCustomFont&&f.postScriptName==='SourceHanSerifCN-Regular'))
    await page.locator('#tabs [title="会议/今天.md"]').click()
    await page.locator('#split').click();await page.locator('.cm-content').waitFor()
    await page.evaluate(()=>document.fonts.ready)
    assert((await rendered('#preview h1')).some(f=>f.isCustomFont&&f.postScriptName==='SourceHanSerifCN-Regular'))
    for(const sel of ['.cm-content .cm-line','#preview pre code']){
      const glyphs=await rendered(sel)
      assert(glyphs.length&&glyphs.every(f=>!f.isCustomFont),sel)
    }
    if(process.env.NOTES_SCREENSHOTS)await page.screenshot({path:process.env.NOTES_SCREENSHOTS+'/02-song-split.png'})
    await page.reload()
    await page.locator('.cm-content').waitFor()
    await page.evaluate(()=>document.fonts.ready)
    assert((await rendered('#preview h1')).some(f=>f.isCustomFont&&f.postScriptName==='SourceHanSerifCN-Regular'))
    await openType()
    assert.equal(await font.inputValue(),'song')
    await dialog.getByRole('button',{name:'恢复默认'}).click()
    await dialog.getByRole('button',{name:'应用排版'}).click()
    await page.evaluate(()=>document.fonts.ready)
    assert((await rendered('#preview h1')).every(f=>!f.isCustomFont))
    assert(fontRequests.some(u=>u.includes('LXGW975YuanSC-400W')))
    assert(fontRequests.some(u=>u.includes('SourceHanSerifCN-Regular')))
    assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--accent')),initialAccent)
    assert.deepEqual(external,[])
    assert.deepEqual(errors,[])
    console.log('PASS: real bundled glyphs, local-only requests, size and leading, draft/session persistence and monospace boundaries.')
  }finally{
    await browser?.close();server.close();await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
