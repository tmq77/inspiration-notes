const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-identity-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      res.setHeader('Content-Type',{'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'}[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const design=path.join(temp,'青岬设计室'),travel=path.join(temp,'远山手账')
    await fs.mkdir(path.join(design,'草图'),{recursive:true});await fs.mkdir(travel)
    const designText='# 四月设计手记\n\n先把这周的灵感整理成三张小卡片。\n\n## 纸张与配色\n\n- 暮蓝作为封面\n- 正文用干净的纸白\n'
    await fs.writeFile(path.join(design,'入口.md'),designText)
    await fs.writeFile(path.join(design,'草图','版式.md'),'# 版式备忘\n')
    await fs.writeFile(path.join(travel,'入口.md'),'# 五月山路\n\n收拾背包，出发去看云。\n')
    const ws=new Workspace(path.join(temp,'settings.json'))
    await ws.add(design);await ws.add(travel)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1350,height:850},reducedMotion:'reduce'})
    page.setDefaultTimeout(5500)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{return {ok:true,value:await ws[method](...args)}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','open','list','mkdir','create','read','save','image','relocate','notePaths'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=()=>{}
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const b=(label,scope=page)=>scope.getByRole('button',{name:label,exact:true})
    const tree=page.locator('#tree-files'),paper=page.locator('#editor .paper')
    const row=filename=>tree.locator('[title="'+filename+'"]')
    const sw=async name=>{await page.locator('#project').click();await page.locator('#project-list').getByText(name,{exact:true}).click();await page.locator('#project-name').getByText(name,{exact:true}).waitFor()}
    await page.locator('#project-name').getByText('青岬设计室',{exact:true}).waitFor()
    await row('入口.md').click();await paper.getByText('四月设计手记',{exact:true}).waitFor()
    const paperTheme=()=>paper.evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).getPropertyValue('--accent').trim()])
    const original=await paperTheme()
    await page.locator('#project').click()
    await b('项目外观…',page.locator('#project-menu')).click()
    const dlg=page.getByRole('dialog',{name:'项目外观'})
    await dlg.getByRole('radio',{name:'开发'}).check()
    await dlg.getByRole('radio',{name:'雾蓝'}).check()
    await b('应用',dlg).click()
    await page.waitForFunction(()=>document.querySelector('#tabs').style.getPropertyValue('--project-tint')==='#346A9C')
    assert.deepEqual(await paperTheme(),original)
    assert.equal(await page.locator('#project-head .project-identity-head-badge svg').count(),1)

    async function context(target,label){
      await target.click({button:'right'})
      await page.locator('#tree-menu').getByText(label,{exact:true}).click()
    }
    await context(row('入口.md'),'置顶笔记')
    const pin=filename=>b('置顶：'+filename)
    await pin('入口.md').waitFor()
    await context(row('入口.md'),'重命名')
    await page.locator('#field').fill('设计手记.md')
    await page.locator('#confirm').click()
    await pin('设计手记.md').waitFor()
    assert.equal(await pin('入口.md').count(),0)
    assert.equal(await fs.readFile(path.join(design,'设计手记.md'),'utf8'),designText)
    await sw('远山手账');await row('入口.md').waitFor()
    assert.equal(await page.locator('#project-pins').isHidden(),true)
    assert.equal(await page.locator('#tabs').evaluate(el=>el.style.getPropertyValue('--project-tint')),'')
    await page.locator('#project').click();await b('项目外观…',page.locator('#project-menu')).click()
    await dlg.getByRole('textbox',{name:'或输入 HEX'}).fill('#AA9255')
    await b('应用',dlg).click()
    await page.waitForFunction(()=>document.querySelector('.sidebar').style.getPropertyValue('--project-tint')==='#AA9255')
    await sw('青岬设计室')
    await pin('设计手记.md').click();await paper.getByText('四月设计手记',{exact:true}).waitFor()
    assert.equal(await page.locator('#tabs').evaluate(el=>el.style.getPropertyValue('--project-tint')),'#346A9C')
    if(process.env.PROJECT_IDENTITY_SCREENSHOT){
      await page.locator('#toast').waitFor({state:'hidden'})
      await page.evaluate(()=>document.fonts.ready)
      await page.screenshot({path:process.env.PROJECT_IDENTITY_SCREENSHOT,animations:'disabled'})
    }
    await page.reload()
    await pin('设计手记.md').waitFor()
    assert.equal(await page.locator('.sidebar').evaluate(el=>el.style.getPropertyValue('--project-tint')),'#346A9C')
    await context(pin('设计手记.md'),'取消置顶')
    assert.equal(await page.locator('#project-pins').isHidden(),true)
    assert.deepEqual(errors,[])
    console.log('PASS: project color/icon, pinned file isolation and relocation, restart persistence, untouched paper and Markdown.')
  }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
