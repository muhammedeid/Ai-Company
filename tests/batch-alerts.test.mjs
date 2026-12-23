import test from 'node:test'
import assert from 'node:assert/strict'
import {ended} from '../apps/web/src/home/alerts.mjs'

test('the first observation never alerts',()=>{
  assert.deepEqual(ended({},{a:'complete',b:'running',c:'failed'}),[])
})

test('a batch leaving running or stopping is reported whatever the result',()=>{
  for(const after of ['complete','partial','stopped','failed','interrupted','idle'])
    for(const before of ['running','stopping'])assert.deepEqual(ended({a:before},{a:after}),['a'])
})

test('progress, finished projects and missing reads stay quiet',()=>{
  assert.deepEqual(ended({a:'running',b:'complete',c:'running'},{a:'stopping',b:'complete'}),[])
  assert.deepEqual(ended({a:'stopping'},{a:'running'}),[])
})

test('each ended project is named once per transition',()=>{
  assert.deepEqual(ended({a:'running',b:'running',c:'idle'},{a:'complete',b:'running',c:'idle'}),['a'])
})
