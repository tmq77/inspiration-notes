import {test} from 'node:test'
import assert from 'node:assert/strict'
import {countWords} from '../src/word-stats.mjs'

test('counts mixed Han, words, and number groups without Markdown punctuation or URL targets',()=>{
  const text='# 一周 **安排**\n\n- [x] 完成 test-driven writing [资源](https://example.com/a) 42。'
  assert.deepEqual(countWords(text),{han:8,words:4,total:12})
})
test('counts readable prose, not fenced code, inline code, YAML, URL or generated syntax',()=>{
  const text='---\ntitle: Unpublished\n---\n\n> [!WARNING]\n> 慢慢写。\n\n[TOC]\n\n`hello world` [@papers] $1+2$ https://example.com/words\n\n```java\nnew java code\n```'
  assert.deepEqual(countWords(text),{han:3,words:0,total:3})
})
test('empty Markdown and punctuation yield zero words',()=>{
  assert.deepEqual(countWords('---\n\n……'),{han:0,words:0,total:0})
})
test('dollar prices and escaped dollars count as prose just like a visual selection',()=>{
  const text='原价 $12 特价 $8'
  assert.deepEqual(countWords(text),{han:4,words:2,total:6})
  assert.deepEqual(countWords(text),countWords(text,{plain:true}))
  assert.deepEqual(countWords('原价 \\$12 特价 \\$8'),countWords('原价 ¥12 特价 ¥8'))
  assert.equal(countWords('\\$word\\$').total,1)
})
test('an unclosed display delimiter cannot hide the paragraphs that follow',()=>{
  assert.deepEqual(countWords('开头\n\n$$\n\n后文仍然可见。\n\n新的段落。'),{han:12,words:0,total:12})
})
test('only parsed math is skipped, with word boundaries on each side',()=>{
  assert.deepEqual(countWords('left$x^2$right\n\n$$\n1 + 2 = 3\n$$\n\n结束'),{han:2,words:2,total:4})
})
