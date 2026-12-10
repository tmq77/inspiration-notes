import test from 'node:test'
import assert from 'node:assert/strict'
import {icon} from '../src/icons.mjs'

test('folder icons render distinct decorative open and closed outlines',()=>{
  const previous=globalThis.document
  globalThis.document={createElementNS(ns,tag){return {tag,ns,attributes:{},children:[],
    setAttribute(key,value){this.attributes[key]=String(value)},append(...children){this.children.push(...children)}}}}
  try{
    const names=['tree-folder','tree-folder-open']
    const icons=names.map(name=>icon(name,'file-icon'))
    for(const [i,svg] of icons.entries()){
      assert.equal(svg.attributes['aria-hidden'],'true')
      assert.equal(svg.attributes.focusable,'false')
      assert.equal(svg.attributes['data-tree-icon'],names[i])
      assert.ok(svg.children.length>0&&svg.children.length<=2)
      assert.ok(svg.children.every(p=>p.attributes.d&&p.attributes.d!=='undefined'))
    }
    assert.notDeepEqual(icons[0].children.map(p=>p.attributes.d),icons[1].children.map(p=>p.attributes.d))
    const layers=svg=>svg.children.map(p=>p.attributes['data-icon-layer'])
    assert.deepEqual(layers(icons[0]),['folder-outline'])
    assert.deepEqual(layers(icons[1]),['folder-outline','folder-opening'])
    assert.equal(icon('folder').children.length,1)
  }finally{globalThis.document=previous}
})

test('note badge chooses an initial and a stable subdued color without changing its label',async()=>{
  const {noteBadgeInfo}=await import('../src/icons.mjs')
  assert.equal(noteBadgeInfo('【】灵感手记.md').glyph,'灵')
  assert.equal(noteBadgeInfo('readme.MD').glyph,'R')
  assert.equal(noteBadgeInfo('２０２６.md').glyph,'2')
  assert.equal(noteBadgeInfo('!!!.md').glyph,'•')
  assert.equal(noteBadgeInfo('𠮷日记.md').glyph,'𠮷')
  assert.deepEqual(noteBadgeInfo('灵感手记.md'),noteBadgeInfo('灵感手记.md'))
  assert.equal(new Set(['灵感手记.md','会议纪要.md','十二月书单.md','周五.md','日常随笔.md'].map(x=>noteBadgeInfo(x).tone)).size>1,true)
})
