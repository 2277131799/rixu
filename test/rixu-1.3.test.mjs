import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBailianSpeech, speechType } from '../lib/bailian-speech.mjs'
import { createCloudModel } from '../lib/cloud-model.mjs'
import { createBusiness } from '../lib/business.mjs'
import { openStore } from '../lib/core.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const wave = Buffer.from('524946462600000057415645666d74201000000001000100c05d000080bb00000200100064617461020000000000','hex')

test('Serena repairs sentinel WAVE lengths reported by the synthesis response', async () => {
  const openWave = Buffer.from(wave)
  openWave.writeUInt32LE(0xffffffff,4)
  openWave.writeUInt32LE(0,40)
  const service = await createBailianSpeech(null,()=> 'sk-fixture-key', async () =>
    Response.json({output:{audio:{data:openWave.toString('base64')}}}))
  const bytes = await service.speak('你好', new AbortController().signal)
  assert.deepEqual(bytes,wave)
  assert.equal(speechType(bytes),'audio/wav')
})

test('Serena recovers from non-audio download using documented PCM streaming', async () => {
  const requests = []
  const service = await createBailianSpeech(null,()=> 'sk-fixture-key', async (url,opt) => {
    requests.push([String(url),opt.headers])
    if (typeof url !== 'string') return new Response('<html>error</html>')
    if (opt.headers['X-DashScope-SSE']) {
      const lines = [
        { output:{ audio:{data:'AQACAA=='}, finish_reason:null } },
        { output:{ audio:{data:''}, finish_reason:'stop' } },
      ].map((value)=>'data: '+JSON.stringify(value)).join('\n\n')
      return new Response(lines,{headers:{'content-type':'text/event-stream'}})
    }
    return Response.json({output:{audio:{url:'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/invalid.wav'}}})
  })
  const bytes = await service.speak('欢迎回来', new AbortController().signal)
  assert.equal(bytes.toString('ascii',0,4),'RIFF')
  assert.equal(bytes.readUInt32LE(24),24000)
  assert.equal(bytes.readUInt32LE(40),4)
  assert.deepEqual([...bytes.subarray(44)],[1,0,2,0])
  assert.equal(requests[1][1],undefined)
})

test('desktop automatic provider selection probes each provider only with its own key', async () => {
  let saved
  let unavailable
  const vault = { read:async()=>saved,save:async(value)=>{saved=value},clear:async()=>{saved=null} }
  const seen = []
  const service = await createCloudModel(vault,async (url,options) => {
    const id = url.includes('deepseek') ? 'deepseek' : 'qwen'
    seen.push(id)
    assert.equal(options.headers.Authorization,'Bearer sk-test-'+id)
    return id === unavailable ? new Response('',{status:503}) :
      Response.json({choices:[{message:{content:'{"ok":true}'}}]})
  },{desktop:true})
  await service.configure({provider:'qwen',apiKey:'sk-test-qwen'})
  await service.configure({provider:'deepseek',apiKey:'sk-test-deepseek'})
  unavailable = 'deepseek'
  const status = await service.configure({provider:'auto'})
  assert.equal(status.active,'qwen')
  assert.deepEqual(seen,['qwen','deepseek','deepseek','qwen'])
  assert.doesNotMatch(JSON.stringify(status),/sk-test/)
  assert.equal(service.bailianKey(),'sk-test-qwen')
})

test('old workspaces support completion remarks and weighted annual nested goals', (context) => {
  const dir = mkdtempSync(join(tmpdir(),'rixu-goals-'))
  context.after(()=>rmSync(dir,{recursive:true,force:true}))
  const workspace = openStore(join(dir,'workspace.json'))
  const business = createBusiness(workspace)
  const now = new Date(2026,11,23,10).valueOf()
  const task = business.execute('tasks','create',{ title:'通信实验',category:'学习',date:'2026-12-23',time:'10:30',quadrant:0 },now)
  const done = business.execute('tasks','complete',{id:task.id},now+100)
  business.execute('tasks','note',{id:done.id,note:'结果已复核'},now+200)
  assert.equal(business.query('tasks',{},now).tasks[0].note,'结果已复核')
  const goal = business.execute('goals','create',{kind:'multi',title:'课程项目',start:'2026-12-23',end:'2026-12-31',children:[
    {title:'准备',children:[{title:'写提纲'},{title:'整理资料'}]},{title:'验收'},
  ]},now)
  const leaf = goal.children[0].children[0]
  business.execute('goals','toggle',{id:goal.id,step:leaf.id,done:true},now)
  assert.equal(business.query('goals',{},now).progress,33)
  const restored = createBusiness(openStore(join(dir,'workspace.json')))
  assert.equal(restored.query('goals',{},now).goals[0].children[0].children[0].done,true)
})
