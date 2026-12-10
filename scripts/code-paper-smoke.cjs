const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerProjectAppearance}=require('../src/project-appearance.cjs')
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-code-paper-')),root=path.join(tmp,'演示笔记')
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
    await fs.mkdir(root)
    const file=path.join(root,'代码与提示.md'),header='---\ntags: [示例] # 保留原样\n---\n'
    const guard='<div>原样保留</div>'
    const intro='# 开发札记\n\n下面是一份演示配置，默认使用本地模式。行内示例：`local`。\n\n'
    const snippet='~~~yaml\n# 应用配置\nservice:\n  name: "notebook"\n  enabled: true\n  retries: 3\n~~~\n\n'
    const top=header+intro+snippet+'> [!NOTE]\n> 这份示例配置仅在本机生效。\n\n'
    const filler=Array.from({length:24},(_,i)=>'这是用来检查滚动定位的示例段落 '+(i+1)+'。').join('\n\n')
    const end='> [!WARNING]\n\n> [!TIP]\n> 已有正文。\n\n行内输入：\n\n逐键输入：\n\n围栏输入：\n'
    const original=top+filler+'\n\n'+guard+'\n\n'+end
    await fs.writeFile(file,original)
    const ws=new Workspace(path.join(tmp,'settings.json')),project=await ws.add(root)
    const actions=new Map();registerProjectAppearance((key,fn)=>actions.set(key,fn),{workspace:ws})
    await actions.get('projectAppearanceWrite')(project.id,null,{name:'演示笔记',paper:'system',color:'',glyph:'code',pins:[],colors:[],translucency:0,grain:false})
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1320,height:810},reducedMotion:'no-preference',colorScheme:'light'})
    page.setDefaultTimeout(5000)
    const errors=[],failures=[]
    const check=async(name,callback)=>{
      try{await callback()}catch(e){failures.push(name+': '+e.message)}
    }
    page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{
        const value=await (actions.get(method)??ws[method].bind(ws))(...args)
        return {ok:true,value:method==='projects'?value.map(x=>({...x,root:'D:/Notes/演示笔记'})):value}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      localStorage.setItem('inspiration.theme.v1',JSON.stringify({version:1,style:'soft',id:'mist',seed:'#52678e'}))
      window.notes=Object.fromEntries(['projects','list','read','save','image','projectAppearanceRead'].map(k=>[k,(...args)=>window.notesSmoke(k,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.getByRole('button',{name:'代码与提示.md',exact:true}).click()
    const visual=page.locator('#editor .paper > .milkdown > .ProseMirror')
    const existing=visual.locator('.milkdown-code-block').first(),code=existing.locator('.cm-editor')
    const color=(locator,field,pseudo=null)=>locator.evaluate((el,{field,pseudo})=>{
      const ctx=document.createElement('canvas').getContext('2d')
      ctx.fillStyle=getComputedStyle(el,pseudo)[field]
      ctx.fillRect(0,0,1,1)
      return Array.from(ctx.getImageData(0,0,1,1).data)
    },{field,pseudo})
    await check('浅色代码区不能是深黑',async()=>{
      await code.waitFor()
      assert.ok((await color(code,'backgroundColor')).slice(0,3).every(x=>x>215),'代码区仍是深色')
      assert.ok((await color(code.locator('.cm-gutters'),'backgroundColor')).slice(0,3).every(x=>x>215),'行号区未跟随浅色纸面')
      assert.equal(await existing.evaluate(el=>el.getAnimations().length),0,'已存在的代码块不应重新播放动画')
    })
    await check('点击六点拖动柄后代码仍可读',async()=>{
      await code.locator('.cm-line').first().hover()
      const handle=page.locator('.milkdown-block-handle .operation-item:not(.add)')
      await handle.click()
      await existing.locator('.cm-content').getByText('service',{exact:true}).waitFor()
      assert.equal(await existing.evaluate(el=>el.classList.contains('selected')),true,'拖动柄应选中代码块')
      const span=code.locator('.cm-line span').first()
      const light=rgb=>rgb.slice(0,3).reduce((val,c,i)=>{
        const s=c/255
        return val+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4)
      },0)
      const fg=await color(span,'color','::selection'),bg=await color(code,'backgroundColor')
      const [lo,hi]=[light(fg),light(bg)].sort((a,b)=>a-b)
      assert.ok((hi+.05)/(lo+.05)>=4.5,'拖动柄选区下代码字色与底色反差不够')
      await code.locator('.cm-line').first().click()
    })
    if(process.env.CODE_PAPER_SCREENSHOT){
      await existing.hover()
      await page.screenshot({path:process.env.CODE_PAPER_SCREENSHOT,animations:'disabled',clip:{x:0,y:0,width:1320,height:490}})
    }
    await check('跟随项目纸面并保留深色可读性',async()=>{
      const lightColor=await color(code,'backgroundColor')
      await page.emulateMedia({colorScheme:'dark'})
      await page.waitForFunction(()=>document.querySelector('#editor').dataset.projectPaper==='dark')
      const darkColor=await color(code,'backgroundColor')
      assert.ok(darkColor.slice(0,3).every((x,i)=>x<lightColor[i]-110))
      assert.ok((await color(code.locator('.cm-line span').first(),'color')).slice(0,3).every(x=>x>145))
      await page.emulateMedia({colorScheme:'light'})
      await page.waitForFunction(()=>document.querySelector('#editor').dataset.projectPaper==='light')
      assert.deepEqual(await color(code,'backgroundColor'),lightColor)
    })
    await check('已有行内代码标记',async()=>assert.equal(await visual.locator('p > code').first().textContent(),'local'))
    await check('空警告框可点击编辑且位置不跳顶',async()=>{
      const warning=visual.locator('[data-note-callout=warning]')
      await warning.scrollIntoViewIfNeeded()
      const top=()=>warning.evaluate(el=>el.closest('.pane').scrollTop)
      const before=await top()
      assert.ok(before>300)
      await warning.locator('.callout-heading').click()
      await page.keyboard.insertText('补充警告内容。')
      await warning.locator('.callout-body').getByText('补充警告内容。',{exact:true}).waitFor()
      assert.ok(Math.abs(await top()-before)<90,'点击后正文离开当前滚动位置')
      const tip=visual.locator('[data-note-callout=tip] .callout-body').getByText('已有正文。')
      await tip.click()
      await page.keyboard.press('End')
      await page.keyboard.insertText('继续编辑。')
      await visual.locator('[data-note-callout=tip]').getByText('已有正文。继续编辑。',{exact:true}).waitFor()
    })
    await check('第二个反引号立即显示行内代码',async()=>{
      await visual.getByText('行内输入：',{exact:true}).click()
      await page.keyboard.press('End')
      await page.keyboard.insertText('`c`')
      const inline=visual.locator('p > code').filter({hasText:/^c$/})
      await inline.waitFor()
      assert.equal(await inline.evaluate(el=>el.parentElement.textContent),'行内输入：c')
      assert.ok((await color(inline,'backgroundColor'))[3]>0,'行内代码缺少可见底色')
      await page.keyboard.type(' next')
      assert.equal(await inline.textContent(),'c','后续文字不应继续带代码样式')
      await visual.getByText('逐键输入：',{exact:true}).click()
      await page.keyboard.press('End')
      await page.keyboard.type('`also`')
      await visual.locator('p > code').filter({hasText:/^also$/}).waitFor()
      assert.equal(await visual.locator('p > code').filter({hasText:/^also$/}).count(),1)
    })
    await check('回车建代码块时柔和过渡，立即可键入',async()=>{
      await visual.getByText('围栏输入：',{exact:true}).click()
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await page.keyboard.type('```')
      assert.equal(await visual.locator('.milkdown-code-block').count(),1)
      await page.evaluate(()=>document.addEventListener('animationstart',e=>{
        if(e.target.closest('.milkdown-code-block'))document.body.dataset.sawCodeAnimation='yes'
      }))
      await page.keyboard.press('Enter')
      await page.keyboard.type('live')
      const added=visual.locator('.milkdown-code-block').last()
      await added.locator('.cm-content').getByText('live',{exact:true}).waitFor()
      await page.waitForFunction(()=>document.body.dataset.sawCodeAnimation==='yes')
      await page.emulateMedia({reducedMotion:'reduce'})
      await visual.getByText('围栏输入：',{exact:true}).click()
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await page.keyboard.type('```')
      await page.evaluate(()=>delete document.body.dataset.sawCodeAnimation)
      await page.keyboard.press('Enter')
      await page.keyboard.type('still editable')
      await visual.locator('.milkdown-code-block .cm-content').getByText('still editable',{exact:true}).waitFor()
      assert.equal(await page.locator('body').getAttribute('data-saw-code-animation'),null)
    })
    await check('现有 Markdown 不会被改写；保存含新内容',async()=>{
      assert.equal(await fs.readFile(file,'utf8'),original)
      await page.keyboard.press('Control+s')
      await page.getByText('✓ 已保存',{exact:true}).waitFor()
      const saved=await fs.readFile(file,'utf8')
      assert.ok(saved.startsWith(top))
      assert.ok(saved.includes(guard))
      assert.match(saved,/> \[!WARNING\][\s\S]{0,40}> 补充警告内容。/)
      assert.ok(saved.includes('行内输入：`c` next'))
      await page.reload()
      await page.getByRole('button',{name:'代码与提示.md',exact:true}).click()
      await visual.locator('[data-note-callout=warning] .callout-body').getByText('补充警告内容。',{exact:true}).waitFor()
      await visual.locator('p > code').filter({hasText:/^c$/}).waitFor()
    })
    assert.deepEqual(errors,[])
    assert.deepEqual(failures,[])
    console.log('PASS code paper palette, editable callouts, inline code, fence motion and protected Markdown')
  }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
