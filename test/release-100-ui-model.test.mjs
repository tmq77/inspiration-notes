import test from 'node:test'
import assert from 'node:assert/strict'
import {compareMarkdownLines, allowOnboarding} from '../src/release-100-model.mjs'
import {compactProjectPath,projectLocation} from '../src/empty-editor.mjs'

test('project heading keeps the two most relevant directories and preserves short roots',()=>{
  assert.equal(compactProjectPath('C:\\Users\\writer\\工作\\手记'),'…\\工作\\手记')
  assert.equal(compactProjectPath('/Users/writer/个人/手记'),'…/个人/手记')
  assert.equal(compactProjectPath('E:\\工作\\手记'),'E:\\工作\\手记')
  assert.equal(compactProjectPath('\\\\server\\share'),'\\\\server\\share')
  assert.equal(compactProjectPath('/'),'/')
})
test('comparison highlights just changed lines after an insertion',()=>{
  assert.deepEqual(compareMarkdownLines('a\nold\nz','a\nnew\nextra\nz'),{
    disk:[false,true,false],mine:[false,true,true,false]
  })
})
test('comparison stays bounded on large notes and preserves shared ends',()=>{
  const old='same\n'+'old\n'.repeat(20000)+'last'
  const mine='same\n'+'new\n'.repeat(20000)+'last'
  const result=compareMarkdownLines(old,mine)
  assert.equal(result.disk.length,20002)
  assert.equal(result.disk[0],false)
  assert.equal(result.disk[1024],true)
  assert.equal(result.mine.at(-1),false)
})
test('first-run wizard does not interrupt already registered projects or an OS file launch',()=>{
  assert.equal(allowOnboarding({projects:[],launched:false}),true)
  assert.equal(allowOnboarding({projects:[{}],launched:false}),false)
  assert.equal(allowOnboarding({projects:[],launched:true}),false)
})

test('project heading identifies the destination folder and disambiguates repeated project names',()=>{
  assert.equal(projectLocation('D:\\项目\\手记','',[]),'项目根目录')
  assert.equal(projectLocation('/work/写作','旅途/周末',[]),'旅途 / 周末')
  assert.equal(projectLocation('/home/手记','素材',['/work/手记']),'home · 素材')
  assert.equal(projectLocation('D:\\资料\\手记','',['E:\\资料\\手记']),'D:\\资料')
  assert.equal(projectLocation('/Users/我/工作/笔记','',['/Users/我/生活/笔记']),'工作')
})
