import test from 'node:test'
import assert from 'node:assert/strict'
import { ViewPreference,splitRatio,defaultView } from '../src/writing-view-model.mjs'
import { TypographyPreview } from '../src/typography.mjs'

test('split ratio clamps at both usable margins and settings persist across instances',()=>{
 assert.equal(splitRatio(-12),28);assert.equal(splitRatio(90),72);assert.equal(splitRatio('55'),50)
 assert.equal(splitRatio(61.6),62)
 let saved='{broken'
 const store={getItem:()=>saved,setItem:(_,v)=>{saved=v}}
 const pref=new ViewPreference(store)
 assert.deepEqual(pref.current,defaultView)
 pref.save({width:'wide',ratio:66,focused:true})
 assert.deepEqual(new ViewPreference(store).current,{width:'wide',ratio:66})
 pref.save({width:'__proto__',ratio:Infinity})
 assert.deepEqual(pref.current,defaultView)
})
test('pending fonts fall back without dropping typography, late results cannot overwrite newer choices',async()=>{
 const gates={},painted=[]
 const preview=new TypographyPreview({load:id=>new Promise((resolve,reject)=>{gates[id]={resolve,reject}}),paint:(style,phase)=>painted.push([style,phase])})
 preview.set({font:'yuan',size:19})
 assert.deepEqual(painted.at(-1),[{font:'system',size:19,lineHeight:1.83},'loading'])
 preview.set({font:'song',size:21,lineHeight:2})
 gates.yuan.resolve(true);await Promise.resolve()
 assert.deepEqual(painted.at(-1),[{font:'system',size:21,lineHeight:2},'loading'])
 gates.song.resolve(true);await Promise.resolve()
 assert.deepEqual(painted.at(-1),[{font:'song',size:21,lineHeight:2},'ready'])
 preview.set({font:'system',size:15})
 assert.deepEqual(painted.at(-1),[{font:'system',size:15,lineHeight:1.83},'ready'])
})
test('failed fonts keep system fallback, resizing does not restart requests, reselection can retry',async()=>{
 let rejected,loads=0,last
 const preview=new TypographyPreview({load:()=>{loads++;return new Promise((_,reject)=>{rejected=reject})},paint:(style,phase)=>{last=[style,phase]}})
 preview.set({font:'yuan',size:20})
 preview.set({font:'yuan',size:16})
 assert.equal(loads,1)
 rejected(Error('blocked'));await Promise.resolve()
 assert.deepEqual(last,[{font:'system',size:16,lineHeight:1.83},'error'])
 preview.set({font:'system'});preview.set({font:'yuan'})
 assert.equal(loads,2)
})
