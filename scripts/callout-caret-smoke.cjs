const {chromium}=require('playwright'),{createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os'),assert=require('node:assert/strict')
const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
;(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-callout-caret-')),root=path.join(tmp,'模拟空间')
 const server=createServer(async(req,res)=>{const f=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
   if(!f.startsWith(dist+path.sep))return res.writeHead(404).end()
   try{res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(f)]||'application/octet-stream');res.end(await fs.readFile(f))}
   catch{res.writeHead(404).end()}
 })
 let browser
 try{
   await fs.mkdir(root)
   const file=path.join(root,'提示框练习.md')
   const tags=['NOTE','TIP','IMPORTANT','WARNING','CAUTION']
   const note='# 练习一下\n\n正文。\n\n'+tags.map(tag=>'> [!'+tag+']').join('\n\n')+'\n'
   await fs.writeFile(file,note)
   const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(root)
   await new Promise(r=>server.listen(0,'127.0.0.1',r))
   browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
   const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'reduce'}),errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.exposeFunction('backend',async(method,args)=>{
     try{const value=await ws[method](...args);return {ok:true,value}}catch(e){return {ok:false,code:e.code,message:e.message}}
   })
   await page.addInitScript(()=>{
     localStorage.setItem('inspiration.theme.v1',JSON.stringify({version:1,style:'soft',id:'mist',seed:'#42668D'}))
     window.notes=Object.fromEntries(['projects','list','read','save','image'].map(k=>[k,(...args)=>window.backend(k,args)]))
   })
   const url='http://127.0.0.1:'+server.address().port
   await page.goto(url)
   await page.getByRole('button',{name:'提示框练习.md',exact:true}).click()


   const visual=page.locator('#editor .ProseMirror')
   const caret=visual.locator('.prosemirror-virtual-cursor').first()
   for(const tag of tags){
     const body=visual.locator('[data-note-callout="'+tag.toLowerCase()+'"] .callout-body p')
     await body.click({position:{x:6,y:8}})
     await caret.waitFor({state:'visible'})
     await page.waitForFunction(el=>el.contains(getSelection()?.anchorNode),await body.elementHandle())
     const result=await caret.evaluate(el=>{
       const css=getComputedStyle(el), r=el.getBoundingClientRect(), pointerEvents=css.pointerEvents
       // Include this pointer-transparent widget in hit testing only for this paint-order check.
       el.style.pointerEvents='auto'
       const top=document.elementFromPoint(r.left+1,r.top+r.height/2)
       el.style.removeProperty('pointer-events')
       return {paintedFirst:top===el,top:top?.className,pointerEvents,
         radius:parseFloat(css.borderTopLeftRadius),width:parseFloat(css.borderLeftWidth),
         animation:css.animationName}
     })
     assert.ok(result.paintedFirst,tag+' caret buried behind '+result.top)
     assert.ok(result.radius>=1&&result.width===3,'rounded visually distinct caret')
     assert.equal(result.pointerEvents,'none','caret must not steal clicks')
     assert.equal(result.animation,'none','do not blink with reduced motion')
   }
   const warning=visual.locator('[data-note-callout="warning"] .callout-body p')
   await warning.click({position:{x:6,y:8}})
   if(process.env.CALLOUT_CARET_SCREENSHOT){
     await page.mouse.move(24,28)
     await page.screenshot({path:process.env.CALLOUT_CARET_SCREENSHOT,animations:'disabled'})
   }
   await page.emulateMedia({forcedColors:'active'})
   assert.equal(await caret.evaluate(el=>getComputedStyle(el).getPropertyValue('--prosemirror-virtual-cursor-color').trim().toLowerCase()),'highlight')
   await page.emulateMedia({forcedColors:'none'})
   await page.keyboard.insertText('这里继续输入。')
   assert.equal(await warning.textContent(),'这里继续输入。')
   await page.locator('#project').focus()
   await caret.waitFor({state:'hidden'})
   await warning.click()
   await page.keyboard.press('Control+s')
   await page.getByText('✓ 已保存',{exact:true}).waitFor()
   const saved=await fs.readFile(file,'utf8')
   assert.match(saved,/> \[!WARNING\]\n>\n> 这里继续输入。/)
   assert.doesNotMatch(saved,/virtual-cursor/)
   assert.deepEqual(errors,[])
   console.log('PASS: all five empty callouts show a rounded caret; warning edits save as plain Markdown')
 }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
