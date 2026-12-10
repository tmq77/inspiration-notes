const {attachNativeTools,invokeNativeTool}=require('./native-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerNoteIntake}=require('../src/note-intake.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-intake-ui-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
      const data=await fs.readFile(file)
      res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream')
      res.end(data)
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(temp,'生活手账'),source=path.join(temp,'散落笔记')
    await fs.mkdir(root);await fs.mkdir(source)
    const received=path.join(root,'收件箱')
    await fs.mkdir(received)
    const keep=path.join(received,'旅行手记.md')
    await fs.writeFile(keep,'# 旧旅行记录')
    const one=path.join(source,'旅行手记.md'),two=path.join(source,'读书片段.md')
    const text='# 山间散步\n\n![树影](assets/树影.png)\n'
    await fs.writeFile(one,text);await fs.writeFile(two,'# 读书时记下的一句\n')
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/m0kAAAAASUVORK5CYII=','base64')
    await fs.mkdir(path.join(source,'assets'));await fs.writeFile(path.join(source,'assets','树影.png'),png)
    const ws=new Workspace(path.join(temp,'settings.json'))
    await ws.add(root)
    const actions={}
    const {grant}=registerNoteIntake((k,v)=>actions[k]=v,{workspace:ws,pickSources:kind=>kind==='files'?[one,two]:[source]})
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1240,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(9000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('intakeSmoke',async(name,args)=>{
      try{return {ok:true,value:await (actions[name]?actions[name](...args):ws[name](...args))}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','open','list','read','save','image','mkdir','create','relocate',
        'intakePick','intakeInspect','intakeCommit'].map(k=>[k,(...args)=>window.intakeSmoke(k,args)]))
      window.notes.onDocumentDrop=fn=>{window.testIntakeDrop=fn}
      window.notes.dirty=()=>{}
      window.notes.onCloseCheck=()=>{}
    })
    await attachNativeTools(page)
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#project-name').getByText('生活手账',{exact:true}).waitFor()
    await invokeNativeTool(page,'batch-intake')
    const modal=page.getByRole('dialog',{name:'批量收录'})
    await modal.getByRole('button',{name:'更改目录',exact:true}).click()
    await modal.getByRole('button',{name:'收件箱',exact:true}).click()
    await modal.locator('.intake-path').getByText('生活手账 / 收件箱',{exact:true}).waitFor()
    await modal.getByRole('button',{name:'选择 Markdown…',exact:true}).click()
    await modal.getByText('可收录 1 篇，跳过 1 篇。确认前不会写入。',{exact:true}).waitFor()
    assert.deepEqual(await fs.readdir(received),['旅行手记.md'])
    await modal.getByRole('button',{name:'另存名称',exact:true}).click()
    await modal.getByText('→ 收件箱/旅行手记 (2).md',{exact:true}).waitFor()
    if(process.env.INTAKE_SCREENSHOT)await page.screenshot({path:process.env.INTAKE_SCREENSHOT})
    await modal.getByRole('button',{name:'确认收录',exact:true}).click()
    await modal.getByRole('heading',{name:'已收录 2 篇，跳过 0 篇'}).waitFor()
    assert.equal(await fs.readFile(keep,'utf8'),'# 旧旅行记录')
    assert.equal(await fs.readFile(one,'utf8'),text)
    assert.equal(await fs.readFile(path.join(received,'旅行手记 (2).md'),'utf8'),text)
    assert.deepEqual(await fs.readFile(path.join(received,'assets','树影.png')),png)
    assert.equal(await fs.readFile(path.join(received,'读书片段.md'),'utf8'),'# 读书时记下的一句\n')
    await modal.getByRole('button',{name:'收件箱/旅行手记 (2).md',exact:true}).click()
    await page.locator('.ProseMirror h1').getByText('山间散步',{exact:true}).waitFor()
    const drop=grant([one,two])
    await page.evaluate(value=>window.testIntakeDrop({ok:true,value:{kind:'intake',grant:value}}),drop)
    await modal.waitFor()
    await modal.getByRole('list',{name:'收录预览'}).waitFor()
    await modal.getByRole('button',{name:'取消',exact:true}).click()
    assert.deepEqual(errors,[])
    console.log('PASS: batch intake chooser and trusted drop callback, directory browse, preview without writes, conflict rename, referenced asset bytes, source preservation and open result.')
  }finally{
    await browser?.close();server.close()
    await fs.rm(temp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
