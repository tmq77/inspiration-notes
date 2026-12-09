import test from 'node:test'
import assert from 'node:assert/strict'
import {defaultTypography,normalizeTypography,typographyFaces} from '../src/typography.mjs'
import {defaultTheme,ThemePreference,themeStorageKey} from '../src/theme-model.mjs'

test('validated typography accepts built-in font IDs and bounded numeric controls',()=>{
 assert.deepEqual(typographyFaces.map(f=>f.id),['system','yuan','song'])
 assert.deepEqual(normalizeTypography({font:'yuan',size:16,lineHeight:1.9}),{font:'yuan',size:16,lineHeight:1.9})
 assert.deepEqual(normalizeTypography({font:'song',size:24,lineHeight:2.124}),{font:'song',size:24,lineHeight:2.12})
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
 assert.deepEqual(again.typography,{font:'yuan',size:16,lineHeight:1.9})
 again.commit({id:'sand'})
 assert.deepEqual(new ThemePreference(storage).typography,again.typography)
 again.commit(defaultTheme,defaultTypography)
 assert.deepEqual(JSON.parse(data),{version:1,...defaultTheme})
})
test('failed settings save is atomic with respect to theme and typography',()=>{
 const previous={font:'song',size:19,lineHeight:1.75}
 const p=new ThemePreference({getItem:()=>JSON.stringify({version:1,id:'moss',typography:previous}),setItem:()=>{throw Error('quota')}})
 assert.throws(()=>p.commit({id:'paper'},defaultTypography),/quota/)
 assert.equal(p.current.id,'moss')
 assert.deepEqual(p.typography,previous)
})
