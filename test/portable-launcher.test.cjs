const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {spawnSync,execFileSync}=require('node:child_process')
const {manifest,payload}=require('../scripts/portable/build.cjs')

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inspiration-launch-test-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}))
  const source=path.join(dir,'source'),resources=path.join(source,'resources')
  fs.mkdirSync(resources,{recursive:true})
  const asar=path.join(resources,'app.asar'),exe=path.join(source,'Inspiration Notes.exe')
  fs.writeFileSync(asar,'first')
  return {dir,source,asar,exe}
}

test('portable identity ignores mtimes but detects equal-size changes within one release',async t=>{
  const {source,asar,exe}=fixture(t)
  await assert.rejects(manifest(source,'1.0.0'),/Inspiration Notes.exe/)
  fs.writeFileSync(exe,'app')
  const first=await manifest(source,'1.0.0')
  fs.utimesSync(asar,1,2)
  assert.deepEqual(await manifest(source,'1.0.0'),first)
  assert.notEqual((await manifest(source,'1.0.1')).text,first.text)
  fs.writeFileSync(asar,'other')
  assert.notEqual((await manifest(source,'1.0.0')).text,first.text)
})

test('Windows launcher stages, reuses, rolls back, upgrades and repairs without touching notes',
  {skip:process.platform!=='win32',timeout:45000},async t=>{
    const {dir,source,asar,exe}=fixture(t)
    const csc=path.join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe')
    const runtime=path.join(dir,'Inspiration.runtime')
    const app=path.join(runtime,'app'),stage=path.join(runtime,'staging'),previous=path.join(runtime,'previous')
    const file=path.join(app,'resources/app.asar'),note=path.join(dir,'灵感 笔记.md')
    fs.writeFileSync(note,'# 保留')
    function compile(output,main,extra=[]){
      execFileSync(csc,['/nologo','/platform:x64','/codepage:65001','/reference:System.Windows.Forms.dll',
        '/reference:System.IO.Compression.dll','/main:'+main,'/out:'+output,...extra,
        path.join(__dirname,'../scripts/portable/Launcher.cs'),path.join(__dirname,'portable-fixture.cs')],{windowsHide:true})
    }
    compile(exe,'Sample')
    const launcher=path.join(dir,'灵感 测试.exe')
    async function pack(bad=false){
      const {index,archive}=await payload(source,dir,'1.0.0')
      if(bad)fs.writeFileSync(index,fs.readFileSync(index,'utf8').replace(/^[a-f0-9]{64}(?=\t5\tresources\/app.asar)/m,'0'.repeat(64)))
      compile(launcher,'Probe',['/resource:'+index+',index','/resource:'+archive+',payload'])
    }
    function run(code=0,args=[],env={}){
      const r=spawnSync(launcher,args,{env:{...process.env,...env},encoding:'utf8',windowsHide:true,timeout:8000})
      assert.equal(r.status,code,String(r.error||r.stderr||r.stdout))
      return r.stdout.trim()
    }
    await pack()
    const args=[note,'a"b','C:\\a b\\','']
    assert.equal(run(0,args),'正在准备灵感')
    assert.equal(fs.readFileSync(path.join(dir,'args.txt'),'utf8'),args.join('\r\n')+'\r\n')
    fs.utimesSync(file,1,2)
    assert.equal(run(),'')
    assert.equal(fs.statSync(file).mtimeMs,2000)
    // A second instance exits without a window as soon as it hands off its file.
    for(const delay of [0,6,14,21,24,29,43,48]){
      assert.equal(run(0,['handoff',String(delay)]),'')
    }
    fs.writeFileSync(asar,'other')
    await pack(true)
    run(3)
    assert.equal(fs.readFileSync(file,'utf8'),'first')
    await pack()
    run(2,[],{NOTES_TEST_CANCEL:'1'})
    assert.equal(fs.existsSync(stage),false)
    run(4,['fail'])
    assert.equal(fs.readFileSync(file,'utf8'),'first')
    assert.equal(run(),'正在升级灵感')
    assert.equal(fs.readFileSync(file,'utf8'),'other')
    fs.writeFileSync(file,'error')
    assert.equal(run(),'正在修复灵感')
    assert.equal(fs.readFileSync(file,'utf8'),'other')
    fs.renameSync(app,previous)
    fs.mkdirSync(stage)
    fs.copyFileSync(path.join(previous,'.inspiration-release'),path.join(stage,'.inspiration-release'))
    assert.equal(run(),'')
    assert.equal(fs.existsSync(stage),false)
    assert.equal(fs.existsSync(previous),false)
    assert.equal(fs.readFileSync(file,'utf8'),'other')
    assert.equal(fs.readFileSync(note,'utf8'),'# 保留')
  })
