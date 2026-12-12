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
  try{await fs.symlink(outside,library)}
  catch(error){
    if(process.platform==='win32'&&error.code==='EPERM')return t.skip('Windows file symlink privilege unavailable')
    throw error
  }
  await assert.rejects(call('citationList'),{code:'INVALID'})
  await assert.rejects(call('citationAdd',{key:'x',author:'A',title:'Title',year:'2024'}),{code:'INVALID'})
  assert.equal(await fs.readFile(outside,'utf8'),marker)
})
test('citation edits preserve key, untouched fields, macros, records and file prefix',async t=>{
  const {call,library}=await context(t)
  await fs.mkdir(path.dirname(library))
  const raw='\ufeff% prefix\r\n@string{J = "Study Journal"}\r\n@article{one,\r\n  title = {{Original Title}},\r\n  author = {Author},\r\n  journaltitle = J,\r\n  date = {2025-03-07},\r\n  volume = {9},\r\n  pages = {40--44},\r\n  note = {Retain {Style}},\r\n}\r\n@book{two, title={Another}}\r\n'
  await fs.writeFile(library,raw)
  const [one]=await call('citationList')
  assert.deepEqual([one.journal,one.year,one.volume,one.pages],['Study Journal','2025','9','40--44'])
  const after=await call('citationUpdate',{key:'one',revision:one.revision,changes:{title:'Updated & corrected',number:'2',year:'2024'}})
  assert.deepEqual([after[0].key,after[0].title,after[0].volume,after[0].number,after[0].year],['one','Updated & corrected','9','2','2024'])
  assert.equal(await fs.readFile(library,'utf8'),raw.replace('{{Original Title}}','{Updated \\& corrected}').replace('  note = {Retain {Style}},','  note = {Retain {Style}},\r\n  number = {2},\r\n  year = {2024},'))
})
test('stale citation revision never overwrites external edits; key cannot be changed',async t=>{
  const {call,library}=await context(t)
  const [entry]=await call('citationAdd',{key:'original',author:'A',title:'Before',year:'2024'})
  const external=(await fs.readFile(library,'utf8')).replace('Before','Edited outside')
  await fs.writeFile(library,external)
  await assert.rejects(call('citationUpdate',{key:'original',revision:entry.revision,changes:{title:'My version'}}),{code:'CONFLICT'})
  const [current]=await call('citationList')
  await assert.rejects(call('citationUpdate',{key:'original',revision:current.revision,changes:{key:'replacement'}}),{code:'INVALID'})
  assert.equal(await fs.readFile(library,'utf8'),external)
})
test('canonical year and journal take precedence and clearing does not rewrite an original date',async t=>{
  const {call,library}=await context(t)
  await fs.mkdir(path.dirname(library))
  const content='@article{x,title={Title},year=2020,journal="Canonical",journaltitle="Alias",date={2023-08-26}}'
  await fs.writeFile(library,content)
  const [old]=await call('citationList')
  assert.deepEqual([old.year,old.journal],['2020','Canonical'])
  const [updated]=await call('citationUpdate',{key:'x',revision:old.revision,changes:{year:'',journal:''}})
  assert.deepEqual([updated.year,updated.journal],[undefined,undefined])
  assert.equal(await fs.readFile(library,'utf8'),content.replace('year=2020,journal="Canonical"','year={},journal={}'))
})
