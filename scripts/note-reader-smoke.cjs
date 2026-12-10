const {attachNativeTools,invokeNativeTool}=require('./native-tools-test.cjs')
const {showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerNoteReader}=require('../src/note-reader.cjs')
const os=require('node:os')
const path=require('node:path')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
const {crc32,deflateSync}=require('node:zlib')
// A small deterministic synthetic landscape; never depends on external media.
function landscape(){
  const w=500,h=178,pixels=Buffer.alloc((3*w+1)*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*(3*w+1)+1+x*3, horizon=103+9*Math.sin(x/47)+4*Math.sin(x/13)
    let rgb
    if((x-350)**2+(y-61)**2<24**2)rgb=[251,221,175]
    else if(y>horizon)rgb=[111+Math.floor(y/4),153+Math.floor(Math.sin(x/17+y/4)*4),162+Math.floor(y/9)]
    else if(y>horizon-14)rgb=[123,153,163]
    else rgb=[174+Math.floor(y/3),191+Math.floor(y/5),209-Math.floor(y/14)]
    for(let c=0;c<3;c++)pixels[i+c]=rgb[c]
  }
  function chunk(tag,bytes){
    const content=Buffer.concat([Buffer.from(tag),bytes]),len=Buffer.alloc(4),crc=Buffer.alloc(4)
    len.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(content))
    return Buffer.concat([len,content,crc])
  }
  const head=Buffer.alloc(13);head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=8;head[9]=2
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))])
}
;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-reader-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    try{
      const requested=new URL(req.url,'http://localhost').pathname
      const file=path.resolve(dist,requested==='/'?'index.html':'.'+requested)
      if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
      res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(tmp,'我的手账'),external=path.join(tmp,'外部笔记')
    await fs.mkdir(root);await fs.mkdir(external)
    const note=path.join(root,'项目笔记.md'),temp=path.join(external,'外部.md')
    const original='# 山茶日记\n\n清晨的光从窗边经过。\n\n## 在窗旁\n\n坐下来，写几句话。\n\n[跳到项目备忘](./另一个.md#记在这里)\n'+Array.from({length:18},(_,i)=>'\n## 随记 '+(i+1)+'\n\n清晨的光从窗边经过。'+'\n').join('')
    const outside='# 河边手记\n\n把看到的颜色记在这里，先读，不写回文件。\n\n## 天边的云\n\n[去读下一篇](./下一篇.md#收尾)\n\n![随身配图](./一.png)\n\n![远程图片](https://invalid.test/1.png)\n\n![越界图片](../不能打开.png)\n'
    await fs.writeFile(note,original)
    await fs.writeFile(path.join(root,'另一个.md'),'# 项目备忘\n\n## 记在这里\n\n另一篇仍在阅读模式。\n')
    await fs.writeFile(temp,outside)
    await fs.writeFile(path.join(external,'下一篇.md'),'# 第二天\n\n## 收尾\n\n这里不会打开底层编辑器。\n')
    await fs.writeFile(path.join(external,'一.png'),landscape())
    await fs.writeFile(path.join(root,'读引用.md'),'# 引用只读\n\n[引用正文](./图片来源.md#section-aabbcc "inspiration:include")\n')
    await fs.writeFile(path.join(root,'图片来源.md'),'<a id="section-aabbcc"></a>\n\n## 图片章节\n\n![嵌入图片](./嵌图.png)\n')
    await fs.writeFile(path.join(root,'嵌图.png'),landscape())
    await fs.writeFile(path.join(tmp,'不能打开.png'),landscape())
    const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(root)
    const methods=new Map()
    registerNoteReader((name,fn)=>methods.set(name,fn),{pickFile:async()=>temp,settingsPath:path.join(tmp,'reader-recent.json')})
    await new Promise(fn=>server.listen(0,'127.0.0.1',fn))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1260,height:820},reducedMotion:'reduce'})
    page.setDefaultTimeout(6500)
    const errors=[],outbound=[]
    page.on('pageerror',error=>errors.push(error.message))
    page.on('request',req=>{if(req.url().includes('invalid.test'))outbound.push(req.url())})
    await page.exposeFunction('readerSmoke',async(name,args)=>{
      try{
        const f=methods.get(name)
        return {ok:true,value:f?await f(...args):await ws[name](...args)}
      }catch(error){return {ok:false,code:error.code,message:error.message}}
    })
    await page.addInitScript(()=>{
      const names=['projects','list','read','image','save','readerPick','readerRecent','readerReopen','readerClear','readerImage','readerFollow']
      window.notes=Object.fromEntries(names.map(name=>[name,(...args)=>window.readerSmoke(name,args)]))
      window.notes.readerIntake=async id=>({ok:true,value:{id}})
    })
    await attachNativeTools(page)
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#tree-files [title="项目笔记.md"]').click()
    const editor=page.locator('.ProseMirror')
    await editor.getByRole('heading',{name:'山茶日记'}).waitFor()
    const mount=await editor.elementHandle()
    await editor.getByRole('heading',{name:'山茶日记'}).click()
    await page.keyboard.press('End')
    await page.keyboard.insertText(' 草稿')
    await page.locator('#status[data-dirty=true]').waitFor()
    const underlyingTop=await editor.evaluate(node=>{const pane=node.closest('.pane');pane.scrollTop=580;return pane.scrollTop})
    assert.ok(underlyingTop>=570)
    await showNoteTools(page);await page.getByRole('button',{name:'纯阅读模式',exact:true}).click()
    const reader=page.locator('dialog.note-reader')
    await reader.getByRole('heading',{name:'山茶日记 草稿'}).waitFor()
    assert.equal(await reader.locator('[contenteditable=true]').count(),0)
    await reader.getByRole('button',{name:'大纲',exact:true}).click()
    await reader.getByRole('navigation',{name:'阅读大纲'}).getByRole('button',{name:'在窗旁'}).click()
    await reader.getByRole('link',{name:'跳到项目备忘'}).click()
    await reader.getByRole('heading',{name:'项目备忘'}).waitFor()
    await reader.getByRole('button',{name:'返回上一处'}).click()
    await reader.getByRole('heading',{name:'山茶日记 草稿'}).waitFor()
    await page.keyboard.press('Control+s')
    assert.equal(await fs.readFile(note,'utf8'),original)
    await page.keyboard.press('Escape')
    await reader.waitFor({state:'hidden'})
    assert.equal(await mount.evaluate(node=>node===document.querySelector('.ProseMirror')),true)
    assert.match(await editor.innerText(),/草稿/)
    assert.equal(await editor.evaluate(node=>node.closest('.pane').scrollTop),underlyingTop)
    await page.locator('#tree-files [title="读引用.md"]').click()
    await page.locator('#preview').getByRole('heading',{name:'引用只读'}).waitFor()
    await showNoteTools(page);await page.getByRole('button',{name:'纯阅读模式',exact:true}).click()
    await reader.getByRole('button',{name:'查看原图：嵌入图片'}).click()
    await page.locator('dialog.nr-image').getByRole('img',{name:'嵌入图片'}).waitFor()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await reader.waitFor({state:'hidden'})
    await invokeNativeTool(page,'open-single')
    await reader.getByRole('heading',{name:'最近临时打开'}).waitFor()
    await reader.getByRole('button',{name:'打开文件',exact:true}).click()
    await reader.getByRole('heading',{name:'河边手记'}).waitFor()
    const pic=reader.getByRole('button',{name:'查看原图：随身配图'})
    await pic.click()
    const image=page.locator('dialog.nr-image')
    await image.getByRole('img',{name:'随身配图'}).waitFor()
    await page.keyboard.press('Escape')
    await image.waitFor({state:'hidden'})
    await reader.getByRole('link',{name:'去读下一篇'}).click()
    await reader.getByRole('heading',{name:'收尾'}).waitFor()
    await reader.getByRole('button',{name:'返回上一处'}).click()
    await reader.getByRole('heading',{name:'河边手记'}).waitFor()
    await reader.getByRole('button',{name:'查看原图：随身配图'}).waitFor()
    await reader.getByText('远程图片 · 未加载外部图片',{exact:true}).waitFor()
    await reader.getByText('越界图片 · 本地图片不可用',{exact:true}).waitFor()
    if(process.env.READER_SCREENSHOT)await page.screenshot({path:process.env.READER_SCREENSHOT})
    await page.keyboard.press('Escape')
    await reader.waitFor({state:'hidden'})
    await fs.rename(temp,temp+'.old')
    await invokeNativeTool(page,'open-single')
    await reader.getByText('文件不可用',{exact:true}).waitFor()
    assert.equal(await reader.getByRole('button',{name:/外部\.md 文件不可用/}).isDisabled(),true)
    await reader.getByRole('button',{name:'清空记录'}).click()
    await reader.getByText('还没有临时打开的笔记。').waitFor()
    assert.deepEqual(await methods.get('readerRecent')(),[])
    assert.equal(await fs.readFile(temp+'.old','utf8'),outside)
    assert.equal(await reader.getByRole('button',{name:'查看原图：越界图片'}).count(),0)
    assert.deepEqual(outbound,[]);assert.deepEqual(errors,[])
    console.log('PASS: project and temporary reader, draft and viewport retention, outline, links, offline local images and persisted valid/missing recents.')
  }finally{await browser?.close();server.close();await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
