const {chromium}=require('playwright'),{createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os'),assert=require('node:assert/strict')
const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
;(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-global-caret-')),root=path.join(tmp,'模拟空间')
 const server=createServer(async(req,res)=>{const f=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
   if(!f.startsWith(dist+path.sep))return res.writeHead(404).end()
   try{res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(f)]||'application/octet-stream');res.end(await fs.readFile(f))}
   catch{res.writeHead(404).end()}
 })
 let browser
 try{
   await fs.mkdir(root)
   const file=path.join(root,'灵感练习.md')
   const note='# 练习一下\n\n写下今天的灵感。\n\n> [!WARNING]\n> \n\n```js\nconst spark = 1\n```\n'
   await fs.writeFile(file,note)
   const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(root)
   await new Promise(r=>server.listen(0,'127.0.0.1',r))
   browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
   const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'reduce'}),errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.exposeFunction('backend',async(method,args)=>{
     try{const value=await ws[method](...args);return {ok:true,value:method==='projects'&&process.env.CARET_SCREENSHOTS?value.map(p=>({...p,name:'手账示例',root:'D:/Notes/手账示例'})):value}}catch(e){return {ok:false,code:e.code,message:e.message}}
   })
   await page.addInitScript(()=>{
     localStorage.setItem('inspiration.theme.v1',JSON.stringify({version:1,style:'soft',id:'mist',seed:'#42668D'}))
     window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','templateList','templateRead','templateSave'].map(k=>[k,(...args)=>window.backend(k,args)]))
   })
   const url='http://127.0.0.1:'+server.address().port
   await page.goto(url)
   await page.getByRole('button',{name:'灵感练习.md',exact:true}).click()



   const visual=page.locator('#editor .ProseMirror')
   const outline=page.locator('#settings-open')
   const getStyle=loc=>loc.evaluate(el=>{
     const css=getComputedStyle(el)
     return {radius:css.borderTopLeftRadius,width:css.borderLeftWidth,color:css.borderLeftColor,caret:css.caretColor}
   })
   const defaultInput=page.locator('#tree-filter-query')
   await defaultInput.fill('灵感')
   assert.equal(await defaultInput.inputValue(),'灵感')
   const native=await getStyle(defaultInput)
   assert.notEqual(native.caret,'rgba(0, 0, 0, 0)','normal fields keep a visible native caret')
   await defaultInput.fill('')
   await visual.getByText('写下今天的灵感。',{exact:true}).click()
   const visualCaret=visual.locator('.prosemirror-virtual-cursor').first()
   await visualCaret.waitFor({state:'visible'})
   const voice=await getStyle(visualCaret)
   assert.deepEqual([voice.width,voice.radius],['3px','2px'])
   assert.equal(voice.color,native.caret,'native fields and editor share the same theme color')
   await outline.click()
   const hex=page.locator('#theme-hex')
   await hex.focus()
   assert.equal((await getStyle(hex)).caret,native.caret,'dialog text field uses the same theme')
   await hex.fill('#99623B')
   assert.notEqual((await getStyle(hex)).caret,native.caret,'the native caret follows the live theme')
   const editedTheme=(await getStyle(hex)).caret
   await page.locator('#settings').getByRole('button',{name:'模板',exact:true}).click()
   await page.getByRole('button',{name:'新建空白模板',exact:true}).click()
   const textarea=page.getByLabel('模板 Markdown',{exact:true})
   await textarea.focus()
   assert.equal((await getStyle(textarea)).caret,editedTheme,'template textarea uses the same theme')
   await page.getByRole('button',{name:'放弃修改',exact:true}).click()
   await page.getByRole('button',{name:'关闭设置',exact:true}).click()
   const embedded=visual.locator('.milkdown-code-block .cm-editor')
   await embedded.locator('.cm-content').click()
   const code=embedded.locator('.cm-cursor-primary')
   await code.waitFor({state:'visible'})
   assert.deepEqual(await getStyle(code).then(({width,radius,color})=>({width,radius,color})),{width:voice.width,radius:voice.radius,color:voice.color})
   const shot=process.env.CARET_SCREENSHOTS
   if(shot){
     const warning=visual.locator('[data-note-callout="warning"] .callout-body p')
     await warning.click({position:{x:6,y:8}})
     await page.mouse.move(22,26)
     await page.screenshot({path:shot+'-visual.png',animations:'disabled'})
   }
   await page.locator('#split').click()
   const source=page.locator('#editor .pane.source .cm-editor'),sourceCaret=source.locator('.cm-cursor-primary')
   const checkSource=async()=>{
     await source.locator('.cm-content').click()
     await sourceCaret.waitFor({state:'visible'})
     assert.deepEqual(await getStyle(sourceCaret).then(({width,radius,color})=>({width,radius,color})),{width:voice.width,radius:voice.radius,color:voice.color})
     assert.equal(await source.locator('.cm-cursorLayer').evaluate(el=>getComputedStyle(el).animationName),'none')
   }
   await checkSource()
   await page.getByRole('button',{name:'源码模式',exact:true}).click()
   await checkSource()
   if(shot)await page.screenshot({path:shot+'-source.png',animations:'disabled'})
   await page.locator('#editor').evaluate(el=>el.dataset.projectPaper='dark')
   const projectColor=(await getStyle(sourceCaret)).color
   assert.notEqual(projectColor,voice.color,'dark project paper supplies its own light caret')
   assert.equal((await getStyle(defaultInput)).caret,native.caret,'project paper does not recolor app chrome')
   await page.emulateMedia({forcedColors:'active'})
   assert.equal((await getStyle(sourceCaret)).color,(await getStyle(defaultInput)).caret,'forced colors use system ink')
   await page.emulateMedia({forcedColors:'none'})
   await source.locator('.cm-content').press('Control+Home')
   await page.keyboard.insertText('开头')
   assert.match(await source.locator('.cm-content').textContent(),/^开头#/)
   await page.keyboard.press('Control+z')
   assert.match(await source.locator('.cm-content').textContent(),/^#/)
   assert.deepEqual(errors,[])
   assert.equal(await fs.readFile(file,'utf8'),note)
   console.log('PASS: visual Markdown, embedded code, split/source-only and native form carets share the theme; typing and undo unchanged')
 }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
