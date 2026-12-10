const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {createServer}=require('node:http')
const {chromium}=require('playwright')
const {Workspace}=require('../src/workspace.cjs')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-formula-'))
  const root=path.join(tmp,'数学手账')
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
    const file=path.join(root,'公式笔记.md'),original='# 小小数学手账\n\n把想法写成公式。\n\n## 一组矩阵例子\n\n在下面写下矩阵。 \n'
    await fs.writeFile(file,original)
    const workspace=new Workspace(path.join(tmp,'projects.json'));await workspace.add(root)
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage']})
    const page=await browser.newPage({viewport:{width:1330,height:820},reducedMotion:'reduce'})
    page.setDefaultTimeout(6500)
    const errors=[],exports={};page.on('pageerror',error=>errors.push(error.message))
    await page.exposeFunction('formulaSmokeBridge',async(method,args)=>{
      try{
        if(method==='exportDocument'){exports[args[0]]=args[2];return {ok:true,value:{name:'公式笔记.'+args[0]}}}
        return {ok:true,value:await workspace[method](...args)}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','exportDocument'].map(key=>[key,(...args)=>window.formulaSmokeBridge(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#tree-files').getByRole('button',{name:'公式笔记.md',exact:true}).click()
    const visual=page.locator('#editor .ProseMirror').first()
    const dialog=page.getByRole('dialog',{name:'公式手写板'})
    const button=(name,parent=page)=>parent.getByRole('button',{name,exact:true})
    const field=name=>dialog.getByRole('textbox',{name,exact:true})
    const insert=button('插入公式',dialog)
    const open=async()=>{
      await button('段落').click()
      await page.getByRole('menuitem',{name:'公式手写板…',exact:true}).click()
      await dialog.waitFor()
    }
    const apply=async()=>{await insert.click();await dialog.waitFor({state:'hidden'})}
    await visual.getByText('把想法写成公式。',{exact:true}).click()
    await page.keyboard.press('End')
    await open()
    assert.equal(await insert.isDisabled(),true)
    await field('分子').fill('x^2')
    await field('分母').fill('\\href{https://example.com}{x}')
    assert.equal(await insert.isDisabled(),true)
    await field('分母').fill('1+\\sqrt{y}')
    await dialog.locator('.katex').waitFor()
    await apply()
    const inline=visual.locator('[data-type="math_inline"]')
    await inline.waitFor()
    assert.equal(await inline.getAttribute('data-value'),'\\frac{x^2}{1+\\sqrt{y}}')
    assert.equal(await fs.readFile(file,'utf8'),original,'insert does not save')
    await visual.focus();await page.keyboard.press('Control+z')
    await inline.waitFor({state:'detached'})
    await visual.getByText('把想法写成公式。',{exact:true}).click();await page.keyboard.press('End')
    await open()
    await field('分子').fill('x^2');await field('分母').fill('1+\\sqrt{y}')
    await apply()
    await inline.waitFor()
    await visual.getByText('在下面写下矩阵。',{exact:false}).click()
    await open()
    await button('根号',dialog).click()
    await field('被开方数').fill('25')
    await dialog.getByRole('radio',{name:'块级公式'}).check()
    await apply()
    const visualBlock=visual.locator('.katex-display')
    await visualBlock.waitFor({state:'attached'})
    await visual.focus();await page.keyboard.press('Control+z')
    await visualBlock.waitFor({state:'detached'})
    await page.locator('#split').click()
    const source=page.locator('#source-pane .cm-content'),preview=page.locator('#preview')
    await source.focus();await page.keyboard.press('Control+End')
    await open()
    await button('矩阵',dialog).click()
    await dialog.getByRole('radio',{name:'块级公式'}).check()
    for(const [at,value] of [['第 1 行第 1 列','a'],['第 1 行第 2 列','b'],['第 2 行第 1 列','c'],['第 2 行第 2 列','d']]){
      await field(at).fill(value)
    }
    await dialog.locator('.katex-display').waitFor()
    if(process.env.FORMULA_SCREENSHOT){await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:process.env.FORMULA_SCREENSHOT,animations:'disabled'})}
    await apply()
    await preview.locator('.note-math-block .katex-display').waitFor()
    await button('保存').click();await page.getByText('✓ 已保存',{exact:true}).waitFor()
    const stored=await fs.readFile(file,'utf8')
    assert.ok(stored.includes('$\\frac{x^2}{1+\\sqrt{y}}$'),'standard inline math saved')
    assert.ok(stored.includes('$$\n\\begin{bmatrix}a & b \\\\ c & d\\end{bmatrix}\n$$'),'standard block math saved')
    await page.reload()
    await preview.locator('.note-math-block .katex-display').waitFor()
    await button('导出笔记').click()
    await page.getByRole('dialog',{name:'导出当前笔记'}).getByRole('button',{name:/导出 HTML/}).click()
    await page.getByText('已导出 公式笔记.html。',{exact:true}).waitFor()
    assert.match(exports.html,/<mfrac>/)
    assert.match(exports.html,/<mtable(?:\s|>)/)
    assert.deepEqual(errors,[])
    console.log('PASS: formula builder live KaTeX, validation, visual attach/undo, split matrix, standard LaTeX disk/reopen and MathML HTML export.')
  }finally{
    await browser?.close()
    server.close()
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
