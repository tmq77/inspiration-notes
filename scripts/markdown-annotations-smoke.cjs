const {chromium}=require('playwright'),{createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerExportActions}=require('../src/export-actions.cjs')
const {showNoteTools}=require('./note-tools-test.cjs')
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-md-annotations-')),root=path.join(tmp,'示例项目')
  const dist=path.resolve(__dirname,'../dist')
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{
      res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const original='---\ntags: [札记]\n---\n\n# 山间札记\n\n午后约了朋友散步[^walk]，出发前再确认路线[^walk]。\n\n<!--草稿内容不对外展示\n这行也不显示-->\n\n沿河向北<!--行内备注不对外展示-->，一路听见鸟鸣。\n\n[^walk]: 这个周末的散步约定。\n\n后续可以加注。\n\n<div>保留不支持的原文</div>\n'
    const file=path.join(root,'山间札记.md')
    await fs.mkdir(root);await fs.writeFile(file,original)
    if(process.env.MD_ANNOTATION_SCREENSHOT)await fs.writeFile(path.join(root,'周末散步.md'),[
      '# 周末散步','','午后从河边出发[^路线]，回来时顺路去书店[^书店]。','','<!-- 下次再补上沿途照片 -->','',
      '沿河向北<!-- 这是只给自己的备注 -->，一路听见鸟鸣。','',
      '[^路线]: 河东步道折返，约四十分钟。','',
      '[^书店]: 在街角停一停，找一本写给春天的书。',''
    ].join('\n'))
    const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(root)
    const actions=new Map();registerExportActions((name,fn)=>actions.set(name,fn),{
      choose:async options=>path.join(tmp,'export.'+options.filters[0].extensions[0])
    })
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1280,height:835},reducedMotion:'reduce'}),errors=[]
    page.setDefaultTimeout(6000)
    page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(name,args)=>{
      try{
        const value=await (actions.get(name)??ws[name].bind(ws))(...args)
        return {ok:true,value:name==='projects'?value.map(row=>({...row,root:'D:/Notes/示例项目'})):value}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','exportDocument'].map(k=>[k,(...args)=>window.notesSmoke(k,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.getByRole('button',{name:'山间札记.md',exact:true}).click()
    const visual=page.locator('#editor .ProseMirror')
    await visual.locator('h1').waitFor()
    assert.equal(await visual.locator('.visual-protected-block').count(),1,'注释或脚注不能把整段正文变成只读块')
    assert.equal(await visual.locator('[data-type=footnote_reference]').count(),2)
    const ref=visual.locator('[data-type=footnote_reference]').first()
    const def=visual.locator('[data-type=footnote_definition]').first()
    await ref.getByRole('button').click()
    assert.equal(await def.evaluate(el=>el.contains(document.activeElement)),true)
    await def.getByRole('button',{name:/返回/}).click()
    assert.equal(await ref.getByRole('button').evaluate(el=>document.activeElement===el),true)
    const body=def.locator('dd p')
    await body.click();await page.keyboard.press('End');await page.keyboard.insertText(' 集合时间是十点。')
    await visual.getByText('后续可以加注。',{exact:true}).click()
    await page.keyboard.press('End')
    await showNoteTools(page)
    await page.getByRole('button',{name:'段落',exact:true}).click()
    await page.getByRole('menuitem',{name:'脚注',exact:true}).click()
    assert.equal(await page.locator('#source-pane').count(),0,'插入脚注不应切换到双栏')
    const last=visual.locator('[data-type=footnote_definition]').last()
    await last.getByText('在这里补充脚注。',{exact:true}).waitFor()
    await page.keyboard.insertText('这是一条新增脚注。')
    await last.getByText('这是一条新增脚注。',{exact:true}).waitFor()
    await visual.getByText('后续可以加注。',{exact:false}).first().click()
    await page.keyboard.press('End')
    await page.keyboard.type(' <!--typed private comment-->')
    await visual.locator('[data-note-comment]').nth(2).waitFor()
    await page.keyboard.press('Control+s')
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    const saved=await fs.readFile(file,'utf8')
    assert.match(saved,/<!--草稿内容不对外展示\n这行也不显示-->/)
    assert.match(saved,/沿河向北<!--行内备注不对外展示-->，一路听见鸟鸣。/)
    assert.match(saved,/\[\^walk\]: 这个周末的散步约定。 集合时间是十点。/)
    assert.match(saved,/后续可以加注。\[\^(note-1)\]/)
    assert.match(saved,/\[\^note-1\]: 这是一条新增脚注。/)
    assert.match(saved,/<div>保留不支持的原文<\/div>/)
    assert.match(saved,/<!--typed private comment-->/)
    assert.doesNotMatch(saved,/<br\s*\/?>/,'新增脚注不应把编辑器的空行占位写进源码')
    await page.reload()
    await page.getByRole('button',{name:'山间札记.md',exact:true}).click()
    await visual.locator('[data-type=footnote_definition]').last().getByText('这是一条新增脚注。',{exact:true}).waitFor()
    await page.locator('#split').click()
    const preview=page.locator('#preview')
    await preview.locator('.note-footnotes li').last().getByText('这是一条新增脚注。',{exact:true}).waitFor()
    assert.equal(await preview.locator('.note-footnote-ref').count(),3)
    assert.equal(await preview.locator('.note-footnote-backlinks a').count(),3)
    assert.doesNotMatch(await preview.innerHTML(),/不对外展示|这行也不显示|typed private comment/)
    await preview.locator('.note-footnote-ref a').first().click()
    assert.equal(await preview.locator('#note-footnote-1.heading-jump').count(),1)
    await showNoteTools(page);await page.getByRole('button',{name:'导出笔记',exact:true}).click()
    await page.getByRole('button',{name:/导出 HTML/}).click()
    await page.getByText(/已导出 export.html/).waitFor()
    const html=await fs.readFile(path.join(tmp,'export.html'),'utf8')
    assert.match(html,/<li id="note-footnote-2">[\s\S]*这是一条新增脚注。/)
    assert.doesNotMatch(html,/不对外展示|这行也不显示|typed private comment/)
    if(process.env.MD_ANNOTATION_SCREENSHOT){
      await page.locator('#tree-files').getByRole('button',{name:'周末散步.md',exact:true}).click()
      await page.locator('#doc-name').getByText('周末散步.md',{exact:true}).waitFor()
      if(await page.locator('#split').getAttribute('aria-pressed')!=='true')await page.locator('#split').click()
      await preview.locator('.note-footnotes li').nth(1).waitFor()
      await page.screenshot({path:process.env.MD_ANNOTATION_SCREENSHOT,animations:'disabled'})
      if(process.env.SOURCE_MODE_SCREENSHOT){
        await page.getByRole('button',{name:'源码模式',exact:true}).click()
        await page.locator('#preview').waitFor({state:'hidden'})
        await page.screenshot({path:process.env.SOURCE_MODE_SCREENSHOT,animations:'disabled',clip:{x:0,y:0,width:1280,height:570}})
      }
    }
    assert.deepEqual(errors,[])
    console.log('PASS editable annotations in visual mode; untouched comments on disk; working preview links and clean HTML export')
  }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
