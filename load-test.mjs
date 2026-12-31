import {build} from './server.mjs'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {once,EventEmitter} from 'node:events'
import assert from 'node:assert/strict'
const MB=1024*1024, root=fs.mkdtempSync(path.join(os.tmpdir(),'hs-load-'))
const bytes=Buffer.alloc(12*MB)
for(let i=0;i<bytes.length;i++)bytes[i]=i%251
let adds=0,queries=0
const client={get:async()=>null,add(src,opt){
 adds++
 fs.mkdirSync(opt.path,{recursive:true})
 fs.writeFileSync(path.join(opt.path,'v.mp4'),bytes)
 const t=Object.assign(new EventEmitter(),{torrentFile:Buffer.from('data'),files:[{name:'v.mp4',path:'v.mp4',length:bytes.length,downloaded:bytes.length,done:true}]})
 queueMicrotask(()=>t.emit('ready'))
 return t
}}
const {app,db}=build(client,root,async()=>{queries++;await new Promise(done=>setTimeout(done,80));return {rows:[{url:Buffer.from('test'),title:'test',source:'local'}]}},'','demo')
const server=app.listen(0,'127.0.0.1')
await once(server,'listening')
const url='http://127.0.0.1:'+server.address().port+'/demo/'
const readers=Array.from({length:6},(_,i)=>i)
try{
 await Promise.all(readers.map(async()=>assert.equal((await (await fetch(url+'stream/movie/tt1234567.json')).json()).streams.length,1)))
 console.log('6 same title queries ->',queries,'lookups')
 for(const count of [1,3]){
 const begin=performance.now()
 const first=await Promise.all(readers.map(async i=>{
 const offset=i*500001
 const r=await fetch(url+'play/tt123456'+(7-i%count),{headers:{range:'bytes='+offset+'-'+(offset+8*MB-1)}})
 assert.equal(r.status,206)
 const time=performance.now()-begin
 assert(Buffer.from(await r.arrayBuffer()).equals(bytes.subarray(offset,offset+8*MB)))
 return time
 }))
 console.log('PASS 6 readers',count,'files, 48 MiB, worst headers ms',Math.ceil(Math.max(...first)),'elapsed ms',Math.ceil(performance.now()-begin),'downloads',adds)
 assert.equal(adds,count)
 }
 const pending=Array.from({length:4},()=>({file:{done:false,select(){},deselect(){}},readers:0,torrent:{}}))
 pending.forEach((job,i)=>db.jobs.set('mock'+i,job))
 // Simulate a seek within the playback grace period, then its expiry.
 for(const j of db.jobs.values())if(j.file.done){assert.equal(j.readers,0);j.until=Date.now()+15000}
 db.balance()
 assert.equal(pending.filter(j=>j.selected).length,1)
 for(const j of db.jobs.values())if(j.file.done)j.until=0
 db.balance()
 assert.equal(pending.filter(j=>j.selected).length,2)
 pending[3].readers=1;pending[3].waiting=Date.now()
 db.balance()
 assert(pending[3].selected&&pending.filter(j=>j.selected).length===1)
 pending[3].waiting=0;db.balance()
 assert.equal(pending.filter(j=>j.selected).length,2)
 console.log('PASS foreground priority and background queue')
}finally{server.close();fs.rmSync(root,{recursive:true,force:true})}
