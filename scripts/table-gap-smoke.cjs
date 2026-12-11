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
   const table=(label)=>'| 项目 | 状态 |\n| --- | --- |\n| '+label+' | 完成 |'
   const note='# 旅途札记\n\n'+Array.from({length:40},(_,i)=>'散步记录 '+(i+1)).join('\n\n')+'\n\n'+table('第一张表')+'\n\n'+table('第二张表')+'\n\n---\n\n分割线之后\n\n'+Array.from({length:20},(_,i)=>'夜间散步 '+(i+1)).join('\n\n')+'\n'
   await fs.writeFile(file,note)
   const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(root)
   await new Promise(r=>server.listen(0,'127.0.0.1',r))
   browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
   const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'no-preference'}),errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.exposeFunction('backend',async(method,args)=>{
     try{const value=await ws[method](...args);return {ok:true,value:value}}catch(e){return {ok:false,code:e.code,message:e.message}}
   })
   await page.addInitScript(()=>{
     localStorage.setItem('inspiration.theme.v1',JSON.stringify({version:1,style:'soft',id:'mist',seed:'#42668D'}))
     window.notes=Object.fromEntries(['projects','list','read','save','image'].map(k=>[k,(...args)=>window.backend(k,args)]))
   })
   const url='http://127.0.0.1:'+server.address().port
   await page.goto(url)
   await page.getByRole('button',{name:'旅途札记.md',exact:true}).click()

   const visual=page.locator('#editor .ProseMirror'),tables=visual.locator('table:visible')
   await tables.nth(1).waitFor()
   for(const [i,following] of [[0,'table'],[1,'hr']]){
     await visual.locator('h1').click()
     await tables.nth(i).evaluate(table=>table.scrollIntoView({block:'start'}))
     const {x,y,top,hit,next}=await tables.nth(i).evaluate((table,nextTag)=>{
       const editor=table.closest('.ProseMirror'),pane=editor.closest('.pane')
       const after=[...editor.querySelectorAll(nextTag)].find(node=>node.getBoundingClientRect().width>0&&table.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)
       const start=table.getBoundingClientRect(),end=after.getBoundingClientRect()
       const x=start.left+start.width/2,y=(start.bottom+end.top)/2
       return {x,y,top:pane.scrollTop,hit:document.elementFromPoint(x,y)?.className,next:end.top-start.bottom}
     },following)
     assert.ok(top>600&&next>3,'stable test fixture: scrolled with a visible gap')
     assert.match(hit,/ProseMirror/,"point is outside the two rendered blocks")
     await page.mouse.click(x,y)
     await page.waitForTimeout(100)
     const actual=await visual.evaluate(el=>({
       top:el.closest('.pane').scrollTop,
       caret:getSelection()?.anchorNode?.parentElement?.closest('tr')?.textContent
     }))
     assert.ok(Math.abs(actual.top-top)<2,'clicking table gap must preserve viewport')
     assert.ok(actual.caret?.includes(i?'第二张表':'第一张表'),'clicking the gap puts the caret at the end of the local table')
   }
   assert.deepEqual(errors,[])
   assert.equal(await fs.readFile(file,'utf8'),note)
   console.log('PASS gaps between adjacent tables and before a separator preserve viewport and local caret')
 }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
