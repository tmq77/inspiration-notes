const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {Workspace}=require('../src/workspace.cjs')
const {revealInManager,registerNavigationActions}=require('../src/reveal.cjs')
async function fixture(t){
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'project-nav-'));t.after(()=>fs.rm(tmp,{recursive:true,force:true}))
 const a=path.join(tmp,'one'),b=path.join(tmp,'two');await fs.mkdir(a);await fs.mkdir(b)
 const w=new Workspace(path.join(tmp,'projects.json'));const A=await w.add(a),B=await w.add(b)
 for(const folder of ['日记','会议','.hidden'])await fs.mkdir(path.join(a,folder))
 for(const name of ['日记/今天.md','会议/今天.md','.hidden/藏.md','其他.txt'])await fs.writeFile(path.join(a,name),'正文不读取')
 await fs.writeFile(path.join(b,'隔离.md'),'B')
 if(process.platform!=='win32')await fs.symlink(b,path.join(a,'shortcut'),'dir')
 return {w,A,B,a}
}
test('bounded index lists only files in the authorized project, skips hidden and symlink trees',async t=>{
 const {w,A,B}=await fixture(t)
 const result=await w.notePaths(A.id);assert.equal(result.truncated,false)
 assert.deepEqual(result.paths.sort(),['会议/今天.md','日记/今天.md'])
 assert.deepEqual((await w.notePaths(B.id)).paths,['隔离.md'])
 await assert.rejects(w.notePaths('missing'),{code:'INVALID'})
})
test('shell calls receive the exact resolved note or directory, never a fallback on stale/escaping paths',async t=>{
 const {w,A,a}=await fixture(t);const seen=[]
 const shell={showItemInFolder:f=>{seen.push(['file',f])},openPath:async f=>{seen.push(['dir',f]);return ''}}
 await revealInManager(w,shell,A.id,'会议/今天.md','file')
 await revealInManager(w,shell,A.id,'日记','dir')
 await revealInManager(w,shell,A.id,'','dir')
 assert.deepEqual(seen,[['file',path.join(A.root,'会议','今天.md')],['dir',path.join(A.root,'日记')],['dir',A.root]])
 await fs.rm(path.join(a,'会议','今天.md'))
 await assert.rejects(revealInManager(w,shell,A.id,'会议/今天.md','file'),{code:'ENOENT'})
 await assert.rejects(revealInManager(w,shell,A.id,'../two','dir'),{code:'INVALID'})
 if(process.platform!=='win32')await assert.rejects(revealInManager(w,shell,A.id,'shortcut','dir'),{code:'INVALID'})
 assert.equal(seen.length,3)
 await assert.rejects(revealInManager(w,{openPath:async()=> 'error'},A.id,'','dir'),{code:'REVEAL'})
})

test('desktop bridge registers bounded navigation, clipboard and reveal under the renderer channel names',async t=>{
 const {w,A}=await fixture(t),actions=new Map(),copied=[],shown=[]
 registerNavigationActions((name,fn)=>actions.set(name,fn),{
  workspace:w,shell:{showItemInFolder:p=>shown.push(p)},clipboard:{writeText:text=>copied.push(text)}
 })
 assert.deepEqual([...actions.keys()],['notePaths','searchNotes','cancelSearch','directoryMarkdown','reveal','copyText'])
 assert.equal((await actions.get('notePaths')(A.id)).paths.length,2)
 await actions.get('reveal')(A.id,'会议/今天.md','file')
 actions.get('copyText')('[今天](./今天.md)')
 assert.throws(()=>actions.get('copyText')({}),{code:'INVALID'})
 assert.deepEqual(shown,[path.join(A.root,'会议','今天.md')])
 assert.deepEqual(copied,['[今天](./今天.md)'])
})
