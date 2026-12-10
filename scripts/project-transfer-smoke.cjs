const {showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerProjectTransfer}=require('../src/project-transfer-ipc.cjs')
const {registerCitationActions}=require('../src/citations-ipc.cjs')
const {registerExportActions}=require('../src/export-actions.cjs')
const {registerProjectAppearance}=require('../src/project-appearance.cjs')
const {registerPortableBookmarks}=require('../src/portable-bookmarks.cjs')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-transfer-ui-'))
  const dist=path.resolve(process.env.DIST_PATH||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const type={'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(file)]
      if(type)res.setHeader('Content-Type',type)
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser,releaseRegistry
  try{
    const root=path.join(tmp,'工作笔记'),personal=path.join(tmp,'个人手账'),destination=path.join(tmp,'新电脑')
    const zip=path.join(tmp,'项目迁移示例.zip'),rootNotes='# 周计划\n\n本地笔记。\n'
    await Promise.all([fs.mkdir(root),fs.mkdir(personal),fs.mkdir(path.join(destination,'工作笔记'),{recursive:true})])
    await fs.writeFile(path.join(destination,'工作笔记','不能覆盖.txt'),'现有文件')
    await fs.writeFile(path.join(root,'周计划.md'),rootNotes)
    const workBib='@article{shared,title={First Project Paper},author={First Author},year={2024},journal={First Journal},volume={8},number={2},pages={101--109}}\n'
    const personalBib='@article{shared,title={Second Project Paper},author={Second Author},date={2025-03-07},journaltitle={Second Journal},volume={9},pages={40--44}}\n'
    const reading='# 明日计划\n\n本项目文献 [@shared]。\n'
    await fs.writeFile(path.join(personal,'日记.md'),reading)
    await fs.writeFile(path.join(root,'文献.md'),reading+'\n[打开验收](./目标.md#验收)\n\n![照片](照片.png)\n')
    await fs.writeFile(path.join(root,'目标.md'),'# 验收\n\n验收标记：工作笔记。\n')
    await fs.writeFile(path.join(root,'照片.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aiaoAAAAASUVORK5CYII=','base64'))
    await fs.mkdir(path.join(root,'.inspiration'))
    await fs.writeFile(path.join(root,'.inspiration','references.bib'),workBib)
    await fs.symlink(destination,path.join(root,'跳过此链接'),'junction')
    await fs.mkdir(path.join(personal,'.inspiration','templates'),{recursive:true})
    await fs.writeFile(path.join(personal,'.inspiration','templates','每日模板.md'),'# 每日模板\n')
    await fs.writeFile(path.join(personal,'.inspiration','references.bib'),personalBib)
    const workspace=new Workspace(path.join(tmp,'settings.json'))
    const projects=await workspace.addMany([root,personal])
    const handlers=new Map(),register=(name,fn)=>handlers.set(name,fn)
    let revealed=null,exportNumber=0
    const registered=workspace.addMany.bind(workspace)
    const waitRegistry=new Promise(r=>{releaseRegistry=r})
    workspace.addMany=async(...args)=>{await waitRegistry;return registered(...args)}
    registerProjectTransfer(register,{
      workspace,pickArchive:async()=>zip,pickDestination:async()=>destination,saveArchive:async()=>zip,
      revealArchive:absolute=>{revealed=absolute}
    })
    registerCitationActions(register,{workspace})
    registerProjectAppearance(register,{workspace})
    registerPortableBookmarks(register,{workspace})
    registerExportActions(register,{
      choose:async options=>path.join(tmp,'导出-'+(++exportNumber)+'.'+options.filters[0].extensions[0]),
      printPdf:async html=>{
        const target=await browser.newPage()
        try{await target.setContent(html);return await target.pdf({format:'A4',printBackground:true})}
        finally{await target.close()}
      }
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
    const {bookmarkAnchor}=await import('../src/in-note-bookmarks-model.mjs')
    const otherAnchor=bookmarkAnchor(reading,reading.indexOf('本项目文献'))
    await page.addInitScript(({firstId,secondId,anchor})=>{
      localStorage.setItem('inspiration.project-identities.v1',JSON.stringify([
        [firstId,{color:'#346A9C',glyph:'book',pins:['周计划.md']}],
        [secondId,{color:'#A44F67',glyph:'spark',pins:['日记.md']}]]))
      localStorage.setItem('inspiration-notes:in-note-bookmarks:v1',JSON.stringify([
        {project:secondId,file:'日记.md',marks:[{id:'legacy-import-test',kind:'split',name:'文献入口',anchor}]}]))
      window.notes=Object.fromEntries(['projectAppearanceRead','projectAppearanceWrite','bookmarkRead','bookmarkWrite','projects','list','mkdir','create','read','save','image','relocate','notePaths','transferExport','transferInspect','transferImport','transferProgress','transferReveal','citationList','exportDocument'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
    },{firstId:projects[0].id,secondId:projects[1].id,anchor:otherAnchor})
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
    await exportDialog.getByText(/已跳过 1 项/).click()
    await exportDialog.getByText('工作笔记/跳过此链接',{exact:true}).waitFor()
    assert.equal(await exportDialog.locator('.transfer-progress li[data-state=complete]').count(),4)
    await exportDialog.getByRole('button',{name:'打开 ZIP 所在位置'}).click()
    assert.equal(revealed,await fs.realpath(zip))
    await screenshot('091-transfer-export-result.png')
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
    await importDialog.getByText('登记',{exact:true}).and(importDialog.locator('[aria-current=step]')).waitFor()
    await screenshot('091-transfer-register.png')
    releaseRegistry()
    await importDialog.getByText('已导入 2 个项目。',{exact:true}).waitFor()
    await screenshot('091-transfer-import-result.png')
    await importDialog.getByRole('button',{name:'打开项目：工作笔记 (2)',exact:true}).click()
    // A dirty source project still goes through the normal project-switch guard.
    await page.getByRole('button',{name:'保留草稿并切换',exact:true}).click()
    await page.locator('#tree-files').getByRole('button',{name:'文献.md',exact:true}).click()
    const preview=page.locator('#preview')
    await preview.locator('.note-bibliography').getByText(/First Project Paper.*First Journal/).waitFor()
    assert.equal(await preview.getByText(/Second Project Paper/).count(),0)
    await preview.locator('img').waitFor()
    await page.waitForFunction(()=>document.querySelector('#preview img')?.naturalWidth>0)
    const exportNote=async(format,i,rx,forbidden)=>{
      await showNoteTools(page);await page.getByRole('button',{name:'导出笔记',exact:true}).click()
      await page.getByRole('button',{name:new RegExp('导出 '+format)}).click()
      await page.getByText(new RegExp('已导出 导出-'+i)).waitFor()
      const file=path.join(tmp,'导出-'+i+'.'+format.toLowerCase())
      const contents=format==='PDF'?execFileSync('pdftotext',[file,'-'],{encoding:'utf8'}):await fs.readFile(file,'utf8')
      assert.match(contents,rx);assert.doesNotMatch(contents,forbidden)
    }
    await exportNote('HTML',1,/First Project Paper/,/Second Project Paper/)
    await exportNote('PDF',2,/First Project Paper/,/Second Project Paper/)
    await preview.getByRole('link',{name:'打开验收'}).click()
    await page.getByText('验收标记：工作笔记。',{exact:true}).waitFor()
    await projectPicker.click()
    await page.locator('#project-list').getByRole('button',{name:/个人手账/}).filter({hasText:path.join(destination,'个人手账')}).click()
    await page.locator('#tree-files').getByRole('button',{name:'日记.md',exact:true}).click()
    await preview.locator('.note-bibliography').getByText(/Second Project Paper/).waitFor()
    assert.equal(await preview.getByText(/First Project Paper/).count(),0)
    await exportNote('HTML',3,/Second Project Paper/,/First Project Paper/)
    await exportNote('PDF',4,/Second Project Paper/,/First Project Paper/)
    assert.equal(await fs.readFile(path.join(destination,'工作笔记','不能覆盖.txt'),'utf8'),'现有文件')
    assert.equal(await fs.readFile(path.join(destination,'工作笔记 (2)','周计划.md'),'utf8'),rootNotes)
    assert.equal(await fs.readFile(path.join(destination,'个人手账','.inspiration','templates','每日模板.md'),'utf8'),'# 每日模板\n')
    assert.equal(await fs.readFile(path.join(destination,'工作笔记 (2)','.inspiration','references.bib'),'utf8'),workBib)
    assert.equal(await fs.readFile(path.join(destination,'个人手账','.inspiration','references.bib'),'utf8'),personalBib)
    const importedBook=JSON.parse(await fs.readFile(path.join(destination,'个人手账','assets','日记.md.bookmarks.json'),'utf8'))
    const importedAppearance=JSON.parse(await fs.readFile(path.join(destination,'个人手账','.inspiration','project.json'),'utf8'))
    assert.equal(importedBook.marks[0].name,'文献入口')
    assert.deepEqual(importedAppearance.pins,['日记.md'])
    assert.equal(importedAppearance.color,'#A44F67')
    assert.equal(await page.evaluate(()=>localStorage.getItem('inspiration-notes:in-note-bookmarks:v1')),'[]')
    assert.deepEqual(errors,[])
    console.log('PASS: staged ZIP migration, safe reveal, collision no-overwrite, direct opening, isolated references and HTML/PDF from both imported projects.')
  }finally{
    releaseRegistry?.()
    if(browser)await browser.close()
    await new Promise(r=>server.close(r))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(err=>{console.error(err);process.exitCode=1})
