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
