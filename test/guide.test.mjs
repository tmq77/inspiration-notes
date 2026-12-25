import test from 'node:test'
import assert from 'node:assert/strict'
import {findGuideItems,guideSections} from '../src/guide-model.mjs'

test('offline instructions are searchable across title, body, section and keyboard shortcuts',()=>{
  assert.deepEqual(findGuideItems('  '),[])
  assert.deepEqual(findGuideItems('找不到这个功能'),[])
  assert.deepEqual(findGuideItems('.*'),[])
  for(const [query,expected] of [
    ['手绘纸本','主题配色'],[' PDF  章节 ','导出此章节'],['  ctrl+shift+f ','全文搜索'],
    ['快照 恢复','笔记版本'],['本机草稿已备份','Ctrl+S'],['快捷键 F1','打开使用指南']
  ]){
    const hits=findGuideItems(query)
    assert.ok(hits.some(row=>Object.values(row).join(' ').includes(expected)),query)
  }
})

test('every guide topic and its instructions can be reached through the category list',()=>{
  const sections=new Set()
  for(const {title,items} of guideSections){
    assert.ok(items.length>0&&!sections.has(title))
    sections.add(title)
    for(const [name,body] of items){
      assert.ok(body.length>0)
      assert.ok(findGuideItems(name).some(hit=>hit.title===title&&hit.body===body))
    }
  }
})
