const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerProjectTransfer}=require('../src/project-transfer-ipc.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-transfer-ui-'))
  const dist=path.join(__dirname,'../dist')
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const type={'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(file)]
      if(type)res.setHeader('Content-Type',type)
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(tmp,'工作笔记'),personal=path.join(tmp,'个人手账'),destination=path.join(tmp,'新电脑')
    const zip=path.join(tmp,'项目迁移示例.zip'),rootNotes='# 周计划\n\n本地笔记。\n'
    await Promise.all([fs.mkdir(root),fs.mkdir(personal),fs.mkdir(path.join(destination,'工作笔记'),{recursive:true})])
    await fs.writeFile(path.join(destination,'工作笔记','不能覆盖.txt'),'现有文件')
    await fs.writeFile(path.join(root,'周计划.md'),rootNotes)
    await fs.writeFile(path.join(personal,'日记.md'),'# 明日计划\n')
    await fs.mkdir(path.join(personal,'.inspiration','templates'),{recursive:true})
    await fs.writeFile(path.join(personal,'.inspiration','templates','每日模板.md'),'# 每日模板\n')
    const workspace=new Workspace(path.join(tmp,'settings.json'))
    const projects=await workspace.addMany([root,personal])
    const handlers=new Map()
    registerProjectTransfer((name,fn)=>handlers.set(name,fn),{
      workspace,pickArchive:async()=>zip,pickDestination:async()=>destination,saveArchive:async()=>zip
    })
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1250,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(12000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{return {ok:true,value:await (handlers.has(method)?handlers.get(method)(...args):workspace[method](...args))}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','relocate','notePaths','transferExport','transferInspect','transferImport'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const screenshot=async name=>{if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,name),animations:'disabled'})}
    const projectPicker=page.locator('#project')
    await page.locator('#tree-files').getByRole('button',{name:'周计划.md',exact:true}).click()
    await page.locator('#editor .ProseMirror').getByText('本地笔记。',{exact:true}).click()
    await page.keyboard.insertText('未保存内容')
    await page.locator('#status[data-dirty=true]').waitFor()
    await projectPicker.click()
    await page.getByRole('button',{name:'导出项目…',exact:true}).click()
    const exportDialog=page.getByRole('dialog',{name:'导出项目'})
    assert.equal(await exportDialog.getByRole('checkbox',{name:/工作笔记/}).isChecked(),true)
    await exportDialog.getByRole('checkbox',{name:/个人手账/}).check()
    await exportDialog.getByText(/2 个项目已选。1 个项目有未保存改动/).waitFor()
    await screenshot('090-project-export.png')
    await exportDialog.getByRole('button',{name:'按已保存版本导出'}).click()
    await exportDialog.getByText(/已导出 项目迁移示例.zip，共 2 个项目/).waitFor()
    await exportDialog.getByRole('button',{name:'关闭'}).click()
    assert.equal(await fs.readFile(path.join(root,'周计划.md'),'utf8'),rootNotes)
    assert.equal(await page.locator('#status[data-dirty=true]').count(),1)
    await projectPicker.click()
    await page.getByRole('button',{name:'导入项目…',exact:true}).click()
    const importDialog=page.getByRole('dialog',{name:'导入项目'})
    await importDialog.getByRole('button',{name:'选择 ZIP 和迁入位置'}).click()
    await importDialog.getByText('工作笔记 → 工作笔记 (2)',{exact:true}).waitFor()
    await importDialog.getByText('个人手账',{exact:true}).waitFor()
    assert.deepEqual(await fs.readdir(destination),['工作笔记'])
    assert.equal(workspace.projects().length,projects.length)
    await screenshot('090-project-import.png')
    await importDialog.getByRole('button',{name:'确认导入'}).click()
    await importDialog.getByText('已导入 2 个项目。',{exact:true}).waitFor()
    await importDialog.getByRole('button',{name:'关闭'}).click()
    await projectPicker.click()
    await page.locator('#project-list').getByRole('button',{name:/工作笔记 \(2\)/}).waitFor()
    assert.equal(await fs.readFile(path.join(destination,'工作笔记','不能覆盖.txt'),'utf8'),'现有文件')
    assert.equal(await fs.readFile(path.join(destination,'工作笔记 (2)','周计划.md'),'utf8'),rootNotes)
    assert.equal(await fs.readFile(path.join(destination,'个人手账','.inspiration','templates','每日模板.md'),'utf8'),'# 每日模板\n')
    assert.deepEqual(errors,[])
    console.log('PASS: multi-project ZIP export, disk-only draft warning, import preview, no overwrite and registered projects.')
  }finally{
    if(browser)await browser.close()
    await new Promise(r=>server.close(r))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(err=>{console.error(err);process.exitCode=1})
