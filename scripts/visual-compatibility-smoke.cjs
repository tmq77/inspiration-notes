const {chromium}=require('playwright'),{createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os'),assert=require('node:assert/strict')
const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
const header='\uFEFF---\r\ntags: ["示例"] # keep\r\n---\r\n'
const table='| 地址 | 说明 |\n| --- | --- |\n| 192.0.2.1 | 示例服务 |\n'
const divider='\n---\n\n'
const untouched='[说明链接][reference]\n\n[reference]: https://example.test "测试标题"\n\n<div>暂时保留这一块</div>\n'
const code='\n```yaml\nservice: sample\n```\n'
const filler='\n'+Array.from({length:process.env.VISUAL_COMPAT_PERF?220:18},(_,i)=>'示例段落 '+i+'：这是自动测试使用的文字，与用户文件无关。').join('\n\n')+'\n'
;(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-visual-compat-')),root=path.join(tmp,'模拟空间')
 const server=createServer(async(req,res)=>{const f=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
   if(!f.startsWith(dist+path.sep))return res.writeHead(404).end()
   try{res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(f)]||'application/octet-stream');res.end(await fs.readFile(f))}
   catch{res.writeHead(404).end()}
 })
 let browser
 try{
   await fs.mkdir(root)
   const file=path.join(root,'带表格的笔记.md')
   await fs.writeFile(file,header+table+divider+untouched+code+filler)
   const mixed=path.join(root,'旧笔记.md'),original='一段\n\n<div>保留内容</div>\n\n二段\n'
   await fs.writeFile(mixed,original)
   const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(root)
   await new Promise(r=>server.listen(0,'127.0.0.1',r))
   browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
   const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'reduce'}),errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.exposeFunction('backend',async(method,args)=>{
     try{const value=await ws[method](...args);return {ok:true,value:method==='projects'&&process.env.VISUAL_COMPAT_SCREENSHOT?value.map(row=>({...row,root:'D:/Notes/示例空间',name:'示例空间'})):value}}catch(e){return {ok:false,code:e.code,message:e.message}}
   })
   await page.addInitScript(()=>{
     localStorage.setItem('inspiration.theme.v1',JSON.stringify({version:1,style:'soft',id:'mist',seed:'#42668D'}))
     window.notes=Object.fromEntries(['projects','list','read','save','image'].map(k=>[k,(...args)=>window.backend(k,args)]))
     window.notes.onCloseCheck=(check,resume)=>{window.checkClose=async()=>{const state=await check();resume();return state}}
   })
   const url='http://127.0.0.1:'+server.address().port
   await page.goto(url)
   await page.getByRole('button',{name:'带表格的笔记.md',exact:true}).click()
   const visual=page.locator('#editor .ProseMirror'),cell=visual.getByRole('cell',{name:'示例服务'})
   await cell.waitFor()
   const lineStyle=locator=>locator.evaluate(el=>{const css=getComputedStyle(el);return [css.height,css.backgroundImage]})
   const visualLine=await lineStyle(visual.locator('hr'))
   assert.equal(visualLine[0],'2px')
   assert.match(visualLine[1],/linear-gradient/)
   await page.locator('#split').click()
   await page.locator('#preview hr').waitFor()
   assert.deepEqual(await lineStyle(page.locator('#preview hr')),visualLine)
   await page.locator('#split').click()
   await cell.waitFor()
   assert.equal(await visual.locator('.visual-protected-block').count(),3)
   assert.equal(await page.locator('#read-only-badge').isVisible(),false)
   assert.equal(await page.locator('#source-pane').count(),0)
   assert.equal(await fs.readFile(file,'utf8'),header+table+divider+untouched+code+filler)
   // A deferred table selection must not replace the caret after the first click.
   await cell.locator('p').click({position:{x:10,y:12}})
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
   assert.equal(await cell.locator('.ProseMirror-selectednode').count(),0,'the first click must place a caret')
   await page.keyboard.press('End')
   await page.keyboard.insertText(' 运行中')
   await visual.getByRole('cell',{name:'示例服务 运行中'}).waitFor()
   const untouchedNode=await visual.locator('.visual-protected-block').first().elementHandle()
   if(process.env.VISUAL_COMPAT_PERF){
     await page.evaluate(()=>{
       window.visualInputSamples=[]
       document.addEventListener('input',e=>{
         if(!e.target.closest('.ProseMirror'))return
         const start=performance.now()
         requestAnimationFrame(()=>requestAnimationFrame(()=>window.visualInputSamples.push(performance.now()-start)))
       },true)
     })
     const text='连续输入不跳光标和不重画表格测试通过'
     for(const char of text)await page.keyboard.insertText(char)
     await visual.getByRole('cell',{name:'示例服务 运行中'+text}).waitFor()
     await page.waitForFunction(n=>window.visualInputSamples.length>=n,text.length)
     const samples=await page.evaluate(()=>window.visualInputSamples.sort((a,b)=>a-b))
     console.log(JSON.stringify({inputSamples:samples.length,p95TwoFramesMs:Math.round(samples[Math.ceil(samples.length*.95)-1]),lastFrameMs:Math.round(samples.at(-1))}))
     assert.ok(samples.at(-1)<600,'avoid stalls across a short burst')
     assert.equal(await page.evaluate(el=>document.getSelection()?.anchorNode?.parentElement?.closest('td')?.textContent.includes('测试通过')&&el===document.querySelector('.visual-protected-block'),untouchedNode),true)
   }
   await page.keyboard.press('Control+s')
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已保存'))
   const text=await fs.readFile(file,'utf8')
   assert.ok(text.startsWith(header),'raw YAML unchanged')
   assert.ok(text.includes(untouched),'unsupported passages preserved byte for byte')
   assert.ok(text.includes('示例服务 运行中'))
   assert.doesNotMatch(text,/inspiration-guard/)
   await page.reload()
   await page.locator('#editor .ProseMirror').getByRole('cell',{name:/示例服务 运行中/}).waitFor()
   assert.deepEqual(errors,[])
   if(process.env.VISUAL_COMPAT_SCREENSHOT)await page.screenshot({path:process.env.VISUAL_COMPAT_SCREENSHOT})
   // Force a genuine protected-block serialization error without a production test hook.
   const token='33c783e5-6341-4640-99d8-30af3406f367'
   await page.evaluate(value=>{crypto.randomUUID=()=>value},token)
   await page.getByRole('button',{name:'旧笔记.md',exact:true}).click()
   const last=visual.locator('p').filter({hasText:'二段'}).last()
   await visual.locator('p').first().click()
   await page.keyboard.press('Control+Home')
   await page.keyboard.press('Control+Shift+End')
   assert.match(await page.evaluate(()=>getSelection().toString()),/保留内容[\s\S]+二段/)
   await page.keyboard.press('Control+Shift+q')
   assert.equal(await visual.locator('blockquote').count(),0)
   assert.match(await page.locator('#toast').textContent(),/受保护/)
   await last.click();await page.keyboard.press('End')
   const collision='inspiration-guard-'+token
   await page.keyboard.insertText(collision)
   await page.keyboard.press('Control+s')
   await page.locator('#status').filter({hasText:/转换失败/}).waitFor({timeout:3000})
   const blocked=await page.evaluate(()=>window.checkClose())
   assert.equal(blocked.blocked,true)
   assert.equal(blocked.reason,'conversion')
   await page.locator('#split').click()
   await page.locator('#tree-files [title="带表格的笔记.md"]').click()
   assert.ok((await visual.innerText()).includes(collision),'navigation must retain failed edits')
   assert.equal(await fs.readFile(mixed,'utf8'),original)
   await page.locator('#status').click()
   const rescue=page.getByRole('dialog',{name:'取回编辑中的文字'})
   await rescue.waitFor({timeout:2000})
   const plain=await rescue.getByRole('textbox').inputValue()
   assert.ok(plain.includes(collision)&&plain.includes('<div>保留内容</div>'))
   await page.keyboard.press('Control+s')
   assert.equal(await fs.readFile(mixed,'utf8'),original)
   await rescue.getByRole('button',{name:'撤销上次修改'}).click()
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已保存'))
   assert.ok(!(await visual.innerText()).includes(collision))
   await last.click();await page.keyboard.press('End')
   await page.keyboard.insertText('补充')
   await page.keyboard.press('Control+s')
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已保存'))
   assert.equal(await fs.readFile(mixed,'utf8'),original.replace('二段','二段补充'))
   assert.deepEqual(errors,[])
   console.log('PASS: visually edit a tagged table in place around protected Markdown, preserve raw metadata and blocks, save and reopen.')
 }finally{await browser?.close();server.close();await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
