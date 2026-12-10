const {chromium}=require('playwright'),{createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os'),assert=require('node:assert/strict')
const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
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
   const file=path.join(root,'旅途札记.md')
   const note='# 旅途札记\n\n'+Array.from({length:44},(_,i)=>'这是旅途中写下的第 '+(i+1)+' 段。').join('\n\n')+'\n\n沿河向北。\n\n---\n\n街角的书店还亮着灯。\n\n散步回来的路上，想留下一句话。\n\n天色慢慢暗下来了。\n\n明天想做的小事：\n\n把这些小事记在这里。\n\n下一页，留给明天。\n'
   await fs.writeFile(file,note)
   const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(root)
   await new Promise(r=>server.listen(0,'127.0.0.1',r))
   browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
   const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'no-preference'}),errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.exposeFunction('backend',async(method,args)=>{
     try{const value=await ws[method](...args);return {ok:true,value:method==='projects'&&process.env.DIVIDER_SCREENSHOT?value.map(row=>({...row,root:'D:/Notes/示例空间',name:'示例空间'})):value}}catch(e){return {ok:false,code:e.code,message:e.message}}
   })
   await page.addInitScript(()=>{
     localStorage.setItem('inspiration.theme.v1',JSON.stringify({version:1,style:'soft',id:'mist',seed:'#42668D'}))
     window.notes=Object.fromEntries(['projects','list','read','save','image'].map(k=>[k,(...args)=>window.backend(k,args)]))
   })
   const url='http://127.0.0.1:'+server.address().port
   await page.goto(url)
   await page.getByRole('button',{name:'旅途札记.md',exact:true}).click()
   const visual=page.locator('#editor .ProseMirror'),rule=visual.locator('hr').first()
   await rule.waitFor()
   await page.evaluate(()=>{
     window.blockAnimations=[]
     document.addEventListener('animationstart',e=>{if(e.animationName.startsWith('note-')&&e.target.closest('#editor .ProseMirror'))
       window.blockAnimations.push([e.target.tagName,e.animationName])
     })
   })
   await visual.locator('h1').click()
   await rule.scrollIntoViewIfNeeded()
   const scroll=()=>rule.evaluate(e=>e.closest('.pane').scrollTop)
   const before=await scroll()
   assert.ok(before>650)
   const problems=[]
   try{
     await rule.click()
     assert.ok(Math.abs((await scroll())-before)<8,'点击现有分割线后不应跳顶')
     await page.keyboard.insertText('门口有一只猫。')
     assert.match(await visual.locator('p').filter({hasText:'街角的书店还亮着灯。'}).textContent(),/门口有一只猫。/)
   }catch(e){problems.push(e.message)}
   async function make(text,markers,tag,expected,body){
     const target=visual.getByText(text,{exact:true})
     await target.click()
     await page.keyboard.press('End');await page.keyboard.press('Enter')
     await page.keyboard.type(markers)
     const added=visual.locator(tag).last()
     await added.waitFor()
     if(body&&tag!=='h2')await page.keyboard.insertText(body)
     if(expected)await page.waitForFunction(([t,a])=>window.blockAnimations.some(x=>x[0]===t&&x[1]===a),[tag.toUpperCase(),expected],{timeout:1800})
     if(body&&tag==='h2')await page.keyboard.insertText(body)
     return added
   }
   for(const args of [
     ['散步回来的路上，想留下一句话。','> ','blockquote','note-quote-enter','傍晚的风有点凉。'],
     ['天色慢慢暗下来了。','## ','h2','note-block-enter','晚风和灯光'],
     ['明天想做的小事：','- ','ul','note-block-enter','回家路上买一束花'],
     ['把这些小事记在这里。','---','hr','note-divider-enter']
   ]){try{await make(...args)}catch(e){problems.push(e.message)}}
   try{
     await page.emulateMedia({reducedMotion:'reduce'})
     const count=await page.evaluate(()=>window.blockAnimations.length)
     await make('下一页，留给明天。','---','hr',null)
     assert.equal(await visual.locator('hr').count(),3)
     assert.equal(await page.evaluate(()=>window.blockAnimations.length),count)
     await page.keyboard.press('Control+s')
     await page.getByText('✓ 已保存',{exact:true}).waitFor()
     const saved=await fs.readFile(file,'utf8')
     assert.match(saved,/> 傍晚的风有点凉。/)
     assert.equal((saved.match(/^(?:---|\*\*\*)$/gm)||[]).length,3)
     assert.doesNotMatch(saved,/note-(divider|quote|block)-enter/)
     if(process.env.DIVIDER_SCREENSHOT){
       await visual.getByText('沿河向北。',{exact:true}).evaluate(e=>e.scrollIntoView({block:'start'}))
       await page.screenshot({path:process.env.DIVIDER_SCREENSHOT,animations:'disabled',clip:{x:0,y:0,width:1360,height:625}})
     }
     await page.reload()
     await page.getByRole('button',{name:'旅途札记.md',exact:true}).click()
     await visual.locator('hr').first().waitFor()
     assert.equal(await visual.locator('.note-fresh-block').count(),0)
   }catch(e){problems.push(e.message)}
   assert.deepEqual(errors,[])
   assert.deepEqual(problems,[])
   console.log('PASS divider click preserves viewport; new Markdown blocks animate only on creation and respect reduced motion')
 }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
