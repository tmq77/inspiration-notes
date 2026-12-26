import test from 'node:test'
import assert from 'node:assert/strict'
import {defaultTypography,normalizeTypography,fontRoles,resolveTypography,sameTypography,TypographyPreview} from '../src/typography.mjs'
import {defaultTheme,ThemePreference,themeStorageKey} from '../src/theme-model.mjs'

test('validated typography accepts built-in font IDs and bounded numeric controls',()=>{
 assert.deepEqual(fontRoles.find(r=>r.key==='font').faces.map(f=>f.id),['system','sans','wenkai','yuan','song'])
 assert.deepEqual(normalizeTypography({font:'yuan',size:16,lineHeight:1.9}),{...defaultTypography,font:'yuan',size:16,lineHeight:1.9})
 assert.deepEqual(normalizeTypography({font:'song',size:24,lineHeight:2.124}),{...defaultTypography,font:'song',size:24,lineHeight:2.12})
 assert.deepEqual(normalizeTypography({ui:'jetbrains',font:'jetbrains',heading:'__proto__',code:'song'}),defaultTypography)
 assert.deepEqual(normalizeTypography({font:'url(bad)',size:-2,lineHeight:999}),defaultTypography)
 assert.deepEqual(normalizeTypography({font:'song',size:'18',lineHeight:null}),{...defaultTypography,font:'song'})
})
test('0.7 themes load unchanged and typography commits alongside theme in one write',()=>{
 let data=JSON.stringify({version:1,id:'custom',seed:'#427C72'}),writes=0
 const storage={getItem:key=>{assert.equal(key,themeStorageKey);return data},setItem:(key,value)=>{assert.equal(key,themeStorageKey);writes++;data=value}}
 const p=new ThemePreference(storage)
 assert.deepEqual(p.current,{id:'custom',seed:'#427C72'})
 assert.deepEqual(p.typography,defaultTypography)
 p.commit({id:'mist'},{font:'yuan',size:16,lineHeight:1.9})
 assert.equal(writes,1)
 const again=new ThemePreference(storage)
 assert.equal(again.current.id,'mist')
 assert.deepEqual(again.typography,{...defaultTypography,font:'yuan',size:16,lineHeight:1.9})
 again.commit({id:'sand'})
 assert.deepEqual(new ThemePreference(storage).typography,again.typography)
 again.commit(defaultTheme,defaultTypography)
 assert.deepEqual(JSON.parse(data),{version:1,...defaultTheme})
})
test('legacy heading numbering is read without writes, and an explicit reset survives reload',()=>{
 const data=new Map([['inspiration.number-headings','true'],[themeStorageKey,JSON.stringify({version:1,id:'mist'})]])
 let writes=0
 const store={getItem:key=>data.get(key),setItem:(key,value)=>{writes++;data.set(key,value)}}
 const p=new ThemePreference(store)
 assert.equal(p.numberHeadings,true)
 assert.equal(writes,0)
 p.commit(p.current,defaultTypography,p.style,{},p.showExtension,false)
 assert.equal(writes,1)
 assert.equal(new ThemePreference(store).numberHeadings,false)
 p.commit(p.current,{size:20},p.style,{},p.showExtension,true)
 assert.equal(writes,2)
 const reloaded=new ThemePreference(store)
 assert.equal(reloaded.numberHeadings,true)
 assert.equal(reloaded.typography.size,20)
})
test('failed settings save is atomic with respect to theme and typography',()=>{
 const previous={font:'song',size:19,lineHeight:1.75}
 const p=new ThemePreference({getItem:()=>JSON.stringify({version:1,id:'moss',typography:previous}),setItem:()=>{throw Error('quota')}})
 assert.throws(()=>p.commit({id:'paper'},defaultTypography,p.style,{},p.showExtension,true),/quota/)
 assert.equal(p.numberHeadings,false)
 assert.equal(p.current.id,'moss')
 assert.deepEqual(p.typography,{...defaultTypography,...previous})
})
test('classic, soft and sketch resolve independently, explicit choices persist even if identical to the preset',()=>{
 const custom={...defaultTypography,ui:'system',font:'wenkai',code:'system'}
 assert.equal(resolveTypography(defaultTypography,'classic').heading,'sans')
 assert.equal(resolveTypography(defaultTypography,'soft').heading,'yuan')
 assert.equal(resolveTypography(defaultTypography,'sketch').font,'wenkai')
 assert.equal(resolveTypography(defaultTypography,'__proto__').code,'jetbrains')
 assert.deepEqual(resolveTypography(custom,'soft'),{...custom,heading:'yuan'})
 for(const {key} of fontRoles)assert.equal(sameTypography(defaultTypography,{...defaultTypography,[key]:'system'}),false)
 let saved=JSON.stringify({version:1,style:'sketch',typography:{font:'song',size:18,lineHeight:2}})
 const storage={getItem:()=>saved,setItem:(_,data)=>{saved=data}}
 const pref=new ThemePreference(storage)
 assert.deepEqual(resolveTypography(pref.typography,pref.style),{ui:'system',heading:'wenkai',font:'song',code:'jetbrains',size:18,lineHeight:2})
 pref.commit(pref.current,custom)
 assert.deepEqual(new ThemePreference(storage).typography,custom)
})
test('shared glyphs load once, failure falls back only for affected roles and cancelled requests cannot repaint',async()=>{
 const calls=[],jobs={},changes=[]
 const preview=new TypographyPreview({
   load:id=>new Promise(resolve=>{calls.push(id);jobs[id]=resolve}),
   paint:(value,phase,failed)=>changes.push({value,phase,failed})
 })
 preview.set(defaultTypography,'sketch')
 assert.deepEqual(calls,['wenkai','jetbrains'])
 jobs.jetbrains(true);await Promise.resolve()
 assert.equal(changes.at(-1).value.code,'jetbrains')
 jobs.wenkai(false);await Promise.resolve()
 assert.deepEqual(changes.at(-1),{value:{ui:'system',heading:'system',font:'system',code:'jetbrains',size:15,lineHeight:1.83},phase:'error',failed:['标题','正文']})
 preview.set(defaultTypography,'soft')
 preview.set(defaultTypography,'sketch')
 const count=changes.length
 jobs.sans(true);jobs.yuan(true);await Promise.resolve()
 assert.equal(changes.length,count)
 jobs.wenkai(true);await Promise.resolve()
 assert.deepEqual(changes.at(-1).value,resolveTypography(defaultTypography,'sketch'))
})
