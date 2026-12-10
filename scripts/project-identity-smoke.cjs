const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerProjectAppearance}=require('../src/project-appearance.cjs')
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
    const designText=`# 四月设计手记

收集纸面的留白、街边的色彩，还有那些值得记下的小事。

> 把灵感放在手边。今天记下的一句话，可能是明天第一张草图。

## 这周想做的事

- [x] 整理散落的草图和参考
- [ ] 做一张暮蓝色的封面
- [ ] 给周末留一页空白

## 色彩笔记

雾蓝铺底，淡紫收尾。正文留一点纸白，让字和图都能呼吸。
`
    await fs.writeFile(path.join(design,'入口.md'),designText)
    await fs.writeFile(path.join(design,'草图','版式.md'),'# 版式备忘\n')
    await fs.writeFile(path.join(design,'色彩手册.md'),'# 色彩手册\n')
    await fs.writeFile(path.join(design,'周末灵感.md'),'# 周末灵感\n')
    await fs.writeFile(path.join(travel,'入口.md'),'# 五月山路\n\n收拾背包，出发去看云。\n')
    const ws=new Workspace(path.join(temp,'settings.json'))
    const designProject=await ws.add(design);await ws.add(travel)
    const handlers=new Map();registerProjectAppearance((key,fn)=>handlers.set(key,fn),{workspace:ws})
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1350,height:850},reducedMotion:'reduce'})
    page.setDefaultTimeout(5500)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{return {ok:true,value:await (handlers.get(method)??ws[method]?.bind(ws))(...args)}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(id=>{
      window.notes=Object.fromEntries(['projects','open','list','mkdir','create','read','save','image','relocate','notePaths','projectAppearanceRead','projectAppearanceWrite'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=()=>{}
      if(!localStorage.getItem('appearance-smoke-seeded')){
        localStorage.setItem('appearance-smoke-seeded','1')
        localStorage.setItem('inspiration.project-identities.v1',JSON.stringify([[id,{glyph:'book',color:'',pins:[]}]]))
      }
    },designProject.id)
    await page.goto('http://127.0.0.1:'+server.address().port)
    const b=(label,scope=page)=>scope.getByRole('button',{name:label,exact:true})
    const tree=page.locator('#tree-files'),paper=page.locator('#editor .paper')
    const row=filename=>tree.locator('[title="'+filename+'"]')
    const sw=async name=>{await page.locator('#project').click();await page.locator('#project-list').getByText(name,{exact:true}).click();await page.locator('#project-name').getByText(name,{exact:true}).waitFor()}
    await page.locator('#project-name').getByText('青岬设计室',{exact:true}).waitFor()
    assert.equal(JSON.parse(await fs.readFile(path.join(design,'.inspiration','project.json'),'utf8')).glyph,'book')
    await row('入口.md').click();await paper.getByText('四月设计手记',{exact:true}).waitFor()
    const paperTheme=()=>paper.evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).getPropertyValue('--accent').trim()])
    const original=await paperTheme()
    const measurePaper=()=>paper.evaluate(el=>({
      width:el.getBoundingClientRect().width,
      pane:el.parentElement.clientWidth,
      inset:parseFloat(getComputedStyle(el).paddingInlineStart)
    }))
    const standard=await measurePaper()
    assert.ok(standard.width>=900&&standard.width<standard.pane,'standard page is roomier without losing its margins: '+JSON.stringify(standard))
    assert.ok(standard.inset>=24&&standard.inset<=52,'keep a comfortable, smaller inner gutter')
    const strip=page.locator('#note-strip'),tools=strip.locator('#doc-actions'),more=b('更多笔记工具',tools)
    assert.equal(await strip.isVisible(),true,'tabs and actions share one row')
    assert.deepEqual(await tools.locator('button:visible').evaluateAll(buttons=>buttons.map(x=>x.id)),['outline-toggle','split','more-note-tools'])
    const stage=await page.locator('#editor-stage').boundingBox()
    const stripBox=await strip.boundingBox()
    assert.ok(Math.abs(stage.y-stripBox.y-stripBox.height)<=1,'no extra header row before the editor')
    assert.equal(await page.locator('#more-note-panel').isVisible(),false)
    await more.click()
    assert.equal(await more.getAttribute('aria-expanded'),'true')
    const exportButton=b('导出笔记',tools)
    assert.ok(await exportButton.isVisible())
    const after=await page.locator('#editor-stage').boundingBox()
    assert.deepEqual(after,stage,'the panel floats without shrinking the editor')
    await page.keyboard.press('Escape')
    assert.equal(await more.getAttribute('aria-expanded'),'false')
    assert.equal(await more.evaluate(el=>el===document.activeElement),true)
    await page.setViewportSize({width:760,height:540})
    await more.click()
    const popup=await page.locator('#more-note-panel').boundingBox()
    assert.ok(popup.x>=0&&popup.x+popup.width<=760&&popup.y+popup.height<=540)
    await page.mouse.click(340,460)
    assert.equal(await more.getAttribute('aria-expanded'),'false')
    await page.setViewportSize({width:1350,height:850})
    await page.mouse.move(5,6)
    const outline=b('大纲',tools),modeButton=b('双栏',tools)
    await outline.click()
    await page.locator('#outline').waitFor()
    await b('收起大纲',page.locator('#outline')).click()
    await modeButton.click()
    await page.locator('#preview').waitFor()
    await modeButton.click()
    await paper.getByText('四月设计手记',{exact:true}).waitFor()
    await page.mouse.move(5,6)
    const surface=page.locator('#editor')
    const workspacePaint=()=>page.evaluate(()=>{
      const style=selector=>getComputedStyle(document.querySelector(selector))
      return {
        windowGradient:style('.window').backgroundImage,
        surfaces:['.sidebar','#note-strip','#tabs','footer','#editor .pane:has(>.paper)'].map(selector=>[style(selector).backgroundColor,style(selector).backgroundImage])
      }
    })
    const originalWorkspace=await workspacePaint()
    const assertSharedBackdrop=async()=>{
      const appearance=await workspacePaint()
      assert.match(appearance.windowGradient,/linear-gradient/,'project gradient should span the entire workspace')
      for(const [fill,image] of appearance.surfaces){
        assert.equal(fill,'rgba(0, 0, 0, 0)','chrome should reveal one shared background')
        assert.equal(image,'none')
      }
    }
    await page.locator('#project').click()
    await b('项目外观…',page.locator('#project-menu')).click()
    const dlg=page.getByRole('dialog',{name:'项目外观'})
    await dlg.getByRole('radio',{name:'开发'}).check()
    await dlg.getByRole('radio',{name:'雾蓝'}).check()
    await b('应用',dlg).click()
    await page.waitForFunction(()=>document.querySelector('#tabs').style.getPropertyValue('--project-tint')==='#346A9C')
    assert.deepEqual(await paperTheme(),original)
    await page.locator('#project').click();await b('项目外观…',page.locator('#project-menu')).click()
    await page.emulateMedia({colorScheme:'light'})
    await dlg.getByText('跟随系统',{exact:true}).click()
    assert.equal(await surface.getAttribute('data-project-paper'),'light')
    await page.emulateMedia({colorScheme:'dark'})
    await page.waitForFunction(()=>document.querySelector('#editor').dataset.projectPaper==='dark')
    await b('添加颜色',dlg).click();await b('添加颜色',dlg).click();await b('添加颜色',dlg).click()
    assert.equal(await b('添加颜色',dlg).isDisabled(),true)
    await b('移除渐变色 2',dlg).click()
    assert.equal(await b('添加颜色',dlg).isEnabled(),true)
    assert.equal(await surface.getAttribute('data-project-gradient'),'true')
    await assertSharedBackdrop()
    await b('取消',dlg).click()
    assert.equal(await surface.getAttribute('data-project-paper'),null)
    assert.deepEqual(await workspacePaint(),originalWorkspace)
    await page.emulateMedia({colorScheme:'light'})
    await page.locator('#project').click();await b('项目外观…',page.locator('#project-menu')).click()
    await dlg.getByRole('textbox',{name:'项目显示名'}).fill('青岬工作室')
    await dlg.getByText('深色',{exact:true}).click()
    await b('添加颜色',dlg).click();await b('添加颜色',dlg).click()
    await dlg.getByRole('checkbox',{name:'细纸纹'}).check()
    await b('应用',dlg).click()
    await page.locator('#project-name').getByText('青岬工作室',{exact:true}).waitFor()
    const updated=await paperTheme()
    assert.notEqual(updated[0],original[0])
    assert.match(await paper.evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient/)
    assert.equal(await surface.getAttribute('data-project-grain'),'true')
    const savedAppearance=JSON.parse(await fs.readFile(path.join(design,'.inspiration','project.json'),'utf8'))
    assert.equal(savedAppearance.name,'青岬工作室')
    assert.equal(savedAppearance.colors.length,2)
    assert.equal(savedAppearance.paper,'dark')
    assert.equal(savedAppearance.grain,true)
    await assertSharedBackdrop()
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
    await row('入口.md').click();await paper.getByText('五月山路',{exact:true}).waitFor()
    assert.equal(await page.locator('#project-pins').isHidden(),true)
    assert.equal(await page.locator('#tabs').evaluate(el=>el.style.getPropertyValue('--project-tint')),'')
    assert.deepEqual(await workspacePaint(),originalWorkspace)
    await page.locator('#project').click();await b('项目外观…',page.locator('#project-menu')).click()
    await dlg.getByRole('textbox',{name:'或输入 HEX'}).fill('#AA9255')
    await b('应用',dlg).click()
    await page.waitForFunction(()=>document.querySelector('.sidebar').style.getPropertyValue('--project-tint')==='#AA9255')
    await sw('青岬工作室')
    await pin('设计手记.md').click();await paper.getByText('四月设计手记',{exact:true}).waitFor()
    assert.equal(await page.locator('#tabs').evaluate(el=>el.style.getPropertyValue('--project-tint')),'#346A9C')
    await page.reload()
    await pin('设计手记.md').waitFor()
    assert.equal(await surface.getAttribute('data-project-paper'),'dark')
    await assertSharedBackdrop()
    assert.equal(await page.locator('.sidebar').evaluate(el=>el.style.getPropertyValue('--project-tint')),'#346A9C')
    if(process.env.PROJECT_IDENTITY_SCREENSHOT){
      await page.locator('#project').click();await b('项目外观…',page.locator('#project-menu')).click()
      await dlg.getByText('浅色',{exact:true}).click()
      await b('应用',dlg).click()
      await assertSharedBackdrop()
      assert.equal(await surface.getAttribute('data-project-paper'),'light')
      await page.locator('#toast').waitFor({state:'hidden'})
      await paper.getByText('色彩笔记',{exact:true}).waitFor()
      await page.locator('#word-stats').filter({hasNotText:'统计全文…'}).waitFor({state:'visible'})
      await page.evaluate(()=>document.fonts.ready)
      await page.mouse.move(10,4)
      await page.screenshot({path:process.env.PROJECT_IDENTITY_SCREENSHOT,animations:'disabled'})
    }
    await context(pin('设计手记.md'),'取消置顶')
    await page.locator('#project-pins').waitFor({state:'hidden'})
    assert.equal(await page.locator('#project-pins').isHidden(),true)
    assert.deepEqual(errors,[])
    console.log('PASS: project color/icon, pinned file isolation and relocation, live paper preview rollback, restart persistence and untouched Markdown.')
  }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
