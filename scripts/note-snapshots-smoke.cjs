const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {createNoteSnapshots}=require('../src/note-snapshots.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-snapshots-ui-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const types={'.html':'text/html','.css':'text/css','.js':'application/javascript','.woff2':'font/woff2'}
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{res.setHeader('Content-Type',types[path.extname(file)]??'application/octet-stream');res.end(await fs.readFile(file))}
    catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(temp,'拾光手账');await fs.mkdir(root)
    const note=path.join(root,'记录.md'), historical='\ufeff# 记录\r\n这是早期版本。\r\n'
    await fs.writeFile(note,historical)
    const ws=new Workspace(path.join(temp,'workspace.json'))
    await ws.add(root)
    const snapshots=createNoteSnapshots(ws)
    const methods={snapshotList:'list',snapshotCreate:'create',snapshotRead:'read',snapshotRestore:'restore'}
    const keys=['projects','list','read','save','image','notePaths',...Object.keys(methods)]
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1200,height:760}})
    page.setDefaultTimeout(3500)
    const errors=[];page.on('pageerror',error=>errors.push(error.message))
    await page.exposeFunction('notesSmoke',async(key,args)=>{
      const fn=methods[key]?snapshots[methods[key]]:ws[key].bind(ws)
      try{
        const value=await fn(...args)
        return {ok:true,value:key==='projects'&&process.env.SNAPSHOTS_SMOKE_SCREENSHOT?
          value.map(p=>({...p,root:'D:\\笔记\\拾光手账'})):value}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(list=>{
      window.notes=Object.fromEntries(list.map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=()=>{}
    },keys)
    await page.goto('http://127.0.0.1:'+server.address().port)
    const dialog=page.getByRole('dialog',{name:'笔记版本'})
    const button=(name,scope=dialog)=>scope.getByRole('button',{name,exact:true})
    async function open(){
      await page.getByRole('button',{name:'记录.md',exact:true}).first().click({button:'right'})
      await button('笔记版本…',page).click()
      await dialog.waitFor()
    }
    await page.getByRole('button',{name:'记录.md',exact:true}).first().click()
    await page.locator('#doc-name').getByText('记录.md',{exact:true}).waitFor()
    await open()
    await dialog.getByLabel('版本名称',{exact:true}).fill('重写前')
    await button('保存版本').click()
    await button('重写前').waitFor()
    await button('关闭').click()
    await fs.writeFile(note,'# 记录\n现在是新版。\n')

    await open()
    await button('重写前').click()
    await dialog.getByText('这是早期版本。',{exact:true}).waitFor()
    await dialog.getByText('现在是新版。',{exact:true}).waitFor()
    if(process.env.SNAPSHOTS_SMOKE_SCREENSHOT)await page.screenshot({path:process.env.SNAPSHOTS_SMOKE_SCREENSHOT})
    await dialog.getByLabel('新笔记名称',{exact:true}).fill('记录')
    await button('另存为新笔记').click()
    await dialog.getByRole('status').getByText(/同名/).waitFor()
    await dialog.getByLabel('新笔记名称',{exact:true}).fill('旧稿副本')
    await button('另存为新笔记').click()
    await dialog.waitFor({state:'hidden'})
    assert.equal(await fs.readFile(note,'utf8'),'# 记录\n现在是新版。\n')
    assert.equal(await fs.readFile(path.join(root,'旧稿副本.md'),'utf8'),historical)
    assert.deepEqual(errors,[])
    console.log('PASS: snapshot menu, name, visible diff, non-overwrite restore and exact snapshot bytes.')
  }finally{
    await browser?.close()
    await new Promise(resolve=>server.close(resolve))
    await fs.rm(temp,{recursive:true,force:true})
  }
})().catch(error=>{console.error(error);process.exitCode=1})
