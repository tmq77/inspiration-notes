const {showNoteTools}=require('./note-tools-test.cjs')
const assert=require('node:assert/strict')
const {readFile,mkdtemp,mkdir,writeFile,rm}=require('node:fs/promises')
const {Workspace}=require('../src/workspace.cjs')
const os=require('node:os')
const {createServer}=require('node:http')
const {join,resolve,sep,extname}=require('node:path')
const {chromium}=require('playwright')

const files=new Set(['note-link-peek.mjs','note-link-peek.css','document-blocks.mjs','markdown-comments.mjs','stable-anchors.mjs','note-navigation.mjs'])
const html=`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/note-link-peek.css">
<style>main{padding:60px 8px 20px;display:grid;gap:30px;justify-items:end}a{font-size:16px}</style>
<button id="start">前一个焦点</button><main>
<a id="exact" href="./plan.md#section-abcdef" aria-describedby="unchanged">看计划</a>
<a id="stale" href="./slow.md">慢笔记</a>
<a id="missing" href="./plan.md#section-deadbeef">失效标题</a>
<a id="web" href="https://example.com/a.md">网页</a>
</main><span id="unchanged" hidden>原有描述</span>
<script type="module">
import {mountNoteLinkPeek} from '/note-link-peek.mjs'
const note='# 标题\\n首段原文\\n\\n<a id="section-abcdef"></a>\\n\\n## 第二节\\n<img src="https://example.com/assets/u.png">\\n只读预览。'
window.current={projectId:'A',from:'main.md'}
window.calls=[]
const parked=new Promise(resolve=>window.release=resolve)
window.navigations=0
document.querySelector('#exact').addEventListener('click',event=>{event.preventDefault();window.navigations++})
window.peek=mountNoteLinkPeek({
  root:document.querySelector('main'),context:()=>window.current,delay:45,
  read:async(id,file)=>{window.calls.push([id,file]);if(file==='slow.md')await parked;return {text:note}},
  headings:()=>[{line:0,depth:1,label:'标题',slug:'标题'},{line:5,depth:2,label:'第二节',slug:'第二节',anchor:'section-abcdef'}]
})
</script>`

