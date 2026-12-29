const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const path=require('node:path'),os=require('node:os'),fs=require('node:fs/promises'),assert=require('node:assert/strict')
const dist=path.resolve(__dirname,'../dist')
;(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-caption-')),root=path.join(temp,'示例项目')
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{
      res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    await fs.mkdir(root)
    const extra=['阅读摘记','散步路线']
    for(const title of extra)await fs.writeFile(path.join(root,title+'.md'),'# '+title)
    await fs.writeFile(path.join(root,'周末札记.md'),[
      '# 周末札记','',
      '把读书、散步和一点不赶时间的日常，留在这页纸上。','',
      '| 小计划 | 时间 |','| --- | --- |','| 去书店走走 | 周六上午 |','| 整理照片 | 周日傍晚 |','',
      '> [!TIP]','> 留一点空白，给路上的意外收获。','',
      '也许带上一本没有读完的书。',''
    ].join('\n'))
    const ws=new Workspace(path.join(temp,'projects.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1200,height:780},reducedMotion:'reduce'}),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('backend',async(method,args)=>{
      try{
        const value=await ws[method](...args)
        return {ok:true,value:method==='projects'?value.map(p=>({...p,root:'D:/Notes/示例项目',name:'示例项目'})):value}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    // Exercise the built renderer as if attached to the Windows preload.
    // Neither this fixture nor its screenshot supplies fake system buttons.
    await page.addInitScript(()=>{
      localStorage.setItem('inspiration.theme.v1',JSON.stringify({version:1,style:'classic',id:'mist',seed:'#5D518A'}))
      window.captionCalls=[]
      window.notes={
        ...Object.fromEntries(['projects','list','read','save','image'].map(method=>[method,(...args)=>window.backend(method,args)])),
        onNativeTool(callback){window.captionAction=callback},
        setNativeToolsAvailable(ids){window.captionAvailable=ids;return Promise.resolve({ok:true,value:true})},
        openNativeTools(anchor){
          window.captionCalls.push(anchor)
          return new Promise(resolve=>{window.finishCaption=()=>resolve({ok:true,value:true})})
        }
      }
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.getByRole('button',{name:'周末札记.md',exact:true}).click()
    await page.locator('#editor .ProseMirror h1').waitFor()
    const cap=page.locator('#window-caption'),button=page.getByRole('button',{name:'工具',exact:true})
    await button.waitFor()
    const geometry=await cap.evaluate(header=>{
      const rect=header.getBoundingClientRect(),shell=document.querySelector('.window').getBoundingClientRect()
      const brand=header.querySelector('.caption-brand').getBoundingClientRect(),btn=header.querySelector('button').getBoundingClientRect()
      return {height:rect.height,top:rect.top,workTop:shell.top,workBottom:shell.bottom,brandRight:brand.right,
        brandMid:(brand.top+brand.bottom)/2,buttonMid:(btn.top+btn.bottom)/2,buttonX:btn.left,icon:header.querySelector('img').naturalWidth,
        drag:getComputedStyle(header).getPropertyValue('-webkit-app-region'),noDrag:getComputedStyle(header.querySelector('button')).getPropertyValue('-webkit-app-region')}
    })
    assert.equal(geometry.top,0)
    assert.equal(geometry.height,40)
    assert.equal(geometry.workTop,geometry.height,'no intermediate menu/header row')
    assert.equal(geometry.workBottom,780,'no lost bottom viewport')
    assert.equal(geometry.brandMid,geometry.buttonMid,'brand and Tools share one row')
    assert.ok(geometry.buttonX-geometry.brandRight<=15)
    assert.ok(geometry.icon>0)
    assert.equal(geometry.drag,'drag')
    assert.equal(geometry.noDrag,'no-drag')
    for(const width of [760,1200]){
      await page.setViewportSize({width,height:780})
      const layout=await page.evaluate(()=>{
        const rect=id=>document.getElementById(id).getBoundingClientRect()
        const mid=id=>rect(id).left+rect(id).width/2
        const toggle=document.getElementById('sidebar-toggle')
        return {
          offset:mid('sidebar-toggle')-mid('project-new-note'),
          top:rect('note-strip').top,editor:rect('editor-stage').top,
          hit:toggle.contains(document.elementFromPoint(mid('sidebar-toggle'),20)),
          region:getComputedStyle(toggle).getPropertyValue('-webkit-app-region')
        }
      })
      assert.ok(Math.abs(layout.offset)<1,'sidebar buttons share the same axis at '+width)
      assert.equal(layout.top,0)
      assert.equal(layout.editor,geometry.height)
      assert.ok(layout.hit)
      assert.equal(layout.region,'no-drag')
      const current=await page.locator('#tabs .paper-tab[data-active=true]').evaluate(el=>{
        const icon=el.querySelector('.tab-open .icon'), close=el.querySelector('.tab-close')
        const rect=close.getBoundingClientRect()
        return {
          bottom:el.getBoundingClientRect().bottom,
          iconWidth:icon.getBoundingClientRect().width,
          background:getComputedStyle(el).backgroundColor,
          paper:getComputedStyle(document.querySelector('.pane>.paper')).backgroundColor,
          closeOpacity:getComputedStyle(close).opacity,
          hit:close.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)),
          drag:getComputedStyle(close).getPropertyValue('-webkit-app-region')
        }
      })
      assert.equal(current.bottom,layout.editor,'单标签与正文无缝衔接')
      assert.equal(current.background,current.paper)
      assert.ok(current.iconWidth>=14,'单标签保留文件图标')
      assert.equal(current.closeOpacity,'1')
      assert.ok(current.hit)
      assert.equal(current.drag,'no-drag')
    }
    if(process.env.CAPTION_SCREENSHOT){
      await page.waitForFunction(()=>/^全文 \d+ 字$/.test(document.querySelector('#word-stats')?.textContent))
      await page.screenshot({path:process.env.CAPTION_SCREENSHOT,animations:'disabled'})
    }
    for(const title of extra){
      await page.getByRole('button',{name:title+'.md',exact:true}).click()
      await page.locator('#editor .ProseMirror h1').getByText(title,{exact:true}).waitFor()
    }
    await page.setViewportSize({width:760,height:780})
    const activeTab=page.locator('#tabs .paper-tab[data-active=true]')
    const inView=()=>activeTab.evaluate(el=>{
      const tab=el.getBoundingClientRect(), strip=el.parentElement.getBoundingClientRect()
      return tab.left>=strip.left && tab.right<=strip.right
    })
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    assert.ok(await inView(),'缩窄窗口后当前标签仍然完整可见')
    await page.keyboard.press('Control+Tab')
    await page.locator('#editor .ProseMirror h1').getByText('周末札记',{exact:true}).waitFor()
    assert.ok(await inView(),'切回首个标签时完整显示')
    await page.setViewportSize({width:1200,height:780})
    await button.click()
    assert.equal(await button.getAttribute('aria-expanded'),'true')
    assert.deepEqual(await page.evaluate(()=>window.captionCalls),[{x:geometry.buttonX,y:geometry.height}])
    await page.evaluate(()=>window.finishCaption())
    await page.waitForFunction(()=>document.querySelector('#window-tools').getAttribute('aria-expanded')==='false')
    await button.focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction(()=>window.captionCalls.length===2)
    await page.evaluate(()=>{window.captionAction('new-note');window.finishCaption()})
    await page.locator('#modal[open]').waitFor()
    assert.match(await page.locator('#modalTitle').textContent(),/新建 Markdown/)
    await page.waitForFunction(()=>document.querySelector('#window-tools').disabled)
    assert.deepEqual(errors,[])
    console.log('PASS: built Windows-caption renderer, one-row layout, OS drag regions, IPC anchor, Enter activation and modal gating.')
  }finally{await browser?.close();if(server.listening)await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1})
