const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const { Workspace }=require('../src/workspace.cjs')
const { DraftVault,registerDraftActions }=require('../src/draft-vault.cjs')
const {openPromise}=require('yauzl')
const {buffer}=require('node:stream/consumers')
const imageName='img-00000000-0000-4000-8000-000000000000.png'
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/mOQAAAAASUVORK5CYII=','base64')
async function fixture(t,limits){
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'vault-'));t.after(()=>fs.rm(tmp,{recursive:true,force:true}))
 const folder=path.join(tmp,'notes');await fs.mkdir(folder)
 const workspace=new Workspace(path.join(tmp,'projects.json'))
 const p=await workspace.add(folder),file=path.join(folder,'今天.md'),vaultPath=path.join(tmp,'private')
 await fs.writeFile(file,'原稿')
 const base=await workspace.read(p.id,'今天.md')
 const v=()=>new DraftVault(vaultPath,id=>workspace.projects().some(x=>x.id===id),limits)
 const snapshot={base:base.text,version:base.version,text:'草稿\n\n![](assets/'+imageName+')',mode:'split',images:[{name:imageName,data:png.toString('base64')}]}
 return {file,folder,workspace,p,v,snapshot,vaultPath}
}
test('fresh process can recover text and images without any note or assets write',async t=>{
 const {file,folder,p,v,snapshot,workspace}=await fixture(t)
 await v().put(p.id,'今天.md',snapshot)
 const list=await v().list()
 assert.deepEqual(list.map(x=>[x.project,x.rel,x.images]),[[p.id,'今天.md',1]])
 assert.equal(Object.hasOwn(list[0],'text'),false)
 assert.deepEqual(await v().get(p.id,'今天.md'),snapshot)
 assert.equal(await fs.readFile(file,'utf8'),'原稿')
 await assert.rejects(fs.access(path.join(folder,'assets')),{code:'ENOENT'})
 await fs.writeFile(file,'别人刚保存的版本')
 const recovered=await v().get(p.id,'今天.md')
 await assert.rejects(workspace.save(p.id,'今天.md',recovered.version,recovered.text,[{name:imageName,bytes:png}]),{code:'CONFLICT'})
 assert.equal(await fs.readFile(file,'utf8'),'别人刚保存的版本')
})
test('vault persists orphaned drafts but never trusts escaping paths or unknown projects',async t=>{
 const {p,v,snapshot}=await fixture(t),vault=v()
 await vault.put(p.id,'不见了/今天.md',snapshot)
 await assert.rejects(vault.get('other','不见了/今天.md'),{code:'INVALID'})
 await assert.rejects(vault.put(p.id,'../今天.md',snapshot),{code:'INVALID'})
 assert.equal((await vault.list()).length,1)
 await vault.remove(p.id,'不见了/今天.md')
 assert.deepEqual(await vault.list(),[])
})
test('quota and bad image writes do not replace valid backup',async t=>{
 const {p,v,snapshot}=await fixture(t,{recordLimit:1}),vault=v()
 await vault.put(p.id,'今天.md',snapshot)
 await assert.rejects(vault.put(p.id,'别的.md',snapshot),{code:'LIMIT'})
 await assert.rejects(vault.put(p.id,'今天.md',{...snapshot,images:[{name:imageName,data:'X'}]}),{code:'IMAGE'})
 assert.deepEqual(await vault.get(p.id,'今天.md'),snapshot)
})
test('startup removes abandoned vault temp files without expiring recoverable drafts',async t=>{
 const {p,v,snapshot,vaultPath}=await fixture(t),vault=v()
 await vault.put(p.id,'今天.md',snapshot)
 const item=(await fs.readdir(vaultPath)).find(x=>x.endsWith('.draft'))
 const abandoned=item+'.00000000-0000-4000-8000-000000000000.tmp'
 await fs.writeFile(path.join(vaultPath,abandoned),'interrupted')
 await fs.writeFile(path.join(vaultPath,'other.tmp'),'unrelated')
 const location=path.join(vaultPath,item),body=await fs.readFile(location,'utf8'),nl=body.indexOf('\n')
 const metadata=JSON.parse(body.slice(0,nl));metadata.updated=1
 await fs.writeFile(location,JSON.stringify(metadata)+body.slice(nl))
 await fs.utimes(location,new Date(0),new Date(0))
 const rows=await v().list()
 assert.equal(rows.length,1)
 assert.deepEqual(await fs.readdir(vaultPath).then(x=>x.sort()),[item,'other.tmp'].sort())
 assert.deepEqual(await v().get(p.id,'今天.md'),snapshot)
})

