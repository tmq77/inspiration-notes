const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const fs=require('node:fs/promises')
const path=require('node:path')

const fixture=`<!doctype html><html lang="zh"><meta charset="utf-8">
<link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/side-reference.css">
<style>body{height:100dvh;display:grid;grid-template-rows:1fr}.smoke-editor{min-width:0;background:#eaeaea;overflow:auto}.smoke-read-pad{min-height:1800px}</style>
<div class="editor-stage" id="editor-stage"><div class="editor smoke-editor"><button id="launcher">打开在右侧</button><textarea aria-label="编辑手账">要保留的草稿</textarea><div class="smoke-read-pad"></div></div></div>
<script type="module">
import {mountSideReference} from './side-reference.mjs'
const heading=(text)=>Object.assign(document.createElement('h2'),{textContent:text})
window.pending=new Map()
window.dirtyFile=''
const reader=mountSideReference({
  hasDraft:(id,file)=>id==='project'&&file===window.dirtyFile,
  stage:document.getElementById("editor-stage"), read:(_,file)=>file==='立即.md'?Promise.resolve({text:'# 立即显示'}):new Promise((resolve,reject)=>pending.set(file,{resolve,reject})),
  render:(article,text)=>{let p=heading(text.slice(2));let a=Object.assign(document.createElement('a'),{href:'/wrong-page',textContent:'不跳离应用'});let pad=Object.assign(document.createElement('div'),{className:'smoke-read-pad'});article.append(p,a,pad)}
})
window.reader=reader
window.openPane=(file)=>reader.open({id:'project'},file,{returnFocus:launcher})
launcher.addEventListener('click',()=>window.openPane('立即.md'))
</script>`