async function verifyApplication(browser,base,temp){
  const root=join(temp,'项目')
  await mkdir(join(root,'讨论'),{recursive:true})
  const source='# 写作台\n\n看一下[产品结论](./讨论/评审.md#section-bbbbbb)，不离开这篇。\n'
  await writeFile(join(root,'写作台.md'),source)
  await writeFile(join(root,'讨论','评审.md'),[
    '# 评审','## 结论','这是旧版，不应该出现。','<a id="section-bbbbbb"></a>',
    '## 结论','保留草稿和原始文件。','需要区分读写两种入口。','## 后续','不能出现在预览中。',''
  ].join('\n\n'))
  const ws=new Workspace(join(temp,'settings.json'))
  await ws.add(root)
  const page=await browser.newPage({viewport:{width:1200,height:760}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(7000)
  await page.exposeFunction('noteCall',async(method,args)=>{
    try{return {ok:true,value:await ws[method](...args)}}
    catch(e){return {ok:false,code:e.code,message:e.message}}
  })
  await page.addInitScript(()=>{
    window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths'].map(k=>[k,(...args)=>window.noteCall(k,args)]))
  })
  await page.goto(base+'/app/')
  await page.locator('#tree-files').getByRole('button',{name:'写作台.md',exact:true}).click()
  const tip=page.getByRole('tooltip')
  for(const container of ['.ProseMirror','#preview']){
    const link=page.locator(container).getByRole('link',{name:'产品结论'})
    await link.hover()
    await tip.getByText('结论',{exact:true}).waitFor()
    await tip.getByText(/保留草稿和原始文件/).waitFor()
    assert.doesNotMatch(await tip.innerText(),/旧版|不能出现在预览/)
    assert.equal(await page.locator('#doc-name').innerText(),'写作台.md')
    if(process.env.EVIDENCE_DIR)await page.screenshot({path:join(process.env.EVIDENCE_DIR,`095-link-peek-${container==='#preview'?'split':'visual'}.png`)})
    await page.mouse.move(3,3)
    await tip.waitFor({state:'hidden'})
    if(container==='.ProseMirror')await page.locator('#split').click()
  }
  await showNoteTools(page);await page.locator('#read-note').click()
  const reader=page.locator('dialog:has(.nr-paper)')
  await reader.locator('.nr-paper').getByRole('link',{name:'产品结论'}).hover()
  await reader.getByRole('tooltip').getByText(/保留草稿和原始文件/).waitFor()
  assert.equal(await reader.isVisible(),true)
  await page.keyboard.press('Escape')
  await reader.getByRole('tooltip').waitFor({state:'hidden'})
  assert.equal(await reader.isVisible(),true,'first Escape dismisses the tooltip, not the reader')
  await page.keyboard.press('Escape')
  await reader.waitFor({state:'hidden'})
  assert.equal(await readFile(join(root,'写作台.md'),'utf8'),source)
  assert.deepEqual(errors,[])
  await page.close()
  console.log('PASS: compiled app shows exact cross-note link preview in visual, split and reading modes without changing file or current note.')
}
async function main(){
  let browser,temp
  const dist=resolve(process.env.APP_DIST||'dist')
  const server=createServer(async(req,res)=>{
    if(req.url==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(html);return}
    if(dist&&req.url.startsWith('/app/')){
      const file=resolve(dist,req.url==='/app/'?'index.html':req.url.slice(5))
      if(!file.startsWith(dist+sep)){res.writeHead(404).end();return}
      try{
        const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript'}
        res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'}).end(await readFile(file))
      }catch{res.writeHead(404).end()}
      return
    }
    const name=req.url.slice(1)
    if(!files.has(name)){res.writeHead(404).end();return}
    res.writeHead(200,{'content-type':name.endsWith('.css')?'text/css':'text/javascript'})
      .end(await readFile(join(__dirname,'../src',name)))
  })
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:760,height:540}})
    page.setDefaultTimeout(3000)
    const external=[],errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.route('https://**/*',route=>{external.push(route.request().url());return route.abort()})
    await page.goto('http://127.0.0.1:'+server.address().port)
    const exact=page.locator('#exact'),tip=page.getByRole('tooltip')
    await exact.hover()
    await tip.getByText('第二节',{exact:true}).waitFor()
    assert.match(await tip.innerText(),/只读预览/)
    assert.equal(await tip.locator('img').count(),0)
    assert.equal((await tip.boundingBox()).x+(await tip.boundingBox()).width<=760,true)
    await tip.hover()
    await page.waitForTimeout(200)
    assert.equal(await tip.isVisible(),true,'pointer can move over the tooltip')
    await page.keyboard.press('Escape')
    await tip.waitFor({state:'hidden'})
    assert.equal(await exact.getAttribute('aria-describedby'),'unchanged')
    await page.mouse.move(1,1)
    await page.locator('#start').focus()
    await page.keyboard.press('Tab')
    await tip.getByText('第二节',{exact:true}).waitFor()
    await page.keyboard.press('Escape')
    await tip.waitFor({state:'hidden'})
    assert.equal(await exact.evaluate(a=>a===document.activeElement),true)
    await exact.click()
    assert.equal(await page.evaluate(()=>window.navigations),1)
    await page.locator("#start").focus()
    await page.locator('#stale').hover()
    await page.waitForFunction(()=>window.calls.some(([,file])=>file==='slow.md'))
    await page.evaluate(()=>{window.current={projectId:'B',from:'other.md'};window.release()})
    await page.waitForTimeout(100)
    assert.equal(await tip.isVisible(),false,'delayed old project result never surfaces')
    await page.locator('#missing').hover()
    await tip.getByText('未找到链接指向的标题。',{exact:true}).waitFor()
    await page.locator('#missing').evaluate(el=>el.remove())
    await tip.waitFor({state:'hidden'})
    await page.mouse.move(1,1)
    await tip.waitFor({state:"hidden"})
    await page.locator('#web').hover()
    await tip.waitFor({state:'hidden'})
    assert.equal(await page.evaluate(()=>window.calls.some(([,file])=>file.includes('example'))),false)
    assert.deepEqual(external,[])
    assert.deepEqual(errors,[])
    console.log('PASS: local link peek uses exact heading, plain text, pointer and keyboard, Escape, and cancellation on stale context.')
    if(dist){
      temp=await mkdtemp(join(os.tmpdir(),'note-peek-app-'))
      await verifyApplication(browser,'http://127.0.0.1:'+server.address().port,temp)
    }
  }finally{await browser?.close();server.close();if(temp)await rm(temp,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
