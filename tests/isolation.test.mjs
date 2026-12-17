import test from 'node:test'
import assert from 'node:assert/strict'
import {isolationArgs} from '../scripts/check-isolation.mjs'

test('isolation probe uses a fixed command without host mounts, network or inherited host credentials',()=>{
  const image='sha256:'+'a'.repeat(64)
  const name='office-probe-'+'b'.repeat(36)
  const args=isolationArgs(image,name)
  for(const flag of ['--pull=never','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--user=65534:65534','--memory=192m','--cpus=1','--pids-limit=48']){
    assert.ok(args.includes(flag))
  }
  assert.ok(!args.some(a=>/^(--mount|--volume|-v|--env|-e=|--privileged|--device)/.test(a)))
  assert.equal(args.at(-3),image)
  assert.equal(args.at(-2),'-e')
  assert.throws(()=>isolationArgs('node:latest',name))
  assert.throws(()=>isolationArgs(image,'--privileged'))
})