test('file identity survives a vault round trip, malformed identity cannot replace it',async t=>{
 const {p,v,snapshot}=await fixture(t),vault=v(),doc={...snapshot,identity:'a'.repeat(64)}
 await vault.put(p.id,'今天.md',doc)
 assert.deepEqual(await vault.get(p.id,'今天.md'),doc)
 await assert.rejects(vault.put(p.id,'今天.md',{...doc,identity:'broken'}),{code:'INVALID'})
 assert.deepEqual(await vault.get(p.id,'今天.md'),doc)
})

async function orphanFixture(t){
 const {p,v,snapshot,vaultPath,file,folder}=await fixture(t)
 const rel='日记/今天.md',id=p.id
 await v().put(id,rel,snapshot)
 const archive=path.join(path.dirname(folder),'草稿.zip')
 const state={registered:false,picked:archive,calls:0}
 const vault=new DraftVault(vaultPath,key=>key===id&&state.registered)
 const actions={}
 registerDraftActions((name,handler)=>actions[name]=handler,vault,{
   privateRoot:vaultPath,saveArchive:async()=>{state.calls++;return state.picked}
 })
 return {id,rel,actions,state,archive,vault,vaultPath,snapshot,file,v}
}
test('lost registrations expose only a separate read-only recovery route',async t=>{
 const {id,rel,actions,state,vault,snapshot}=await orphanFixture(t)
 assert.deepEqual(await vault.list(),[])
 const rows=await actions.draftList()
 assert.equal(rows.length,1)
 const [row]=rows
 assert.deepEqual(row,{project:id,rel,updated:row.updated,images:1,orphan:true})
 assert.deepEqual(await actions.draftOrphanRead(id,rel),{text:snapshot.text})
 await assert.rejects(actions.draftGet(id,rel),{code:'INVALID'})
 await assert.rejects(actions.draftPut(id,rel,snapshot),{code:'INVALID'})
 await assert.rejects(actions.draftRemove(id,rel),{code:'INVALID'})
 await assert.rejects(actions.draftOrphanRead(id,'../越界.md'),{code:'INVALID'})
 state.registered=true
 await assert.rejects(actions.draftOrphanRead(id,rel),{code:'INVALID'})
 await assert.rejects(actions.draftOrphanExport(id,rel),{code:'INVALID'})
 assert.equal(state.calls,0)
 assert.deepEqual(await actions.draftGet(id,rel),snapshot)
 assert.deepEqual(await actions.draftList(),await vault.list())
})
test('orphan export only publishes the draft and staged images after choosing a fresh destination',async t=>{
 const {id,rel,actions,state,archive,vaultPath,snapshot,file,v}=await orphanFixture(t)
 state.picked=null
 assert.equal(await actions.draftOrphanExport(id,rel),null)
 await assert.rejects(fs.access(archive),{code:'ENOENT'})
 state.picked=path.join(vaultPath,'不写入.zip')
 await assert.rejects(actions.draftOrphanExport(id,rel),{code:'INVALID'})
 state.picked=archive
 assert.deepEqual(await actions.draftOrphanExport(id,rel),{filename:'草稿.zip',imageCount:1})
 const zip=await openPromise(archive,{lazyEntries:true}),entries=new Map()
 try{
   for await(const item of zip.eachEntry())entries.set(item.fileName,await buffer(await zip.openReadStreamPromise(item)))
 }finally{zip.close()}
 assert.deepEqual(entries,new Map([['恢复的笔记.md',Buffer.from(snapshot.text)],['assets/'+imageName,png]]))
 await assert.rejects(actions.draftOrphanExport(id,rel),{code:'EXISTS'})
 assert.equal(await fs.readFile(file,'utf8'),'原稿')
 assert.deepEqual(await v().get(id,rel),snapshot)
})
test('orphan read and export reject mismatched headers and invalid image data before opening a picker',async t=>{
 const {id,rel,actions,state,vaultPath,snapshot}=await orphanFixture(t)
 const name=(await fs.readdir(vaultPath)).find(x=>x.endsWith('.draft'))
 const file=path.join(vaultPath,name),[header,body]=(await fs.readFile(file,'utf8')).split('\n')
 const alias=path.join(vaultPath,'unexpected-copy')
 await fs.link(file,alias)
 await assert.rejects(actions.draftOrphanRead(id,rel),{code:'INVALID'})
 await fs.unlink(alias)
 await fs.writeFile(file,JSON.stringify({...JSON.parse(header),project:'other'})+'\n'+body)
 assert.deepEqual(await actions.draftList(),[])
 await assert.rejects(actions.draftOrphanRead(id,rel),{code:'INVALID'})
 await fs.writeFile(file,header+'\n'+JSON.stringify({...snapshot,images:[{name:'../outside.png',data:png.toString('base64')}]}))
 await assert.rejects(actions.draftOrphanExport(id,rel),{code:'IMAGE'})
 assert.equal(state.calls,0)
})
