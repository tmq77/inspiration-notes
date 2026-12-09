const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {Workspace}=require('../src/workspace.cjs')
const {registerCitationActions}=require('../src/citations-ipc.cjs')

async function context(t){
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-citations-'))
  t.after(()=>fs.rm(folder,{recursive:true,force:true}))
  const root=path.join(folder,'project'), picked=path.join(folder,'import.bib')
  await fs.mkdir(root)
  const workspace=new Workspace(path.join(folder,'state','projects.json'))
  const {id}=await workspace.add(root)
  const routes=new Map()
  registerCitationActions((name,handle)=>routes.set(name,handle),{workspace,pickBib:async()=>picked})
  return {call:(name,...args)=>routes.get(name)(id,...args),root,picked,library:path.join(root,'.inspiration','references.bib'),folder}
}
test('manual entry persists as portable project-local BibTeX and does not overwrite duplicates',async t=>{
  const {call,library}=await context(t)
  assert.deepEqual(await call('citationList'),[])
  const entry={key:'notes2025',author:'陶敏麒',title:'纸页 & 笔记',year:'2025',type:'book'}
  const entries=await call('citationAdd',entry)
  assert.equal(entries[0].title,'纸页 & 笔记')
  const bytes=await fs.readFile(library,'utf8')
  assert.match(bytes,/@book\{notes2025,/)
  assert.deepEqual(await call('citationList'),entries)
  await assert.rejects(call('citationAdd',{...entry,title:'覆盖'}),{code:'CONFLICT'})
  assert.equal(await fs.readFile(library,'utf8'),bytes)
})
test('BibTeX import resolves nested titles, comments and macros and skips already-known keys',async t=>{
  const {call,picked,library}=await context(t)
  await call('citationAdd',{key:'existing',author:'A',title:'Keep me',year:'2023',type:'book'})
  await fs.writeFile(picked,`
% a comment with @article{fake}
@string{pub = "Journal of "}
@article{existing, title={Keep the original}}
@article{smith24, title={A {Nested} Title}, author="Smith, Jane and Tao", year=2024,
 journal= pub # "Testing", doi={10.1234/hello}}
`)
  const result=await call('citationImport')
  assert.deepEqual(result.skipped,['existing'])
  assert.equal(result.added,1)
  assert.deepEqual(result.entries.map(({key,title})=>[key,title]),[['existing','Keep me'],['smith24','A Nested Title']])
  assert.equal(result.entries[1].journal,'Journal of Testing')
  assert.equal(result.entries[1].doi,'10.1234/hello')
  assert.match(await fs.readFile(library,'utf8'),/@article\{smith24,/)
})
test('invalid import leaves an existing bibliography byte for byte unchanged',async t=>{
  const {call,picked,library}=await context(t)
  await call('citationAdd',{key:'well',author:'A',title:'Good',year:'2024',type:'book'})
  const bytes=await fs.readFile(library)
  await fs.writeFile(picked,'@book{broken, title={unterminated }')
  await assert.rejects(call('citationImport'),{code:'INVALID'})
  assert.deepEqual(await fs.readFile(library),bytes)
})
test('symbolic library directories are rejected without touching an external target',async t=>{
  const {call,folder,root}=await context(t)
  const outside=path.join(folder,'external')
  await fs.mkdir(outside)
  await fs.symlink(outside,path.join(root,'.inspiration'),'junction')
  await assert.rejects(call('citationList'),{code:'INVALID'})
  await assert.rejects(call('citationAdd',{key:'x',author:'A',title:'Title',year:'2024',type:'book'}),{code:'INVALID'})
  assert.deepEqual(await fs.readdir(outside),[])
})
test('a non-BibTeX file is not imported as an empty bibliography',async t=>{
  const {call,picked,library}=await context(t)
  await fs.writeFile(picked,'These are journal notes, not a BibTeX file.')
  await assert.rejects(call('citationImport'),{code:'INVALID'})
  await assert.rejects(fs.stat(library),{code:'ENOENT'})
})
test('a symbolic bibliography file is rejected even if its directory is valid',async t=>{
  const {call,folder,library}=await context(t)
  const outside=path.join(folder,'external.bib')
  const marker='@book{outside, title={Private text}}'
  await fs.writeFile(outside,marker)
  await fs.mkdir(path.dirname(library))
  await fs.symlink(outside,library)
  await assert.rejects(call('citationList'),{code:'INVALID'})
  await assert.rejects(call('citationAdd',{key:'x',author:'A',title:'Title',year:'2024'}),{code:'INVALID'})
  assert.equal(await fs.readFile(outside,'utf8'),marker)
})
