const {showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const assert=require('node:assert/strict')
const {Workspace}=require('../src/workspace.cjs')

;(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'rich-paste-'))
 const dist=process.env.APP_DIST??path.resolve(__dirname,'../dist')
 const server=createServer(async(req,res)=>{
  const asset=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
  if(!asset.startsWith(dist+path.sep))return res.writeHead(404).end()
  try{const data=await fs.readFile(asset);res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(asset)]||'application/octet-stream'}).end(data)}
  catch{res.writeHead(404).end()}
 })
 let browser
 try{
  const project=path.join(tmp,'测试');await fs.mkdir(project)
  await fs.writeFile(path.join(project,'普通.md'),'# 粘贴测试\n\n保留原文。\n')
  const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(project)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
  const page=await browser.newPage({viewport:{width:1200,height:780},reducedMotion:'reduce'})
  page.setDefaultTimeout(9000)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()))
  await page.exposeFunction('notesSmoke',async(method,args)=>{
   try{return {ok:true,value:await ws[method](...args)}}
   catch(e){return {ok:false,code:e.code,message:e.message}}
  })
  await page.addInitScript(()=>{window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','notePaths'].map(k=>[k,(...a)=>window.notesSmoke(k,a)]))})
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.locator('#tree-files').getByRole('button',{name:'普通.md',exact:true}).click()
  const pm=page.locator('#editor .ProseMirror').first()
  const rich='<div><h2>网页标题</h2><p>普通 <b>粗体</b>，<em>斜体</em>，<span style="font-weight: 700; color: red">Word 样式</span>。</p><ul><li>步骤甲<ul><li>子项</li></ul></li><li>步骤乙</li></ul><p><a href="https://example.test/a(b)">参考网址</a></p><table><tr><th>列一</th><th>列二</th></tr><tr><td>A | B</td><td>确认</td></tr></table><img src="https://images.example.invalid/never.png" alt="不自动读取图片"><iframe src="https://frame.example.invalid/never.html"></iframe></div>'
  async function paste(target,html,plain){
   await target.evaluate((el,{html,plain})=>{
    const clipboardData=new DataTransfer()
    if(html)clipboardData.setData('text/html',html)
    if(plain)clipboardData.setData('text/plain',plain)
    el.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true,composed:true}))
   },{html,plain})
  }
  await pm.getByText('保留原文。',{exact:true}).click()
  await page.keyboard.press('End')
  await paste(pm,rich,'网页标题\n无法使用 HTML 时保留的纯文本')
  await pm.getByRole('heading',{name:'网页标题'}).waitFor()
  await pm.locator('strong').getByText('粗体',{exact:true}).waitFor()
  await pm.locator('strong').getByText('Word 样式',{exact:true}).waitFor()
  await pm.locator('ul ul li').getByText('子项',{exact:true}).waitFor()
  await pm.locator('table').getByText('A | B',{exact:true}).waitFor()
  const href=await pm.getByRole('link',{name:'参考网址'}).getAttribute('href');assert.equal(decodeURIComponent(href),'https://example.test/a(b)')
  assert.equal(await pm.locator('img').count(),0)
  await showNoteTools(page);await page.getByRole('button',{name:'保存',exact:true}).click()
  await page.getByText('✓ 已保存',{exact:true}).waitFor()
  const saved=await fs.readFile(path.join(project,'普通.md'),'utf8')
  assert.match(saved,/^## 网页标题/m);assert.match(saved,/\*\*粗体\*\*/);assert.match(saved,/A \\\| B/);assert.doesNotMatch(saved,/<div|style=|never.png/)
  await page.locator('#split').click()
  const editor=page.locator('#source-pane .cm-content')
  await editor.focus();await page.keyboard.press('Control+End')
  await paste(editor,'<div><h3>源码粘贴</h3><p>一段 <strong>粗文字</strong></p></div>','源码粘贴，粗文字')
  await page.locator('#preview').getByRole('heading',{name:'源码粘贴'}).waitFor()
  await page.keyboard.press('End')
  await paste(editor,'<div><span style="font-family:monospace">纯源码</span></div>','\n\n**纯源码**\n')
  await page.locator('#preview strong').getByText('纯源码',{exact:true}).waitFor()
  await showNoteTools(page);await page.getByRole('button',{name:'保存',exact:true}).click()
  await page.getByText('✓ 已保存',{exact:true}).waitFor()
  const source=await fs.readFile(path.join(project,'普通.md'),'utf8')
  assert.match(source,/^### 源码粘贴/m);assert.match(source,/\*\*纯源码\*\*/)
  assert.deepEqual(errors,[]);assert.equal(requests.some(u=>/https:\/\/(?:images|frame)\.example\.invalid/.test(u)),false)
  console.log('PASS: ordinary rich paste stores Markdown in both editors; plain Markdown unchanged, external image inert.')
 }finally{await browser?.close();if(server.listening)await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
