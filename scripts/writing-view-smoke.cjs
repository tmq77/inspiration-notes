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
    const highlights={
      12:['沿着河走','沿着河堤走了一小段，雨刚停，石阶边还有浅浅的水光。风吹过来的时候，岸边的树叶反了一下白。有人牵狗经过，没急着走，停下来和我们一起看水。','五点半的天空是浅紫色，桥底却已经暗了。把这一刻记下来，下回再翻到这页，应该还会想起那阵带着水汽的风。'],
      13:['街角的灯','回来的路上路过花店。店主正把门外的花桶一只只搬进去，门口只剩一束金黄色的小花。纸包折了一角，露出几片叶子。','最后还是绕去买了热面包。两个人分着吃，空纸袋折好塞进口袋。'],
      14:['给明天','不必把计划排得太满。去市场买点水果，给窗边那盆花换个大一点的盆，再留半个小时把没读完的书读完。'],
      15:['天气','下午的雨来得快，停得也快。路上有一点凉，出门可以多带件薄外套。']
    }
    const long=Array.from({length:25},(_,i)=>{
      const n=i+1,s=highlights[n]
      return '## 第 '+n+' 段'+(s?' · '+s[0]:'')+'\n\n'+(s?s.slice(1).join('\n\n'):'把沿途看到的事记下来，再留一点空白给明天。'.repeat(6))+'\n'
    }).join('\n')
    await fs.writeFile(first,'# 河边的傍晚\n\n'+long)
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
    const editor=page.locator('.ProseMirror')
    await editor.locator('h1').getByText('河边的傍晚').waitFor()
    await editor.locator('h1').click();await page.keyboard.press('End');await page.keyboard.insertText(' 草稿')
    const mount=await editor.elementHandle()
    const heading=editor.getByRole('heading',{name:'第 12 段 · 沿着河走',exact:true})
    const scrollTo=async (target,top)=>target.evaluate((e,y)=>{const p=e.closest('.pane');p.scrollTop+=e.getBoundingClientRect().top-p.getBoundingClientRect().top-y},top)
    const y=target=>target.evaluate(e=>e.getBoundingClientRect().top-e.closest('.pane').getBoundingClientRect().top)
    await scrollTo(heading,19)
    await page.keyboard.press('Control+,')
    const dialog=page.getByRole('dialog',{name:'设置'})
    await dialog.waitFor({timeout:2500})
    await dialog.getByRole('button',{name:'笔记排版'}).click()
    await dialog.getByRole('slider',{name:'正文字号'}).fill('22')
    assert.ok(Math.abs(await y(heading)-19)<14,'preview keeps the heading in place')
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    assert.ok(Math.abs(await y(heading)-19)<14,'cancel keeps the heading in place')
    await page.keyboard.press('Control+,')
    await dialog.getByRole('heading',{name:'笔记排版',exact:true}).waitFor()
    await dialog.getByRole('slider',{name:'正文字号'}).fill('20')
    await dialog.getByRole('button',{name:'应用排版'}).click()
    await dialog.waitFor({state:'hidden'})
    assert.ok(Math.abs(await y(heading)-19)<14,'apply keeps the heading in place')
    await page.locator('#outline-toggle').click();await page.locator('#outline').waitFor()
    await page.getByRole('button',{name:'专注',exact:true}).click()
    assert.equal(await page.locator('.sidebar').isVisible(),false)
    assert.equal(await page.locator('#outline').isVisible(),false)
    assert.equal(await page.locator('#tabs').isVisible(),true)
    assert.equal(await mount.evaluate(e=>e===document.querySelector('.ProseMirror')),true)
    if(process.env.NOTES_SCREENSHOTS)await page.screenshot({path:process.env.NOTES_SCREENSHOTS+'/01-focus-writing.png'})
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('.sidebar').isVisible(),true)
    assert.equal(await page.locator('#outline').isVisible(),true)
    const width=page.getByRole('button',{name:/正文宽度/})
    await width.click();await page.getByRole('button',{name:'窄版',exact:true}).click()
    const narrow=await page.locator('#editor .paper').evaluate(e=>e.getBoundingClientRect().width)
    await width.click();await page.getByRole('button',{name:'宽版',exact:true}).click()
    assert.ok(await page.locator('#editor .paper').evaluate(e=>e.getBoundingClientRect().width)>narrow)
    await page.locator('#outline-toggle').click()
    await page.locator('#split').click()
    const handle=page.getByRole('separator',{name:'调整双栏比例'})
    const preview=page.locator('#preview').getByRole('heading',{name:'第 12 段 · 沿着河走',exact:true})
    await preview.waitFor();await scrollTo(preview,57)
    const box=await handle.boundingBox()
    await page.mouse.move(box.x+box.width/2,box.y+90)
    await page.mouse.down();await page.mouse.move(box.x+box.width/2+140,box.y+90,{steps:6});await page.mouse.up()
    const saved=Number(await handle.getAttribute('aria-valuenow'))
    assert.ok(saved>59&&saved<=72)
    assert.ok(Math.abs(await y(preview)-57)<17,'split keeps preview anchor')
    if(process.env.NOTES_SCREENSHOTS)await page.screenshot({path:process.env.NOTES_SCREENSHOTS+'/02-split-drag.png'})
    await handle.dblclick();assert.equal(await handle.getAttribute('aria-valuenow'),'50')
    await handle.focus();await page.keyboard.press('ArrowLeft')
    assert.equal(await handle.getAttribute('aria-valuenow'),'47')
    assert.match(await page.locator('#preview h1').innerText(),/草稿/)
    assert.doesNotMatch(await fs.readFile(first,'utf8'),/草稿/)
    await page.locator('#save').click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    await page.reload()
    await handle.waitFor()
    assert.equal(await handle.getAttribute('aria-valuenow'),'47')
    assert.match(await width.innerText(),/宽/)
    let respond,started
    const gate=new Promise(resolve=>{respond=resolve}),fontStarted=new Promise(resolve=>{started=resolve})
    await page.route('**/*LXGW975YuanSC-400W*.ttf',async route=>{started();await gate;await route.abort()})
    await page.keyboard.press('Control+,')
    await dialog.getByRole('heading',{name:'笔记排版',exact:true}).waitFor()
    await dialog.getByRole('combobox',{name:'笔记字体'}).click()
    await dialog.getByRole('option',{name:/975 圆体/}).click()
    await fontStarted
    await dialog.getByText(/字体加载中/).waitFor()
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.noteFont),'system')
    await dialog.getByRole('button',{name:'应用排版'}).click()
    await dialog.waitFor({state:'hidden'})
    await page.locator('.cm-content').click()
    await page.keyboard.press('Control+End');await page.keyboard.insertText('字体等待期间还能写')
    assert.match(await page.locator('#preview').innerText(),/字体等待期间还能写/)
    respond()
    await page.locator('#font-feedback').getByText(/已回退到系统字体/).waitFor()
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.noteFont),'system')
    assert.doesNotMatch(await fs.readFile(first,'utf8'),/字体等待期间还能写/)
    assert.deepEqual(errors,[])
    console.log('PASS: focus, width, pointer/keyboard split, anchors, settings shortcut, blocked font fallback, live editing and persistence.')
  }finally{
    await browser?.close();server.close();await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
