const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict');

(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-ui-'))
 const dist=path.join(__dirname,'../dist')
 const server=createServer(async(req,res)=>{
   const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
   if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
   try{
     const types={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
     const b=await fs.readFile(file);res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(b)
   }catch{res.writeHead(404).end()}
 })
 let browser
 try{
   const roots=[path.join(tmp,'notes'),path.join(tmp,'ideas')]
   for(const r of roots)await fs.mkdir(r)
   const first=path.join(roots[0],'现有.md')
   const source='# 测试笔记\n\n**重要**，保留原样。\n\n- [x] 原有事项\n'
   await fs.writeFile(first,source)
   await fs.writeFile(path.join(roots[0],'特殊.md'),'---\nfoo: bar\n---\n\n# 特殊\n')
   const ws=new Workspace(path.join(tmp,'settings.json'))
   await ws.add(roots[0])
   await new Promise(r=>server.listen(0,'127.0.0.1',r))
   browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
   const page=await browser.newPage({viewport:{width:1250,height:800}})
   page.setDefaultTimeout(9000)
   const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message))
   await page.exposeFunction('notesSmoke',async(method,args)=>{
     try{return {ok:true,value:method==='open'?await ws.add(roots[1]):await ws[method](...args)}}
     catch(e){return {ok:false,code:e.code,message:e.message}}
   })
   await page.addInitScript(()=>{
     window.notes=Object.fromEntries(['projects','open','list','mkdir','create','read','save','image'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
     window.notes.dirty=()=>{}
   })
   await page.goto('http://127.0.0.1:'+server.address().port)
   await page.getByRole('button',{name:/现有\.md/}).click()
   await page.locator('.milkdown .ProseMirror').waitFor()
   assert.equal(await page.locator('#doc-name').textContent(),'现有.md')
   assert.equal(await page.locator('#crumb').textContent(),'notes')
   assert.equal(await page.locator('#tree [aria-current="true"]').count(),1)
   assert.equal(await page.locator('.paneTitle').count(),0)
   await page.setViewportSize({width:760,height:540})
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   assert(await page.locator('#save').evaluate(b=>b.getBoundingClientRect().right<=innerWidth))
   await page.setViewportSize({width:1250,height:800})
   await page.locator('#split').click()
   await page.locator('.cm-content').waitFor()
   assert.equal(await fs.readFile(first,'utf8'),source)
   assert.match(await page.locator('#status').textContent(),/已保存/)
   await page.locator('#visual').click()
   await page.locator('.milkdown .ProseMirror').waitFor()
   const h=page.locator('.ProseMirror h1')
   await h.click();await page.keyboard.press('End');await page.keyboard.insertText(' 更新')
   await page.getByText('● 未保存',{exact:true}).waitFor()
   await page.locator('#split').click()
   await page.locator('.cm-content').waitFor()
   assert.match(await page.locator('#preview h1').textContent(),/更新/)
   assert.deepEqual(await page.locator('.paneTitle').allTextContents(),['Markdown 原文','实时预览'])
   assert.equal(await page.locator('#preview .preview-task').count(),1)
   await page.keyboard.press('Control+s')
   await page.getByText('✓ 已保存',{exact:true}).waitFor()
   assert.match(await fs.readFile(first,'utf8'),/# 测试笔记 更新/)
   await page.locator('#folder').click();await page.locator('#field').fill('随手记');await page.locator('#confirm').click()
   await page.locator('#note').click();await page.locator('#field').fill('今天');await page.locator('#confirm').click()
   await page.locator('#doc-name').getByText('今天.md',{exact:true}).waitFor()
   await page.locator('#modal').waitFor({state:'hidden'})
   await page.locator('.cm-content').fill('# 新的一页')
   await page.locator('#preview h1').getByText('新的一页').waitFor()
   await fs.writeFile(path.join(roots[0],'随手记','今天.md'),'外部版本')
   await page.locator('#save').click()
   await page.getByText('原文件已变更',{exact:true}).waitFor()
   assert.equal(await fs.readFile(path.join(roots[0],'随手记','今天.md'),'utf8'),'外部版本')
   await page.getByRole('button',{name:'另存为副本'}).click();await page.locator('#confirm').click()
   await page.locator('#doc-name').getByText(/今天-副本/).waitFor()
   assert.equal(await fs.readFile(path.join(roots[0],'随手记','今天-副本.md'),'utf8'),'# 新的一页')
   await page.getByRole('button',{name:/特殊\.md/}).click()
   await page.locator('#visual').click()
   await page.getByRole('button',{name:'切到双栏'}).waitFor()
   await page.locator('#open').click()
   await page.locator('#project').getByText('ideas',{exact:true}).waitFor()
   assert.equal(await page.getByRole('button',{name:/现有\.md/}).count(),0)
   await page.getByRole('heading',{name:'打开或新建笔记'}).waitFor()
   assert.deepEqual(pageErrors,[])
   console.log('PASS: built renderer, original file, both editors, real save, conflict copy, source fallback, project isolation.')
 }finally{await browser?.close();server.close();await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
