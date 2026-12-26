const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {spawn}=require('node:child_process')
const {setTimeout:delay}=require('node:timers/promises')
const {chromium}=require('playwright')
const pkg=require('../../package.json')

async function waitFor(read,description){
  const until=Date.now()+60000
  do{
    const result=await read()
    if(result)return result
    await delay(100)
  }while(Date.now()<until)
  throw Error('等待超时，'+description)
}

async function launch(dir,exe,profile,note){
  const portFile=path.join(profile,'DevToolsActivePort')
  const previous=await fs.readFile(portFile,'utf8').catch(()=>'')
  const started=Date.now()
  const child=spawn(exe,['--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0','--disable-gpu',note],{cwd:dir,windowsHide:true,stdio:'ignore',
    env:{...process.env,APPDATA:path.join(dir,'roaming'),LOCALAPPDATA:path.join(dir,'local')}})
  let browser,page,failure
  child.once('error',err=>{failure=err})
  try{
    const port=await waitFor(async()=>{
      if(failure)throw failure
      if(child.exitCode)throw Error('启动器退出码 '+child.exitCode)
      const current=await fs.readFile(portFile,'utf8').catch(()=>'')
      return current!==previous&&current.includes('/devtools/browser/')&&Number(current.split('\n')[0])
    },'启动免安装版')
    browser=await chromium.connectOverCDP('http://127.0.0.1:'+port)
    page=await waitFor(()=>browser.contexts().flatMap(c=>c.pages()).find(p=>p.url()==='inspiration://notes/index.html'),'打开工作台')
    await page.locator('.ProseMirror h1').getByText('免安装验收',{exact:true}).waitFor()
    await page.evaluate(()=>document.fonts.ready)
    console.log('笔记就绪',Date.now()-started,'ms')
  }finally{
    if(page&&!page.isClosed()){
      await page.evaluate(()=>window.close()).catch(()=>{})
      await waitFor(()=>page.isClosed(),'退出测试窗口')
    }
    await browser?.close()
    if(child.exitCode===null&&!failure)await waitFor(()=>child.exitCode!==null,'退出启动器')
  }
  assert.equal(child.exitCode,0)
  // Electron releases the single-instance lock after the window closes.
  await delay(1500)
}

async function main(){
  if(process.platform!=='win32')throw Error('免安装验收需要在 Windows 上执行')
  const filename='Inspiration-Notes-'+pkg.version+'-Windows-x64-Portable.exe'
  const source=path.resolve(__dirname,'../..',pkg.build.directories.output,filename)
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-portable-'))
  try{
    const profile=path.join(dir,'profile'),root=path.join(dir,'示例项目')
    await fs.mkdir(profile);await fs.mkdir(root)
    const exe=path.join(dir,'灵感 测试.exe'),note=path.join(root,'示例笔记.md')
    const sample='# 免安装验收\n\n确认原始笔记保持不变。\n'
    await fs.copyFile(source,exe)
    await fs.writeFile(note,sample)
    await fs.writeFile(path.join(profile,'projects.json'),JSON.stringify([{id:'sample',root}]))
    const app=path.join(dir,'Inspiration.runtime','app')
    const identity=async()=>Promise.all(['.inspiration-release','resources/app.asar','Inspiration Notes.exe'].map(async name=>{
      const {ino,birthtimeNs,mtimeNs,size}=await fs.stat(path.join(app,name),{bigint:true})
      assert.ok(size>0n)
      return {ino,birthtimeNs,mtimeNs,size}
    }))
    await launch(dir,exe,profile,note)
    const first=await identity()
    assert.equal(await fs.readFile(note,'utf8'),sample)
    await launch(dir,exe,profile,note)
    assert.deepEqual(await identity(),first)
    assert.equal(await fs.readFile(note,'utf8'),sample)
    console.log('PASS 免安装首次解包、二次启动复用、示例笔记不变')
  }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:400})}
}
main().catch(error=>{console.error(error);process.exitCode=1})
