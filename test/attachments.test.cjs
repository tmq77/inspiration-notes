const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {Workspace}=require('../src/workspace.cjs')
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XnFYAAAAASUVORK5CYII=','base64')
const title=n=>'img-00000000-0000-4000-8000-00000000000'+n+'.png'
const ref=n=>'![](assets/'+title(n)+')'
const asset=(n,data=png)=>({name:title(n),bytes:Uint8Array.from(data)})
async function setup(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'notes-images-'))
 t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const project=path.join(root,'project')
 await fs.mkdir(project)
 const w=new Workspace(path.join(root,'projects.json'))
 const {id}=await w.add(project)
 await w.mkdir(id,'','日记');await w.create(id,'日记','今天')
 return {w,id,project,rel:'日记/今天.md',assets:path.join(project,'日记','assets')}
}
test('saves two staged byte streams beside the note and can read them back',async t=>{
 const {w,id,rel,assets}=await setup(t)
 await assert.rejects(fs.stat(assets),{code:'ENOENT'})
 const {version}=await w.read(id,rel)
 await w.save(id,rel,version,ref(1)+'\n\n'+ref(2),[asset(1),asset(2)])
 assert.deepEqual(await fs.readdir(assets),[title(1),title(2)])
 assert.deepEqual(await fs.readFile(path.join(assets,title(1))),png)
 assert.match(await w.image(id,rel,'assets/'+title(2)),/^data:image\/png;base64,/)
 assert.equal((await w.read(id,rel)).text,ref(1)+'\n\n'+ref(2))
 await w.relocate(id,'日记','dir','','新日记')
 assert.match(await w.image(id,'新日记/今天.md','assets/'+title(2)),/^data:image\/png;base64,/)

})
test('collision does not overwrite existing image and rolls back earlier images in the batch',async t=>{
 const {w,id,rel,assets}=await setup(t)
 await fs.mkdir(assets)
 await fs.writeFile(path.join(assets,title(2)),'original')
 const {version}=await w.read(id,rel)
 await assert.rejects(w.save(id,rel,version,ref(1)+'\n\n'+ref(2),[asset(1),asset(2)]),{code:'EEXIST'})
 assert.equal(await fs.readFile(path.join(assets,title(2)),'utf8'),'original')
 await assert.rejects(fs.stat(path.join(assets,title(1))),{code:'ENOENT'})
 assert.equal((await w.read(id,rel)).text,'')
})
test('stale drafts and disguised invalid images leave no asset folder',async t=>{
 const {w,id,rel,assets,project}=await setup(t)
 const {version}=await w.read(id,rel)
 await assert.rejects(w.save(id,rel,version,ref(1),[asset(1,Buffer.from('<svg>'))]),{code:'IMAGE'})
 await fs.writeFile(path.join(project,rel),'external')
 await assert.rejects(w.save(id,rel,version,ref(1),[asset(1)]),{code:'CONFLICT'})
 await assert.rejects(fs.stat(assets),{code:'ENOENT'})
 assert.equal((await w.read(id,rel)).text,'external')
})
test('refuses unreferenced files, path-shaped names and a linked assets directory',async t=>{
 const {w,id,rel,assets,project}=await setup(t)
 const {version}=await w.read(id,rel)
 await assert.rejects(w.save(id,rel,version,'no image',[asset(1)]),{code:'IMAGE'})
 await assert.rejects(w.save(id,rel,version,ref(1),[{name:'../elsewhere.png',bytes:png}]),{code:'IMAGE'})
 if(process.platform!=='win32'){
  const target=path.join(project,'..','target');await fs.mkdir(target);await fs.symlink(target,assets)
  await assert.rejects(w.save(id,rel,version,ref(1),[asset(1)]),{code:'INVALID'})
  assert.deepEqual(await fs.readdir(target),[])
 }
})