;(async()=>{
  const server=createServer(async(req,res)=>{
    const route=new URL(req.url,'http://localhost').pathname
    if(route==='/')return res.setHeader('Content-Type','text/html; charset=utf-8').end(fixture)
    if(!['/theme.css','/side-reference.css','/side-reference.mjs'].includes(route)){res.writeHead(404).end();return}
    try{const bytes=await fs.readFile(path.join(__dirname,'../src',route));res.setHeader('Content-Type',route.endsWith('.css')?'text/css':'text/javascript').end(bytes)}
    catch{res.writeHead(404).end()}
  })
  let browser
  try{
    await new Promise(done=>server.listen(0,'127.0.0.1',done))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1230,height:730}})
    page.setDefaultTimeout(3500)
    await page.goto('http://127.0.0.1:'+server.address().port)
    assert.equal(await page.evaluate(()=>typeof window.reader),'object','reference module mounts')
    const pane=page.getByRole('complementary',{name:'并排参考'})
    const editor=page.getByRole('textbox',{name:'编辑手账'})
    await page.locator('#launcher').click()
    await pane.getByRole('heading',{name:'立即显示'}).waitFor()
    assert.equal(await pane.getByRole('textbox').count(),0,'the second document is read-only')
    const version=pane.locator('.side-reference-kicker')
    assert.equal(await version.innerText(),'上次保存版')
    await page.evaluate(()=>{window.dirtyFile='立即.md';reader.updateState()})
    assert.match(await version.innerText(),/上次保存版.*有新草稿/)
    await page.evaluate(()=>{window.dirtyFile='别篇.md';reader.updateState()})
    assert.equal(await version.innerText(),'上次保存版')
    await page.evaluate(()=>{
      document.body.classList.add('window')
      document.body.dataset.focusMode='true'
      const style=document.createElement('style')
      style.textContent='.window[data-focus-mode=true]{grid-template-columns:minmax(0,1fr)}.window[data-focus-mode=true] .editor-stage{grid-template-columns:minmax(0,1fr)}'
      document.head.append(style)
    })
    const editRect=await page.locator('.smoke-editor').boundingBox()
    const paneRect=await pane.boundingBox()
    assert.ok(editRect.width>=650&&paneRect.x>=editRect.x+editRect.width-1&&paneRect.width>=250,'right reading pane remains usable without overlap in focus mode')
    const scroll=await pane.locator('.side-reference-scroll').evaluate(el=>{el.scrollTop=510;return el.scrollTop})
    assert.ok(scroll>=500)
    assert.equal(await page.locator('.smoke-editor').evaluate(el=>el.scrollTop),0,'reference and editor have separate scroll positions')
    await pane.getByRole('link',{name:'不跳离应用'}).click()
    assert.ok(page.url().endsWith('/'),'links cannot inadvertently navigate the application')
    await editor.focus();await page.keyboard.press('Escape')
    assert.ok(await pane.isVisible(),'Escape does not steal keyboard commands from the editor')
    await pane.getByRole('button',{name:'关闭并排参考'}).focus()
    await page.keyboard.press('Escape')
    assert.equal(await pane.count(),0)
    assert.equal(await page.evaluate(()=>document.activeElement.id),'launcher')
    assert.equal(await editor.inputValue(),'要保留的草稿')

    await page.evaluate(()=>{void openPane('旧.md');void openPane('新.md');pending.get('新.md').resolve({text:'# 新阅读'})})
    await pane.getByRole('heading',{name:'新阅读'}).waitFor()
    await page.evaluate(()=>pending.get('旧.md').resolve({text:'# 过时内容'}))
    assert.equal(await pane.getByText('过时内容').count(),0,'late reads cannot replace the latest reference')

    await page.evaluate(()=>{void openPane('稿件/新.md');pending.get('稿件/新.md').resolve({text:'# 搬家前'})})
    await pane.getByRole('heading',{name:'搬家前'}).waitFor()
    await page.evaluate(()=>{void reader.remap({id:'project'},'稿件','归档/2026');pending.get('归档/2026/新.md').resolve({text:'# 搬家后'})})
    await pane.getByRole('heading',{name:'搬家后'}).waitFor()
    await page.evaluate(()=>{
      void reader.reloadIf({id:'another-project'},['归档/2026/新.md'])
      void reader.reloadIf({id:'project'},['归档/2026/新.md'])
      pending.get('归档/2026/新.md').resolve({text:'# 修正后'})
    })
    await pane.getByRole('heading',{name:'修正后'}).waitFor()
    await page.evaluate(()=>{
      document.querySelector('.side-reference-scroll').scrollTop=350
      const file='归档/2026/新.md'
      void reader.reloadIf({id:'project'},new Set([file]))
      window.older=pending.get(file)
      void reader.reloadIf({id:'project'},[file])
    })
    assert.equal(await pane.locator('.side-reference-scroll').evaluate(el=>el.scrollTop),350)
    await page.evaluate(()=>pending.get('归档/2026/新.md').resolve({text:'# 第二次提交'}))
    await pane.getByRole('heading',{name:'第二次提交'}).waitFor()
    await page.evaluate(()=>window.older.resolve({text:'# 较早提交'}))
    assert.equal(await pane.getByText('较早提交').count(),0)
    assert.equal(await pane.locator('.side-reference-scroll').evaluate(el=>el.scrollTop),350)

    await page.setViewportSize({width:800,height:650})
    const narrowEditor=await page.locator('.smoke-editor').boundingBox()
    const narrowPane=await pane.boundingBox()
    assert.ok(narrowEditor.height>340&&narrowPane.y>=narrowEditor.y+narrowEditor.height-1,'on a narrow window the reference stacks below, not over the editor')

    await page.evaluate(()=>{void openPane('取消.md');reader.close();pending.get('取消.md').resolve({text:'# 不再显示'})})
    assert.equal(await pane.count(),0,'a late result cannot reopen a closed reference')
    assert.equal(await page.getByText('不再显示').count(),0)
    await page.evaluate(()=>{void openPane('错误.md');pending.get('错误.md').reject(new Error('无法读取'))})
    await pane.getByRole('alert').waitFor()
    assert.doesNotMatch(await version.innerText(),/上次保存版/)
    assert.equal(await pane.getByRole('heading',{name:'新阅读'}).count(),0)
    console.log('并排参考：布局、滚动、只读与链接、焦点、快速切换和关闭均通过')
  }finally{await browser?.close();await new Promise(done=>server.close(done))}
})().catch(e=>{console.error(e);process.exitCode=1})
