const {chromium}=require('playwright')
const {createServer}=require('node:http')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')
const {Workspace}=require('../src/workspace.cjs')
const {writeRichClipboard}=require('../src/rich-copy.cjs')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-rich-copy-'))
  const dist=process.env.APP_DIST??path.resolve(__dirname,'../dist')
  const server=createServer(async(req,res)=>{
    const asset=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!asset.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(asset)]||'application/octet-stream'}).end(await fs.readFile(asset))}
    catch{res.end()}
  })
  let browser
  try{
    const project=path.join(tmp,'项目')
    await fs.mkdir(project)
    const note='# 审阅\n\n- **加粗** [链接](https://example.test/safe)\n- [本地](./笔记.md)\n\n| 标题 | 数量 |\n| --- | --- |\n| 样例 | 6 |\n'
    const noteFile=path.join(project,'笔记.md')
    await fs.writeFile(noteFile,note)
    const ws=new Workspace(path.join(tmp,'project.json'));await ws.add(project)
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1100,height:740},reducedMotion:'reduce'})
    page.setDefaultTimeout(10000)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    const copies=[];const plain=[]
    const clipboard={write:data=>copies.push(data)}
    await page.exposeFunction('notesRichSmoke',async(method,args)=>{
      try{
        let value
        if(method==='copyRichText')value=writeRichClipboard(clipboard,args[0])
        else if(method==='copyText'){plain.push(args[0]);value=true}
        else value=await ws[method](...args)
        return {ok:true,value}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','relocate','notePaths','copyText','copyRichText'].map(k=>[k,(...a)=>window.notesRichSmoke(k,a)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#tree-files').getByRole('button',{name:'笔记.md',exact:true}).click()
    const pm=page.locator('#editor .ProseMirror').first()
    const heading=pm.getByRole('heading',{name:'审阅'})
    await heading.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Shift+F10')
    const menu=page.getByRole('menu',{name:'正文编辑菜单'})
    const rich=menu.getByRole('menuitem',{name:'复制带格式的内容',exact:true})
    if(process.env.EVIDENCE_DIR){
      await rich.waitFor()
      await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'093-rich-copy.png'),animations:'disabled'})
    }
    await rich.click()
    const notice=page.getByText('已复制带格式的内容。',{exact:true})
    await notice.waitFor()
    assert.equal(copies.length,1)
    assert.match(copies[0].html,/<h1>审阅<\/h1>/)
    assert.match(copies[0].html,/<strong>加粗<\/strong>/)
    assert.match(copies[0].html,/<table>/)
    assert.match(copies[0].html,/<a href="https:\/\/example.test\/safe">链接<\/a>/)
    assert.match(copies[0].text,/标题\t数量/)
    assert.doesNotMatch(copies[0].html,/\.\/笔记\.md/)
    await page.locator('#split').click()
    const source=page.locator('#source-pane .cm-content')
    await source.focus();await page.keyboard.press('Control+a');await page.keyboard.press('Shift+F10')
    await rich.click()
    await page.waitForFunction(()=>document.querySelector('#editor .cm-content'))
    assert.equal(copies.length,2)
    assert.equal(copies[1].html,copies[0].html)
    assert.equal(copies[1].text,copies[0].text)
    await source.focus();await page.keyboard.press('Control+a');await page.keyboard.press('Shift+F10')
    await menu.getByRole('menuitem',{name:'复制',exact:true}).click()
    assert.equal(plain.length,1)
    assert.match(plain[0],/^# 审阅/)
    assert.equal(await fs.readFile(noteFile,'utf8'),note)
    assert.deepEqual(errors,[])
    console.log('PASS: native HTML plus plain clipboard surrogate from both editor selections, styles and tables retained, local link omitted, plain copy and original unaffected.')
  }finally{
    if(browser)await browser.close()
    if(server.listening)await new Promise(resolve=>server.close(resolve))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(error=>{console.error(error);process.exitCode=1})
