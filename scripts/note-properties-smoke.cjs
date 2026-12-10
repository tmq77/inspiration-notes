const {attachNativeTools,invokeNativeTool}=require('./native-tools-test.cjs')
const {showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerNoteProperties}=require('../src/note-properties.cjs')
const {registerNoteTagActions}=require('../src/note-tags-ipc.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-properties-ui-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.ttf':'font/ttf'}
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{res.setHeader('Content-Type',mime[path.extname(file)]??'application/octet-stream');res.end(await fs.readFile(file))}
    catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(temp,'演示项目');await fs.mkdir(root)
    const note=path.join(root,'记录.md')
    const before='\ufeff---\r\npriority: 2 # 保留原注\nstatus: 草稿\r\ntags: [初稿]\n---\r\n# 记录\r\n原正文\n'
    await fs.writeFile(note,before)
    const ws=new Workspace(path.join(temp,'workspace.json'))
    await ws.add(root)
    const handlers={}
    for(const register of [registerNoteProperties,registerNoteTagActions])register((name,fn)=>handlers[name]=fn,{workspace:ws})
    const methods={notePropertiesRead:'note-properties:read',notePropertiesWrite:'note-properties:write'}
    const keys=['projects','list','read','save','image','relocate','notePaths','noteTagHeads',...Object.keys(methods)]
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1200,height:760}})
    const errors=[];page.on('pageerror',err=>errors.push(err.message))
    const writes=[]
    await page.exposeFunction('notesSmoke',async(key,args)=>{
      const method=methods[key]??key
      if(key==='notePropertiesWrite')writes.push(args)
      try{return {ok:true,value:await (handlers[method]??ws[method].bind(ws))(...args)}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(list=>{
      window.notes=Object.fromEntries(list.map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=()=>{}
    },keys)
    await attachNativeTools(page)
    await page.goto('http://127.0.0.1:'+server.address().port)
    const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true})
    await button('记录.md').click()
    await page.locator('#doc-name').getByText('记录.md',{exact:true}).waitFor()
    const dialog=page.getByRole('dialog',{name:'笔记属性'})
    const date=dialog.getByLabel('日期'), status=dialog.getByLabel('状态'), tags=dialog.getByLabel('标签',{exact:true})
    async function open(){
      await showNoteTools(page);await button('笔记属性').click()
      await dialog.waitFor();await status.waitFor()
      await page.waitForFunction(()=>!document.querySelector('#note-properties-dialog [name=status]').disabled)
    }
    await open()
    assert.equal(await status.inputValue(),'草稿')
    assert.equal(await tags.inputValue(),'初稿')
    await date.fill('2026-12-10');await status.fill('完成');await tags.fill('调研\n研发,设计')
    if(process.env.PROPERTIES_SMOKE_SCREENSHOT)await page.screenshot({path:process.env.PROPERTIES_SMOKE_SCREENSHOT})
    await button('保存属性',dialog).click()
    await dialog.waitFor({state:'hidden'})
    const bytes=await fs.readFile(note,'utf8')
    assert.equal(bytes,before.replace('status: 草稿','status: "完成"').replace('tags: [初稿]','tags: ["调研", "研发,设计"]').replace('---\r\n#','date: "2026-12-10"\r\n---\r\n#'))
    assert.equal(writes.length,1)
    const tagDialog=page.getByRole('dialog',{name:'项目标签'})
    await invokeNativeTool(page,'project-tags')
    await button('编辑标签 调研',tagDialog).waitFor()
    await button('关闭项目标签',tagDialog).click()

    await open()
    await fs.appendFile(note,'外部追加\n')
    await tags.fill('不能覆盖')
    await button('保存属性',dialog).click()
    await dialog.getByRole('status').getByText(/已被修改/).waitFor()
    assert.equal(await button('保存属性',dialog).isDisabled(),true)
    assert.equal(await fs.readFile(note,'utf8'),bytes+'外部追加\n')
    await button('取消',dialog).click()
    await dialog.waitFor({state:'hidden'})

    const source=page.locator('.cm-content')
    if(!await source.isVisible())await page.locator('#split').click()
    await source.click()
    await page.keyboard.press('Control+End');await page.keyboard.insertText('未保存')
    await page.getByText(/未保存/).first().waitFor()
    await showNoteTools(page);await button('笔记属性').click()
    await page.getByText('请先保存当前笔记，再编辑属性。',{exact:true}).waitFor()
    assert.equal(await dialog.isVisible(),false)
    assert.equal(writes.length,2)
    assert.deepEqual(errors,[])
    console.log('PASS: properties dialog, same note and project tags, raw Markdown serialization, stale and dirty guards.')
  }finally{
    await browser?.close()
    await new Promise(resolve=>server.close(resolve))
    await fs.rm(temp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
