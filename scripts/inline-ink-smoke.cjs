const {showNoteTools,showEditorModes}=require('./note-tools-test.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {createServer}=require('node:http')
const {chromium}=require('playwright')
const {Workspace}=require('../src/workspace.cjs')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-ink-'))
  const root=path.join(tmp,'纸页手账')
  const dist=path.resolve(process.env.APP_DIST??path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const asset=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!asset.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{res.writeHead(200,{'Content-Type':{'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(asset)]||'application/octet-stream'}).end(await fs.readFile(asset))}
    catch{res.end()}
  })
  let browser
  try{
    await fs.mkdir(root)
    const file=path.join(root,'重点笔记.md'),original='# 写给明天的我\n\n今天真正重要的事。\n\n## 留下让自己开心的片段\n\n午后窗边的光很暖。\n\n留下一闪而过的灵感。\n\n甲乙丙丁。\n'
    await fs.writeFile(file,original)
    const workspace=new Workspace(path.join(tmp,'projects.json'));await workspace.add(root)
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage']})
    const page=await browser.newPage({viewport:{width:1330,height:820},reducedMotion:'reduce'})
    page.setDefaultTimeout(6500)
    const errors=[],exports={};page.on('pageerror',error=>errors.push(error.message))
    await page.exposeFunction('inkSmokeBridge',async(method,args)=>{
      try{
        if(method==='exportDocument'){exports[args[0]]=args[2];return {ok:true,value:{name:'重点笔记.'+args[0]}}}
        return {ok:true,value:await workspace[method](...args)}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','exportDocument'].map(key=>[key,(...args)=>window.inkSmokeBridge(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#tree-files').getByRole('button',{name:'重点笔记.md',exact:true}).click()

    const visual=page.locator('#editor .ProseMirror').first()
    const toolbar=page.getByRole('toolbar',{name:'选区工具栏'})
    const control=label=>toolbar.getByRole('button',{name:label,exact:true})
    const apply=async(kind,color)=>{
      await toolbar.waitFor()
      const palette=control('颜色与手绘标注')
      if(await palette.getAttribute('aria-expanded')==='false')await palette.click()
      if(color)await toolbar.getByRole('button',{name:color,exact:true}).click()
      await toolbar.getByRole('button',{name:kind,exact:true}).click()
      await toolbar.waitFor({state:'hidden'})
    }
    async function selectText(cont,phrase){
      await cont.evaluate((el,text)=>{
        const iter=document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
        let n
        while(n=iter.nextNode()){
          const offset=n.textContent.indexOf(text)
          if(offset>=0){
            el.closest('[contenteditable]')?.focus()
            const range=document.createRange()
            range.setStart(n,offset);range.setEnd(n,offset+text.length)
            const selection=document.getSelection();selection.removeAllRanges();selection.addRange(range)
            return
          }
        }
        throw Error('cannot select '+text)
      },phrase)
    }
    const circle=visual.locator('mark[data-note-ink="circle"][data-note-ink-color="violet"]')
    await visual.getByText('今天真正重要的事。',{exact:true}).click()
    await selectText(visual,'真正重要的事')
    await apply('圈出','鸢尾紫')
    assert.equal(await circle.textContent(),'真正重要的事')
    assert.equal(await fs.readFile(file,'utf8'),original)
    await page.keyboard.press('Control+z');await circle.waitFor({state:'detached'})
    await page.keyboard.press('Control+y');await circle.waitFor()
    await selectText(visual,'窗边的光')
    await apply('荧光笔','柔金')
    await selectText(visual,'一闪而过的灵感')
    await page.keyboard.press('Control+Alt+i')
    assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'加粗')
    if(process.env.INK_SCREENSHOT)await page.screenshot({path:process.env.INK_SCREENSHOT,animations:'disabled'})
    await apply('手绘下划线','海蓝')
    for(const [label,char,tag] of [['加粗','甲','strong'],['斜体','乙','em'],['下划线','丙','u'],['删除线','丁','del']]){
      await selectText(visual,char)
      await control(label).click()
      assert.equal(await visual.locator(tag).getByText(char,{exact:true}).count(),1)
    }
    await selectText(visual,'甲')
    await toolbar.waitFor()
    await page.waitForFunction(()=>document.querySelector('.inline-ink-format[aria-label=加粗]').getAttribute('aria-pressed')==='true')
    assert.equal(await page.locator('.milkdown-toolbar:visible').count(),0,'only the app selection bar may be visible')
    await page.keyboard.press('Escape')
    await toolbar.waitFor({state:'hidden'})
    if(await control('链接').count()){
      await selectText(visual,'乙')
      await control('链接').click()
      const linkDialog=page.locator('#edit-dialog')
      await linkDialog.waitFor()
      assert.ok((await linkDialog.innerText()).includes('链接'))
      await page.keyboard.press('Escape')
      await linkDialog.waitFor({state:'hidden'})
    }

    await showNoteTools(page);await page.getByRole('button',{name:'保存',exact:true}).click()
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已保存'))
    const saved=await fs.readFile(file,'utf8')
    assert.match(saved,/<mark data-note-ink="circle" data-note-ink-color="violet">真正重要的事<\/mark>/)
    const suffix=' data-note-ink-color="blue">一闪而过的灵感</mark>'
    assert.ok(saved.includes('underline"'+suffix))
    assert.match(saved,/\*\*甲\*\*/)
    assert.match(saved,/<u>丙<\/u>/)

    await page.reload()
    await page.locator('#tree-files').getByRole('button',{name:'重点笔记.md',exact:true}).click()
    await circle.waitFor()
    await visual.locator('u').getByText('丙',{exact:true}).waitFor()
    assert.equal(await circle.textContent(),'真正重要的事')
    await page.getByRole('button',{name:'双栏',exact:true}).click()
    const preview=page.locator('#preview')
    await preview.locator('mark[data-note-ink]').last().waitFor()
    assert.equal(await preview.locator('mark[data-note-ink]').count(),3)
    assert.equal(await preview.locator('u').textContent(),'丙')

    await showNoteTools(page);await page.getByRole('button',{name:'导出笔记',exact:true}).click()
    await page.getByRole('button',{name:/导出 HTML/}).click()
    await page.waitForFunction(()=>!document.getElementById('export-dialog').open)
    assert.match(exports.html,/<u>丙<\/u>/)
    assert.match(exports.html,/mark\[data-note-ink=circle\]/)
    assert.match(exports.html,/<mark data-note-ink="circle" data-note-ink-color="violet">真正重要的事<\/mark>/)
    await showNoteTools(page);await page.getByRole('button',{name:'导出笔记',exact:true}).click()
    await page.getByRole('button',{name:/导出 PDF/}).click()
    await page.waitForFunction(()=>!document.getElementById('export-dialog').open)
    assert.match(exports.pdf,/<mark data-note-ink="circle" data-note-ink-color="violet">/)
    const print=await browser.newPage()
    await print.setContent(exports.pdf)
    const ring=print.locator('mark[data-note-ink="circle"]').first()
    await print.emulateMedia({media:'print'})
    assert.notEqual(await ring.evaluate(el=>getComputedStyle(el).boxShadow),'none')
    const pdf=await print.pdf({printBackground:true})
    assert.equal(pdf.subarray(0,4).toString(),'%PDF')
    await print.close()
    // Visual mark removal preserves text and the other marks.
    await showEditorModes(page);await page.getByRole('menuitemradio',{name:'写作',exact:true}).click()
    await circle.waitFor();await selectText(visual,'真正重要的事');await apply('移除')
    await circle.waitFor({state:'detached'})
    assert.ok((await visual.innerText()).includes('真正重要的事'))
    assert.equal(await visual.locator('mark[data-note-ink]').count(),2)
    assert.equal(await fs.readFile(file,'utf8'),saved)
    await page.getByRole('button',{name:'双栏',exact:true}).click()
    const source=page.locator('#source-pane .cm-content')
    const firstProse=source.getByText('今天真正重要的事。',{exact:true})
    await firstProse.click();await page.keyboard.press('End')
    await page.keyboard.press('ArrowLeft')
    for(let i=0;i<'真正重要的事'.length;i++)await page.keyboard.press('Shift+ArrowLeft')
    await control('加粗').click()
    await preview.locator('strong').getByText('真正重要的事',{exact:true}).waitFor()
    await page.keyboard.press('Control+z')
    await preview.locator('strong').getByText('真正重要的事',{exact:true}).waitFor({state:'detached'})
    await page.keyboard.press('Escape')
    await firstProse.click();await page.keyboard.press('End');await page.keyboard.press('ArrowLeft')
    for(let i=0;i<'真正重要的事'.length;i++)await page.keyboard.press('Shift+ArrowLeft')
    await apply('荧光笔','珊瑚粉')
    await preview.locator('mark[data-note-ink-color="rose"]').waitFor()
    assert.equal(await preview.locator('mark[data-note-ink-color="rose"]').textContent(),'真正重要的事')
    await page.keyboard.press('Control+z')
    await preview.locator('mark[data-note-ink-color="rose"]').waitFor({state:'detached'})
    assert.deepEqual(errors,[])
    console.log('PASS: portable Markdown marks, 3 brushes, keyboard, visual undo/remove and save/reopen, split apply/undo, standalone HTML and PDF print style.')
  }finally{
    await browser?.close()
    if(server.listening)await new Promise(resolve=>server.close(resolve))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(error=>{console.error(error);process.exitCode=1})
