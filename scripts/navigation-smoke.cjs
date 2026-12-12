const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {probeExternalNote}=require('../src/external-note-refresh.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-nav-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
      const bytes=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(bytes)
    }catch{res.writeHead(404).end()}
  })
  let browser,release
  const gate=new Promise(resolve=>{release=resolve})
  try{
    const roots=['A','B'].map(name=>path.join(tmp,name))
    for(const dir of roots)await fs.mkdir(dir)
    const many=prefix=>Array.from({length:18},(_,i)=>prefix+' '+(i+1)).join('\n\n')
    const src='# 发布\n\n'+many('准备')+'\n\n## 总结\n\n'+many('第一节')+
      '\n\n~~~md\n# 代码里的标题\n~~~\n\n## 总结\n\n'+many('第二节')+
      '\n\n## 回滚\n\n'+many('恢复服务')+'\n\n# 附录\n\n'+many('附录内容')+'\n'
    const first=path.join(roots[0],'今天.md')
    const second=path.join(roots[1],'今天.md')
    await fs.writeFile(first,src)
    await fs.writeFile(path.join(roots[0],'短笔记.md'),'# 短笔记')
    await fs.writeFile(path.join(roots[0],'顶端.md'),'# 首页\n\n'+many('开头')+'\n\n'+many('末尾'))
    await fs.writeFile(second,'# B 项目同名笔记\n\nB 的内容')
    await fs.writeFile(path.join(roots[1],'周记.md'),'# B 项目周记')
    await fs.writeFile(path.join(roots[0],'慢笔记.md'),'# 过期结果不应出现')
    await fs.writeFile(path.join(roots[0],'重试.md'),'# 重试成功')
    const ws=new Workspace(path.join(tmp,'settings.json'))
    const A=await ws.add(roots[0]);const B=await ws.add(roots[1])
    let slow=true,fail=true
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1250,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(9000)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{
        if(method==='externalNoteProbe')return {ok:true,value:await probeExternalNote(ws,...args)}
        if(method==='read'&&args[0]===A.id&&args[1]==='慢笔记.md'&&slow){slow=false;await gate}
        if(method==='read'&&args[0]===A.id&&args[1]==='重试.md'&&fail){fail=false;return {ok:false,code:'EACCES',message:'测试：没有访问权限。'}}
        return {ok:true,value:await ws[method](...args)}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','open','list','mkdir','create','read','save','image','relocate','externalNoteProbe'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=()=>{}
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const file=name=>page.getByRole('button',{name,exact:true})
    await file('慢笔记.md').click()
    await page.locator('#note-loading').getByText('正在打开笔记').waitFor()
    assert.equal(await page.locator('#editor-stage').getAttribute('aria-busy'),'true')
    if(process.env.NOTES_SCREENSHOTS)await page.screenshot({path:process.env.NOTES_SCREENSHOTS+'/01-loading.png'})
    await file('今天.md').click()
    await page.locator('.ProseMirror h1').getByText('发布',{exact:true}).waitFor()
    await page.locator('#note-loading').waitFor({state:'hidden'})
    release()
    assert.equal(await page.locator('#editor-stage').getAttribute('aria-busy'),'false')
    assert(!(await page.locator('#doc-actions').textContent()).includes(String.fromCharCode(92)+'n'))
    await page.locator('#outline-toggle').click()
    await file('总结').nth(1).click()
    await page.waitForFunction(()=>{
      const h=[...document.querySelectorAll('.ProseMirror h2')].filter(x=>x.textContent==='总结')[1]
      return !!h&&Math.abs(h.getBoundingClientRect().top-h.closest('.pane').getBoundingClientRect().top)<65
    })
    assert.equal(await file('代码里的标题').count(),0)
    if(process.env.NOTES_SCREENSHOTS)await page.screenshot({path:process.env.NOTES_SCREENSHOTS+'/02-outline.png'})
    const switchProject=async name=>{
      await page.locator('#project').click()
      await page.locator('#project-list').getByRole('button',{name:new RegExp('^'+name+' ')}).click()
      if(await page.locator('#draft-guard').isVisible())await page.getByRole('button',{name:'保留草稿并切换'}).click()
      await page.locator('#project-name').getByText(name,{exact:true}).waitFor()
    }
    // Sample the first paint opportunity, not just the eventual scroll position.
    const watchFirstFrame=selector=>page.evaluate(selector=>{
      const editor=document.querySelector('#editor')
      window.navigationTop=null
      const observer=new MutationObserver(()=>{
        const target=editor.querySelector(selector)
        if(!target||editor.inert)return
        observer.disconnect()
        requestAnimationFrame(()=>{window.navigationTop=target.scrollTop})
      })
      observer.observe(editor,{childList:true,subtree:true,attributes:true,attributeFilter:['inert']})
    },selector)
    const firstFrame=async()=>{
      await page.waitForFunction(()=>window.navigationTop!==null)
      return page.evaluate(()=>window.navigationTop)
    }
    await file('回滚').click()
    const atRollback=()=>page.waitForFunction(()=>{
      const h=[...document.querySelectorAll('.ProseMirror h2')].find(x=>x.textContent==='回滚')
      return !!h&&Math.abs(h.getBoundingClientRect().top-h.closest('.pane').getBoundingClientRect().top)<65
    })
    await atRollback()
    const rollbackInset=()=>page.locator('.ProseMirror h2').getByText('回滚',{exact:true}).evaluate(h=>
      h.getBoundingClientRect().top-h.closest('.pane').getBoundingClientRect().top)
    const inset=await rollbackInset()
    await switchProject('B')
    await file('周记.md').click()
    const weekly=page.locator('.ProseMirror h1').getByText('B 项目周记')
    await weekly.waitFor()
    await page.locator('#tabs .tab-close').click()
    const resume=page.getByRole('heading',{name:'继续写作'})
    const recent=page.locator('.recent-note')
    await resume.waitFor()
    await recent.filter({hasText:'周记'}).click()
    await weekly.waitFor()
    await page.locator('#tabs .tab-close').click()
    await resume.waitFor()
    await file('今天.md').click()
    await page.locator('.ProseMirror h1').getByText('B 项目同名笔记').waitFor()
    await watchFirstFrame('.pane:has(.ProseMirror h2)')
    await switchProject('A')
    await atRollback()
    assert.ok(await firstFrame()>1000,'project switch must not flash the top of the note')
    assert.ok(Math.abs(await rollbackInset()-inset)<=1,'same note keeps its exact heading inset')
    await watchFirstFrame('#source-pane .cm-scroller')
    await page.keyboard.press('Control+/')
    await page.locator('#preview h2').getByText('回滚',{exact:true}).waitFor()
    assert.ok(await firstFrame()>1000,'source should mount at the saved section')
    await page.waitForFunction(()=>document.querySelector('#preview-pane').scrollTop>1000)
    await page.locator('.chapter-sync-toggle').click()
    await page.locator('#preview-pane').evaluate(p=>{
      const h=[...p.querySelectorAll('h2')].find(el=>el.textContent==='回滚')
      p.scrollTop+=h.getBoundingClientRect().top-p.getBoundingClientRect().top-48
    })
    await page.waitForFunction(id=>JSON.parse(localStorage.getItem('inspiration.reading.v1'))[id].view==='preview',A.id)
    await file('短笔记.md').click()
    await page.locator('#preview h1').getByText('短笔记').waitFor()
    // Switch away in the interval between the source mount and the deferred
    // preview. The placeholder must never replace a real reading position.
    await page.evaluate(()=>{
      const editor=document.querySelector('#editor')
      const observer=new MutationObserver(()=>{
        if(editor.inert||!editor.querySelector('#preview-pane[aria-busy=true]'))return
        observer.disconnect()
        window.previewInterrupted=true
        document.querySelector('#tabs .tab-open[title$="短笔记.md"]').click()
      })
      observer.observe(editor,{attributes:true,attributeFilter:['inert']})
    })
    await file('今天.md').click()
    await page.waitForFunction(()=>window.previewInterrupted)
    await page.locator('#preview h1').getByText('短笔记').waitFor()
    await watchFirstFrame('#preview-pane:has(#preview h2)')
    await file('今天.md').click()
    assert.ok(await firstFrame()>1000,'cancelled preview preserves the saved position for the next visit')
    await page.locator('.chapter-sync-toggle').click()
    await watchFirstFrame('.pane:has(.ProseMirror h2)')
    await page.locator('#split').click()
    await atRollback()
    assert.ok(await firstFrame()>1000,'returning to visual mode should not flash the top')
    await switchProject('B')
    await page.locator('.ProseMirror h1').getByText('B 项目同名笔记').waitFor()
    await fs.writeFile(first,'# 外部新增\n\n'+many('位置已变')+'\n\n'+src)
    await switchProject('A')
    await atRollback()
    await page.reload()
    await atRollback()
    const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('inspiration.reading.v1')))
    assert.equal(stored[A.id].rel,'今天.md')
    assert.equal(stored[B.id].rel,'今天.md')
    assert(!JSON.stringify(stored).includes('恢复服务'))
    await file('顶端.md').click()
    await page.locator('.ProseMirror h1').getByText('首页').waitFor()
    await file('今天.md').click()
    await atRollback()
    await page.locator('#tabs .tab-open[title$="顶端.md"]').click()
    await page.locator('.ProseMirror h1').getByText('首页').waitFor()
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    assert.equal(await page.locator('#editor .pane').evaluate(p=>p.scrollTop),0,'top-of-note keeps its page inset')
    await file('今天.md').click()
    await atRollback()
    await file('重试.md').click()
    await page.getByRole('heading',{name:'打开笔记失败'}).waitFor()
    await file('重试').click()
    await page.locator('.ProseMirror h1').getByText('重试成功').waitFor()
    await page.locator('#note-error').waitFor({state:'hidden'})
    const editor=page.locator('.ProseMirror')
    await editor.locator('h1').click()
    await page.keyboard.press('End')
    await page.keyboard.insertText(' 只在草稿里')
    await page.keyboard.press('Control+f')
    await page.locator('#find-query').fill('只在草稿里')
    await page.locator('#find-count').getByText('1 / 1',{exact:true}).waitFor()
    assert.equal(await page.evaluate(()=>CSS.highlights.has('inspiration-find')),true)
    await page.keyboard.press('Escape')
    await page.locator('#find-bar').waitFor({state:'hidden'})
    await page.locator('#split').click()
    await page.locator('.cm-content').waitFor()
    await page.keyboard.press('Control+f')
    await page.locator('#find-query').fill('只在草稿里')
    await page.locator('#find-count').getByText('1 / 1',{exact:true}).waitFor()
    await page.locator('.cm-content .find-hit').getByText('只在草稿里').waitFor()
    if(process.env.NOTES_SCREENSHOTS)await page.screenshot({path:process.env.NOTES_SCREENSHOTS+'/03-find.png'})
    await page.keyboard.press('Escape')
    assert.equal(await fs.readFile(path.join(roots[0],'重试.md'),'utf8'),'# 重试成功')
    await file('今天.md').click()
    await page.locator('#doc-name').getByText('今天.md',{exact:true}).waitFor()
    await page.locator('#tabs .tab-open[title$="重试.md"]').click()
    await page.locator('#doc-name').getByText('重试.md',{exact:true}).waitFor()
    await page.locator('#preview').getByText(/只在草稿里/).waitFor()
    assert.equal(await page.locator('h1').getByText('过期结果不应出现').count(),0)
    await fs.rm(second)
    await switchProject('B')
    await resume.waitFor()
    assert.deepEqual(await recent.evaluateAll(rows=>rows.map(row=>row.title)),['周记.md'])
    await page.getByText('上次打开的笔记已找不到，已返回项目目录。',{exact:true}).waitFor()
    assert.equal(await page.locator('#note-error').isVisible(),false)
    assert.deepEqual(errors,[])
    console.log('PASS: delayed loading, stale reads, retry, duplicate outline, live find, no writes, project and changed-file restoration.')
  }finally{
    release?.();await browser?.close();server.close();await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
