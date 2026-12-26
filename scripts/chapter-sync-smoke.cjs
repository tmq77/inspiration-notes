const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-chapter-sync-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.ttf':'font/ttf','.otf':'font/otf'}
      res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(tmp,'手记'),file='巡检.md'
    await fs.mkdir(root)
    const tall=Array.from({length:32},(_,i)=>'- A'+i+'<br>不同高度').join('\n')
    const tail=Array.from({length:35},(_,i)=>'排班说明'+i+'\n').join('\n')
    const text='# 甲厂\n\n## 结论\n\n甲厂标记\n\n'+tall+'\n\n'+
      '# 乙厂\n\n## 结论\n\n乙厂标记\n\n'+tail+'\n\n## 附录\n\n'+tail
    // CRLF is common on Windows and CodeMirror normalizes it internally.
    await fs.writeFile(path.join(root,file),text.replace(/\n/g,'\r\n'))
    await fs.writeFile(path.join(root,'按需.md'),'# 大纲\n\n'+'段落间隔\n'.repeat(6100))
    const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1220,height:664},reducedMotion:'reduce'})
    page.setDefaultTimeout(5500)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{return {ok:true,value:await ws[method](...args)}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','open','list','mkdir','create','read','save','image','relocate'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=()=>{}
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#tree [title="巡检.md"]').click()
    const source=page.locator('#source-pane .cm-content'),left=page.locator('#source-pane .cm-scroller')
    if(!await source.isVisible())await page.locator('#split').click()
    const toggle=page.getByRole('button',{name:'按章节联动',exact:true})
    const right=page.locator('#preview').locator('..')
    const heading=page.locator('#preview h2').filter({hasText:'结论'}).last()
    await heading.waitFor()
    assert.equal(await toggle.getAttribute('aria-pressed'),'true')
    assert.equal(await heading.getAttribute('id'),'note-heading-结论-2')
    const sourceHeading=text.split('\n').findIndex((line,i,rows)=>line==='## 结论'&&rows[i+2]==='乙厂标记')+1
    const {lineTop,lineHeight}=await source.locator('.cm-line').first().evaluate((line,n)=>{
      const pane=line.closest('.cm-scroller')
      const {top,height}=line.getBoundingClientRect()
      return {lineTop:top-pane.getBoundingClientRect().top+pane.scrollTop+(n-1)*height,lineHeight:height}
    },sourceHeading)
    // Browser evaluate cannot return closures; use the same predicate locally
    // and in waitForFunction so the duplicate heading, not a generic ratio, is tested.
    const relativeSecond=()=>heading.evaluate(el=>{
      const pane=el.closest('.pane')
      return el.getBoundingClientRect().top-pane.getBoundingClientRect().top-pane.querySelector('.paneTitle').offsetHeight
    })
    const awaitSecond=(tolerance=12)=>page.waitForFunction(limit=>{
      const el=document.getElementById('note-heading-结论-2')
      const pane=el?.closest('.pane')
      return pane&&Math.abs(el.getBoundingClientRect().top-pane.getBoundingClientRect().top-pane.querySelector('.paneTitle').offsetHeight)<limit
    },tolerance)
    const frames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    const value=pane=>pane.evaluate(el=>el.scrollTop)
    const moveSource=async y=>{
      // CodeMirror may refine estimated heights as a new viewport is measured.
      for(let attempt=0;attempt<3;attempt++){
        await left.evaluate((pane,top)=>{pane.scrollTop=top},y)
        await frames()
        if(Math.abs(await value(left)-y)<2)return
      }
    }
    await source.focus();await page.keyboard.press('Control+Home');await frames()
    await moveSource(lineTop)
    await awaitSecond()
    assert.equal(await source.evaluate(node=>document.activeElement===node),true,'sync must not move keyboard focus')
    assert.ok(Math.abs(await value(left)-lineTop)<2,'programmatic right scroll must not feed back into source')
    await moveSource(0)
    await page.waitForFunction(()=>document.querySelector('#preview').parentElement.scrollTop<2)
    await heading.evaluate(el=>{
      const pane=el.closest('.pane')
      pane.scrollTop=el.getBoundingClientRect().top-pane.getBoundingClientRect().top+pane.scrollTop-pane.querySelector('.paneTitle').offsetHeight
    })
    await page.waitForFunction(y=>Math.abs(document.querySelector('#source-pane .cm-scroller').scrollTop-y)<12,lineTop)

    // A pending preview can't use its old DOM with new source offsets. Insert
    // text at the original caret without moving it; queue another source scroll
    // in the same task as the edit and wait for the fresh counterpart.
    await page.keyboard.insertText('新增说明\n\n')
    await moveSource(lineTop+2*lineHeight)
    await page.locator('#preview').getByText('新增说明',{exact:true}).waitFor()
    await awaitSecond(30)
    assert.ok(Math.abs(await relativeSecond())<30)
    // During another pending paint pick a chapter from the old *right* pane.
    // Prepending many paragraphs moves its pixel offset considerably; the
    // intent should follow the heading under 乙厂, not the prior pixel offset.
    await page.keyboard.press('Control+Home');await frames()
    await page.keyboard.insertText('刷新标记\n\n'+Array.from({length:20},(_,i)=>'新增段落 '+i+'\n\n').join(''))
    await frames()
    assert.equal(await page.locator('#preview').getByText('刷新标记',{exact:true}).count(),0)
    await heading.evaluate(el=>{
      const pane=el.closest('.pane')
      pane.scrollTop=el.getBoundingClientRect().top-pane.getBoundingClientRect().top+pane.scrollTop-pane.querySelector('.paneTitle').offsetHeight
    })
    await page.locator('#preview').getByText('刷新标记',{exact:true}).waitFor()
    await awaitSecond(30)
    await page.waitForFunction(()=>{
      const pane=document.querySelector('#source-pane .cm-scroller')
      const marker=[...pane.querySelectorAll('.cm-line')].find(line=>line.textContent==='乙厂标记')
      const y=marker?.getBoundingClientRect().top-pane.getBoundingClientRect().top
      return y>=0&&y<110
    })
    if(process.env.CHAPTER_SYNC_SCREENSHOT)await page.screenshot({path:process.env.CHAPTER_SYNC_SCREENSHOT})
    const kept=await value(right)
    await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'false')
    await moveSource(0);await frames()
    assert.ok(kept>100&&Math.abs(await value(right)-kept)<2,'off leaves panes independent')
    assert.equal(await toggle.evaluate(()=>localStorage.getItem('inspiration.chapter-scroll.v1')),'off')
    async function checkOutline(width,compact){
      await page.setViewportSize({width,height:540})
      await page.locator('#outline-toggle').click()
      await page.locator('#outline').waitFor()
      await frames()
      assert.equal(await page.locator('#editor-stage').evaluate(el=>el.classList.contains('compact-outline')),compact)
      const exposed=await toggle.evaluate(button=>{
        const r=button.getBoundingClientRect()
        return [.1,.5,.9].every(f=>button.contains(document.elementFromPoint(r.x+r.width*f,r.y+r.height/2)))
      })
      assert.ok(exposed,'outline overlaps chapter sync at '+width+'px')
      await toggle.click()
      assert.equal(await toggle.getAttribute('aria-pressed'),'true')
      await toggle.click()
      if(await page.locator('#outline-close').isVisible())await page.locator('#outline-close').click()
    }
    for(const width of [760,960,1080,1081])await checkOutline(width,false)
    await source.fill('# 短篇\n\n## 第一章\n\n短篇正文')
    await page.locator('#preview h2').getByText('第一章').waitFor()
    for(const width of [760,1220])await checkOutline(width,true)
    await page.setViewportSize({width:1220,height:664})
    await page.locator('#tree [title="按需.md"]').click()
    await page.getByRole('button',{name:'预览光标附近',exact:true}).waitFor()
    assert.equal(await toggle.count(),0)
    assert.deepEqual(errors,[])
    console.log('PASS: default and reverse chapter sync, duplicate headings, CRLF and pending revision, independent off state, manual preview bypass.')
  }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
