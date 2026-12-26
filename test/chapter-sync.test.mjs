import assert from 'node:assert/strict'
import test from 'node:test'
import {projectChapterScroll,chapterSnapshot,rightChapterIntent,restoreRightChapterIntent} from '../src/chapter-sync-model.mjs'

const points=[
  {left:160,right:85},
  {left:900,right:150},
  {left:1400,right:1240},
  {left:2370,right:1330},
]

test('projects position between corresponding chapter boundaries, not across whole panes',()=>{
  assert.equal(projectChapterScroll(points,'left',1400,2800,1700),1240)
  assert.equal(projectChapterScroll(points,'left',1150,2800,1700),695)
  assert.equal(projectChapterScroll(points,'right',695,2800,1700),1150)
  assert.equal(projectChapterScroll(points,'right',1330,2800,1700),2370)
})

test('safely clamps top and bottom, skips impossible ratios and leaves heading-free notes independent',()=>{
  assert.equal(projectChapterScroll(points,'left',-5,2800,1700),0)
  assert.equal(projectChapterScroll(points,'left',2900,2800,1700),1700)
  assert.equal(projectChapterScroll(points,'right',1390,2800,1700),2440)
  assert.equal(projectChapterScroll(points,'left',50,100,0),null)
  assert.equal(projectChapterScroll([], 'left',80,160,800),null)
})

test('fractional overflow cannot send the opposite pane to its last line',()=>{
  assert.equal(projectChapterScroll(points,'left',4/3,1,37),null)
  assert.equal(projectChapterScroll(points,'right',4/3,37,1),null)
  assert.equal(projectChapterScroll(points,'left',37,37,80),80)
})

test('duplicate visible titles map by unique rendered IDs on their exact source lines',()=>{
  const sameLabel=[
    {label:'结论',line:5,id:'note-heading-结论'},
    {label:'结论',line:215,id:'note-heading-结论-2'},
    {label:'Bad line',line:-1,id:'not-rendered'},
  ]
  const first={},second={}
  const anchors=chapterSnapshot(sameLabel,new Map([['note-heading-结论',first],['note-heading-结论-2',second]]))
  assert.deepEqual(anchors.map(({line,el})=>({line,el})),[{line:6,el:first},{line:216,el:second}])
})

test('retains the intended preview-side chapter across a pending repaint without trusting duplicate ordinals',()=>{
  const old=[{key:'甲厂/结论',right:190},{key:'乙厂/结论',right:1020},{key:'附录',right:1620}]
  const next=[{key:'甲厂/结论',right:190},{key:'新增/结论',right:1020},{key:'乙厂/结论',right:1850},{key:'附录',right:2470}]
  const intent=rightChapterIntent(old,1320,2200)
  assert.equal(restoreRightChapterIntent(next,intent,3000),2160)
  assert.equal(restoreRightChapterIntent([...next,{key:'乙厂/结论',right:2500}],intent,3000),null)
  assert.equal(rightChapterIntent([...old,{key:'乙厂/结论',right:1850}],1320,2200),null)
})
