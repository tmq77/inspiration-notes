const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-quick-'))
  const dist=path.join(__dirname,'../dist')
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
      const bytes=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(bytes)
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const roots=['生活手账','工作笔记'].map(name=>path.join(tmp,name))
    for(const dir of roots)await fs.mkdir(dir)
    for(const folder of ['日记','会议'])await fs.mkdir(path.join(roots[0],folder))
    const first=path.join(roots[0],'日记','今天.md'), second=path.join(roots[0],'会议','今天.md')
    const notes=prefix=>Array.from({length:24},(_,i)=>prefix+' '+(i+1)+'。窗外还亮着，慢慢坐一会。').join('\n\n')
    await fs.writeFile(first,'# 河边的傍晚\n\n散步时，想起要记录今天的云。\n\n'+notes('沿路的小事')+'\n\n## 今天留下一件小事\n\n走过河边时停了一会儿。\n\n'+notes('给明天留的空白')+'\n')
    await fs.writeFile(second,'# 产品评审\n\n确认草稿独立保存。\n')
    await fs.writeFile(path.join(roots[1],'工作索引.md'),'# 工作索引')
    await fs.writeFile(path.join(roots[1],'今天.md'),'# 外部项目同名')
    await fs.writeFile(path.join(roots[0],'日记','项目周报.md'),'# 项目周报')
    const ws=new Workspace(path.join(tmp,'settings.json'))
    const A=await ws.add(roots[0]);const B=await ws.add(roots[1])
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1250,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(9000)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    const nativeCalls=[],copied=[]
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{
        if(method==='reveal'){const [id,rel,kind]=args;const abs=await ws.resolve(id,rel,kind);nativeCalls.push([kind,abs]);return {ok:true,value:true}}
        if(method==='copyText'){copied.push(args[0]);return {ok:true,value:true}}
        return {ok:true,value:await ws[method](...args)}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','open','list','mkdir','create','read','save','image','relocate','notePaths','reveal','copyText'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=value=>{window.guard=value}
      window.notes.onCloseCheck=(check,resume)=>{window.checkClose=()=>{const state=check();resume();return state}}
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#project-name').getByText('生活手账',{exact:true}).waitFor()
    await page.locator('#tree-files [title="日记"]').waitFor()
    const file=name=>page.getByRole('button',{name,exact:true})
    const quick=page.getByRole('dialog',{name:'快速打开笔记'})
    const query=quick.getByRole('combobox',{name:'文件名或路径'})
    const openQuick=async()=>{
      await page.keyboard.press('Control+p')
      await quick.waitFor({timeout:2200})
      await quick.getByText('正在读取文件名…').waitFor({state:'hidden'})
    }
    await openQuick()
    await query.fill('今天')
    await quick.getByRole('option',{name:/日记\/今天.md/}).waitFor()
    assert.equal(await quick.getByRole('option').count(),2)
    if(process.env.NOTES_SCREENSHOTS)await page.screenshot({path:process.env.NOTES_SCREENSHOTS+'/01-quick.png'})
    await query.fill('日记 今天');await page.keyboard.press('Enter')
    await page.locator('.ProseMirror h1').getByText('河边的傍晚').waitFor()
    await page.locator('.ProseMirror h1').click();await page.keyboard.press('End');await page.keyboard.insertText(' 日记草稿')
    await page.locator('#outline-toggle').click()
    await page.locator('#outline-list').getByRole('button',{name:'今天留下一件小事'}).click()
    const restored=()=>page.waitForFunction(()=>{
      const h=[...document.querySelectorAll('.ProseMirror h2')].find(e=>e.textContent==='今天留下一件小事')
      return !!h&&Math.abs(h.getBoundingClientRect().top-h.closest('.pane').getBoundingClientRect().top)<65
    })
    await restored()
    await openQuick()
    await quick.getByText('最近打开',{exact:true}).waitFor()
    await query.fill('会议 今天');await page.keyboard.press('Enter')
    await page.locator('.ProseMirror h1').getByText('产品评审').waitFor()
    await page.getByRole('button',{name:'返回上一份笔记'}).click()
    await page.locator('.ProseMirror h1').getByText(/日记草稿/).waitFor()
    await restored()
    await page.getByRole('button',{name:'前往下一份笔记'}).click()
    await page.locator('.ProseMirror h1').getByText('产品评审').waitFor()
    const tab=page.locator('#tabs .tab-open[title="会议/今天.md"]')
    await tab.click({button:'right'})
    await file('在目录中定位').click()
    await page.waitForFunction(()=>document.activeElement?.title==='会议/今天.md'&&!!document.activeElement.closest('#tree'))
    await tab.click({button:'right'});await file('收藏笔记').click()
    await page.locator('#favorites').getByRole('button',{name:/会议\/今天.md/}).waitFor()
    await page.locator('#tree [title="会议/今天.md"]').click({button:'right'})
    await file('重命名').click();await page.locator('#field').fill('评审纪要.md');await page.locator('#confirm').click()
    await page.locator('#favorites').getByRole('button',{name:/会议\/评审纪要.md/}).waitFor()
    const renamed=page.locator('#tabs .tab-open[title="会议/评审纪要.md"]')
    await page.locator('#tabs .tab-open[title="日记/今天.md"]').click()
    await page.locator('.ProseMirror h1').getByText(/日记草稿/).waitFor()
    await renamed.click({button:'right'});await file('复制笔记链接').click()
    await page.getByText('已复制 Markdown 笔记链接').waitFor()
    assert.match(copied.at(-1),/\.\.\//)
    await renamed.click({button:'right'});await file('在文件管理器中显示').click()
    await page.waitForTimeout(100)
    assert.deepEqual(nativeCalls.at(-1),['file',path.join(A.root,'会议','评审纪要.md')])
    await file('会议').click({button:'right'});await file('在文件管理器中显示').click()
    await page.waitForTimeout(100)
    assert.deepEqual(nativeCalls.at(-1),['dir',path.join(A.root,'会议')])
    await page.locator('#project').click();await file('打开项目根目录').click()
    await page.waitForTimeout(100)
    assert.deepEqual(nativeCalls.at(-1),['dir',A.root])
    if(process.env.NOTES_SCREENSHOTS){
      await renamed.click({button:'right'})
      await page.screenshot({path:process.env.NOTES_SCREENSHOTS+'/02-navigation-menu.png'})
      await page.keyboard.press('Escape')
    }
    await page.locator('#split').click()
    await page.locator('.cm-content').waitFor()
    await page.locator('.cm-content').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText('\n\n'+copied.at(-1)+'\n')
    await page.locator('#preview').getByRole('link',{name:'评审纪要'}).click()
    await page.locator('#doc-name').getByText('评审纪要.md',{exact:true}).waitFor()
    await fs.rm(path.join(roots[0],'会议','评审纪要.md'))
    const exactCount=nativeCalls.length
    await renamed.click({button:'right'});await file('在文件管理器中显示').click()
    await page.locator('#toast').getByText(/ENOENT|不存在/).waitFor()
    assert.equal(nativeCalls.length,exactCount)
    await page.locator('#project').click();await page.locator('#project-list').getByRole('button',{name:/工作笔记/}).click()
    await file('保留草稿并切换').click()
    await openQuick();await query.fill('今天')
    assert.equal(await quick.getByRole('option').count(),1)
    await page.keyboard.press('Enter')
    await page.locator('.ProseMirror h1').getByText('外部项目同名').waitFor()
    assert.equal(await page.getByRole('button',{name:'返回上一份笔记'}).isDisabled(),true)
    assert.equal(await page.locator('#favorites').getByRole('button',{name:/评审纪要/}).count(),0)
    assert.doesNotMatch(await fs.readFile(first,'utf8'),/日记草稿/)
    assert.deepEqual(errors,[])
    console.log('PASS: quick paths, recent, favorites/remap, history, locate, clipboard, exact shell requests and project isolation.')
  }finally{
    await browser?.close();server.close();await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
