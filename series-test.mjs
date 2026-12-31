import os from 'node:os'
import assert from 'node:assert/strict'
import {fromStreams,matches,search} from './search.mjs'
import {storage} from './store.mjs'
import {EventEmitter} from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
const id='tt1234567:1:2'
const entry={infoHash:'b'.repeat(40),fileIdx:1,title:'seeds: 37',name:'1080p'}
assert.equal(fromStreams([entry,entry,{infoHash:'x'}],id).length,1)
assert.equal(fromStreams([{...entry,behaviorHints:{filename:'S01E20.mp4'}}],id).length,0)
assert.equal(matches('show.1x02.mp4','S01E02'),true)
process.env.STREAM_ADDON='https://example.org/manifest.json'
global.fetch=async url=>({ok:true,json:async()=>String(url).endsWith('/stream/series/'+id+'.json')?{streams:[entry]}:{meta:{name:'Demo'}}})
const res=await search(id)
assert.equal(res.rows[0].seeders,37)
const root=fs.mkdtempSync(path.join(os.tmpdir(),'series-test-'))
const client={get:async()=>null,add(){
 const t=Object.assign(new EventEmitter(),{torrentFile:Buffer.from('test'),files:['S01E20.mp4','S1E2.mp4','S01E01.mp4'].map((name,i)=>({name,length:100-i,done:true}))})
 queueMicrotask(()=>t.emit('ready'))
 return t
}}
try{
 const db=storage(client,root,search)
 assert.equal((await db.start(id).ready).name,'S1E2.mp4')
 assert.equal((await storage(client,root,search).start(id).ready).name,'S1E2.mp4')
 console.log('PASS provider mapping, seed count, filtering, season pack selection and restart')
}finally{fs.rmSync(root,{recursive:true})}
