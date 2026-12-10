import test from 'node:test'
import assert from 'node:assert/strict'
import { sidebarNotePreview, sidebarFolderPreview, sidebarPreviewPosition } from '../src/focus-sidebar-model.mjs'

test('uses short plain-text note excerpts without metadata, asset loads or code blocks',()=>{
  assert.deepEqual(sidebarNotePreview('---\nsecret: x\n---\n\n# 山野图书馆\n\n```js\nignored()\n```\n\n记录今天。\n![相片](https://example.org/photo.png)\n- 明天复盘\n> 一点灵感\n更多内容'),{
    title:'山野图书馆',lines:['记录今天。','明天复盘','一点灵感']
  })
  assert.equal(sidebarNotePreview('# 标题\n\n'+'🌱'.repeat(160)).lines[0],[...('🌱'.repeat(74)),'…'].join(''))
  assert.deepEqual(sidebarNotePreview(null),{title:'',lines:[]})
})

test('previews only bounded direct folder entries',()=>{
  assert.deepEqual(sidebarFolderPreview(Array.from({length:7},(_,i)=>({type:i===0?'dir':'note',name:'项目 '+i}))),{
    title:'',lines:['▸ 项目 0','项目 1','项目 2','项目 3','另有 3 项']
  })
})

test('preview stays inside screen and overlays the sidebar on narrow windows',()=>{
  assert.deepEqual(sidebarPreviewPosition({right:270,top:540},1000,600),{left:280,top:406,width:294})
  assert.deepEqual(sidebarPreviewPosition({right:270,top:25},410,600),{left:106,top:25,width:294})
})
