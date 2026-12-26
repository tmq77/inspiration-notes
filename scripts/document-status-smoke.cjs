const {chromium}=require('playwright')
const {createServer}=require('node:http')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {Workspace}=require('../src/workspace.cjs')
const {registerExternalNoteRefresh}=require('../src/external-note-refresh.cjs')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-status-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const route=new URL(req.url,'http://localhost').pathname
    const file=path.resolve(dist,route==='/'?'index.html':'.'+route)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try {
    const root=path.join(tmp,'暮色手账')
    const file=path.join(root,'园间散步.md')
    const last='把今天的颜色记下，留给下一次散步。'
    const original='# 园间散步\n\n> 金色的光从树梢缓缓落下来。\n\n## 去看秋天\n\n沿着园路走，看榉树叶子落在水面。\n\n'+Array.from({length:24},(_,i)=>'沿途细记 '+(i+1)+'。小路弯弯，秋色渐深。').join('\n\n')+'\n\n'+last+'\n'
    await fs.mkdir(root)
    await fs.writeFile(file,original)
    await fs.writeFile(path.join(root,'旧日笔记.md'),'# 旧日笔记\n\n沿途走过同一扇窗。\n')
    await fs.writeFile(path.join(root,'价格记录.md'),'原价 $12 特价 $8\n')
    await fs.writeFile(path.join(root,'原始格式.md'),'<div>只有源文本支持的块。</div>\n')
    const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(root)
    const handlers=new Map()
    registerExternalNoteRefresh((key,fn)=>handlers.set(key,fn),{workspace:ws})
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1310,height:740},reducedMotion:'reduce'})
    page.setDefaultTimeout(15000)
    const errors=[]
    let failSave=false
    page.on('pageerror',error=>errors.push(error.message))
    await page.exposeFunction('notesSmoke',async(key,args)=>{
      if(key==='save'&&failSave)return {ok:false,message:'文件暂时无法写入。'}
      try{return {ok:true,value:await (handlers.has(key)?handlers.get(key)(...args):ws[key](...args))}}
      catch(error){return {ok:false,code:error.code,message:error.message}}
    })
    await page.addInitScript(theme=>{
      if(theme) localStorage.setItem('inspiration.theme.v1',JSON.stringify({version:1,style:theme,id:'mist',seed:'#42668D'}))
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','externalNoteProbe'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
    },process.env.DOCUMENT_STATUS_THEME||null)
    await page.goto('http://127.0.0.1:'+server.address().port)
    const tree=page.locator('#tree-files'), editor=page.locator('#editor'), stage=page.locator('#editor-stage')
    const footer=page.locator('.window>main>footer'), status=page.locator('#status'), stats=page.locator('#word-stats')
    const choose=name=>tree.getByRole('button',{name,exact:true}).click()
    await choose('价格记录.md')
    const price=editor.locator('.ProseMirror p').first()
    await price.waitFor()
    await stats.getByText('全文 6 字',{exact:true}).waitFor()
    await price.selectText()
    await stats.getByText('已选 6 字',{exact:true}).waitFor()
    await page.keyboard.press('ArrowRight')
    await choose('旧日笔记.md')
    await editor.getByRole('heading',{name:'旧日笔记'}).waitFor()
    const toast=page.locator('#toast')
    await editor.locator('.ProseMirror p').first().click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.insertText('天晴了。')
    failSave=true
    await status.click()
    await toast.getByText('文件暂时无法写入。',{exact:true}).waitFor()
    assert.equal(await toast.getAttribute('data-kind'),'error')
    assert.equal(await toast.evaluate(el=>getComputedStyle(el).pointerEvents),'none')
    assert.ok(await status.isEnabled(),'the save control still offers retry')
    failSave=false
    await status.click()
    await status.getByText('✓ 已保存',{exact:true}).waitFor()
    assert.equal(await toast.isVisible(),false,'saving a note should not repeat the status in a toast')
    assert.equal(await status.getAttribute('data-confirmed'),'true')
    assert.match(await fs.readFile(path.join(root,'旧日笔记.md'),'utf8'),/天晴了。/)
    await choose('园间散步.md')
    await editor.getByRole('heading',{name:'园间散步'}).waitFor()
    assert.equal(await status.getAttribute('data-confirmed'),null,'confirmation belongs to the saved note')
    await stats.getByText(/^全文.*字$/).waitFor()
    const geometry=async()=>{
      const [pane,bar,main]=await Promise.all([stage.boundingBox(),footer.boundingBox(),page.locator('.window>main').boundingBox()])
      assert.ok(Math.abs(pane.x-main.x)<2&&Math.abs(pane.width-main.width)<2,'the status overlay must not create an implicit grid column')
      assert.ok(Math.abs(pane.y+pane.height-main.y-main.height)<2,'the editable canvas reaches the bottom instead of leaving a separate footer strip')
      assert.ok(bar.y>pane.y&&bar.y<pane.y+pane.height&&bar.height>=20&&bar.width<main.width*.64,'status sits in a compact corner of the stage')
      const scrolls=await editor.locator(':scope > .pane:visible').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().bottom))
      assert.ok(scrolls.length&&scrolls.every(y=>y<=bar.y+1),'editable and preview scrollports stop before the status text '+JSON.stringify({scrolls,bar}))
    }
    if(process.env.DOCUMENT_STATUS_SCREENSHOT){
      await page.locator('#project-root').evaluate(el=>{el.textContent='D:\\手账\\暮色手账'})
      await page.mouse.move(170,14)
      await page.screenshot({path:process.env.DOCUMENT_STATUS_SCREENSHOT,animations:'disabled'})
    }
    await geometry()
    const deco=await footer.evaluate(el=>{
      const css=getComputedStyle(el),bar=el.getBoundingClientRect()
      const below=document.elementFromPoint(bar.x+bar.width*.58,bar.y+bar.height/2)
      return {background:css.backgroundColor,border:css.borderTopWidth,underlying:below?.closest('#editor-stage')?.id}
    })
    assert.deepEqual(deco,{background:'rgba(0, 0, 0, 0)',border:'0px',underlying:'editor-stage'},'footer is decoration only; the editor remains targetable')
    await editor.locator('.pane').evaluate(el=>el.scrollTop=el.scrollHeight)
    assert.ok((await editor.getByText(last,{exact:true}).boundingBox()).y<(await footer.boundingBox()).y-4)

    await page.locator('#split').click()
    const cm=page.locator('.cm-content')
    await cm.waitFor()
    await geometry()
    await page.locator('.cm-scroller').evaluate(el=>el.scrollTop=el.scrollHeight)
    await cm.getByText(last,{exact:true}).waitFor()
    await page.locator('#preview').evaluate(el=>{const pane=el.closest('.pane');pane.scrollTop=pane.scrollHeight})
    for(const final of [cm.getByText(last,{exact:true}),page.locator('#preview').getByText(last,{exact:true})]){
      const rect=await final.boundingBox()
      assert.ok(rect.y+rect.height<(await footer.boundingBox()).y,'both source and preview can scroll the final line above the status text')
    }

    const sourceMode=page.getByRole('button',{name:'源码模式',exact:true})
    await sourceMode.click()
    assert.equal(await sourceMode.getAttribute('aria-pressed'),'true')
    await geometry()
    await sourceMode.click()
    assert.equal(await sourceMode.getAttribute('aria-pressed'),'false')
    await page.locator('#tabs .tab-open').filter({hasText:'旧日笔记'}).click({button:'right'})
    await page.locator('#tree-menu').getByText('并排参考',{exact:true}).click()
    const reference=page.getByRole('complementary',{name:'并排参考'})
    await reference.getByText('沿途走过同一扇窗。',{exact:true}).waitFor()
    // At the native minimum window size the reference moves under the editor.
    await page.setViewportSize({width:760,height:540})
    await geometry()
    const bar=await footer.boundingBox(), read=await reference.boundingBox()
    assert.ok(bar.y+bar.height<=read.y+1,'metadata stays with the edited note, not the lower read-only reference')
    await reference.getByRole('button',{name:'关闭并排参考'}).click()

    // Test the actual external-file notice, not a synthetic click handler.
    await cm.fill('# 本地草稿尚未保存\n')
    await status.getAttribute('data-dirty').then(value=>assert.equal(value,'true'))
    await fs.writeFile(file,'# 磁盘新版本\n')
    const comparison=footer.getByRole('button',{name:'比较磁盘版本'})
    await comparison.waitFor()
    await comparison.click()
    await page.getByRole('dialog',{name:'原文件已变更'}).waitFor()
    await page.locator('#compare-disk').getByText(/磁盘新版本/).waitFor()
    await page.locator('#compare-mine').getByText(/本地草稿尚未保存/).waitFor()
    await page.locator('#cancel').click()
    await page.locator('#split').click()
    await editor.locator('.ProseMirror').waitFor()
    assert.equal(await editor.evaluate(el=>getComputedStyle(el).maskImage),'none','no full-width wash across the editor')
    assert.equal(await footer.locator('#path').count(),0,'no absolute path in the status corner')
    assert.ok((await page.locator('#tabs .tab-open[aria-current=page]').getAttribute('title')).endsWith(path.sep+'园间散步.md'),'absolute path is still in tab tooltip')
    await page.locator('#more-note-tools').click()
    await page.locator('#focus-toggle').click()
    assert.equal(await page.locator('.window').getAttribute('data-focus-mode'),'true')
    await editor.locator('.ProseMirror').waitFor()
    await geometry()
    await page.keyboard.press('Escape')
    await choose('原始格式.md')
    await editor.locator('.paper').getByText(/只有源文本支持的块/).waitFor()
    const readOnly=footer.getByText('只读',{exact:true})
    await readOnly.waitFor()
    const [badgeRect,wordRect]=await Promise.all([readOnly.boundingBox(),stats.boundingBox()])
    assert.ok(badgeRect.x+badgeRect.width<=wordRect.x,'read-only marker sits to the left of the word count')
    assert.deepEqual(await readOnly.evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).borderTopWidth]),['rgba(0, 0, 0, 0)','0px'])
    assert.deepEqual(errors,[])
    console.log('PASS: status line overlays a continuous stage, remains clickable, and does not cover the final line or reference.')
  } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1})
