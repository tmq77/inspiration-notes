const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'replace-093-'))
 const root=path.join(temp,'笔记')
 const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
 const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
 const server=createServer(async(req,res)=>{
   const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
   if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
   try{res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file))}
   catch{res.writeHead(404).end()}
 })
 let browser
 try{
   await fs.mkdir(root)
   const file=path.join(root,'替换笔记.md')
   const sibling=path.join(root,'别的笔记.md')
   const original='# 文内操作\n\n**旧词** 普通旧词\n\n另有旧词以及 **混**合样式。\n'
   await fs.writeFile(file,original)
   await fs.writeFile(sibling,'# 不变\n\n旧词\n')
   const ws=new Workspace(path.join(temp,'projects.json'));await ws.add(root)
   await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
   browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
   const page=await browser.newPage({viewport:{width:1180,height:760},reducedMotion:'reduce'})
   page.setDefaultTimeout(8500)
   const errors=[];page.on('pageerror',err=>errors.push(err.message))
   await page.exposeFunction('notesSmoke',async(method,args)=>{
     try{return {ok:true,value:await ws[method](...args)}}
     catch(err){return {ok:false,code:err.code,message:err.message}}
   })
   await page.addInitScript(()=>{
     window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','relocate','notePaths'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
   })
   await page.goto('http://127.0.0.1:'+server.address().port)
   const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true})
   await button('替换笔记.md').click()
   const editor=page.locator('.ProseMirror')
   await editor.getByRole('heading',{name:'文内操作'}).waitFor()
   const bar=page.locator('#find-bar')
   const query=page.locator('#find-query')
   const replacement=bar.getByRole('textbox',{name:'替换为'})
   const feedback=bar.locator('.find-replace-feedback')
   async function open(q,value){
     await page.keyboard.press('Control+f')
     await query.fill(q)
     await button('替换',bar).click()
     await replacement.fill(value)
   }
   const close=async()=>{
     await page.keyboard.press('Escape')
     await bar.waitFor({state:'hidden'})
   }
   await editor.getByRole('heading',{name:'文内操作'}).click()
   await open('混合','深入')
   await button('替换当前',bar).click()
   await feedback.getByText(/跨过不同格式/).waitFor()
   assert.match(await editor.innerText(),/混合样式/)
   await close()
   await open('旧词','新词')
   await button('替换当前',bar).click()
   await editor.locator('strong').getByText('新词',{exact:true}).waitFor()
   assert.equal((await editor.innerText()).split('旧词').length-1,2)
   await close();await page.keyboard.press('Control+z')
   await editor.locator('strong').getByText('旧词',{exact:true}).waitFor()
   await open('旧词','新词')
   await button('全部替换',bar).click()
   await feedback.getByText('将替换当前笔记 3 处。',{exact:true}).waitFor()
   assert.equal((await editor.innerText()).split('旧词').length-1,3)
   if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'093-find-replace.png')})
   await button('确认替换全部',bar).click()
   await feedback.getByText('已替换 3 处。',{exact:true}).waitFor()
   assert.equal((await editor.innerText()).split('新词').length-1,3)
   await close();await page.keyboard.press('Control+z')
   await editor.locator('strong').getByText('旧词',{exact:true}).waitFor()
   assert.equal((await editor.innerText()).split('旧词').length-1,3)

   await page.locator('#split').click()
   const source=page.locator('#source-pane .cm-content')
   await source.waitFor();await source.focus()
   await open('旧词','$&代替')
   await button('全部替换',bar).click()
   await feedback.getByText('将替换当前笔记 3 处。',{exact:true}).waitFor()
   // Changing inputs invalidates the previous authorization.
   await replacement.fill('另一个')
   await button('全部替换',bar).click()
   assert.equal((await source.innerText()).split('旧词').length-1,3)
   await replacement.fill('$&代替')
   await button('全部替换',bar).click();await button('确认替换全部',bar).click()
   await feedback.getByText('已替换 3 处。',{exact:true}).waitFor()
   assert.equal((await source.innerText()).split('$&代替').length-1,3)
   assert.match(await source.innerText(),/\*\*\$&代替\*\*/)
   await close();await page.keyboard.press('Control+z')
   assert.equal((await source.innerText()).split('旧词').length-1,3)
   assert.equal(await fs.readFile(file,'utf8'),original)
   assert.equal(await fs.readFile(sibling,'utf8'),'# 不变\n\n旧词\n')
   assert.deepEqual(errors,[])
   console.log('PASS: literal find/replace, confirmation/count, visual marks and source undo, unrelated note unchanged.')
 }finally{
   await browser?.close()
   if(server.listening)await new Promise(r=>server.close(r))
   await fs.rm(temp,{recursive:true,force:true})
 }
})().catch(e=>{console.error(e);process.exitCode=1})
