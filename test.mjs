import {build} from './server.mjs'
import {next,score} from './search.mjs'
import WebTorrent from 'webtorrent'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import path from 'node:path'
import os from 'node:os'
const root=fs.mkdtempSync(path.join(os.tmpdir(),'stremio-test-'))
const options={dht:false,tracker:false,lsd:false,natUpnp:false,natPmp:false}
const seed=new WebTorrent(options),client=new WebTorrent(options)
const bytes=Buffer.alloc(256000)
for(let i=0;i<bytes.length;i++)bytes[i]=i%251
const sources={}
for(const n of [1,2]){
 const file=path.join(root,'S01E0'+n+'.mp4')
 fs.writeFileSync(file,Buffer.concat([bytes,Buffer.from([n])]))
 const t=await new Promise(resolve=>seed.seed(file,{announce:[]},resolve))
 sources['tt1234567:1:'+n]=t.torrentFile
}
client.on('torrent',t=>t.addPeer('127.0.0.1:'+seed.torrentPort))
const lookup=async id=>({rows:sources[id]?[{url:sources[id],title:'demo',source:'test'}]:[],next:next(id)})
const {app,db}=build(client,path.join(root,'cache'),lookup,'','test')
const server=app.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port
const timeout=setTimeout(()=>{console.error('Timeout');process.exit(1)},30000)
try{
 assert.equal(next('tt1234567:1:9',[{season:2,episode:1}]),'tt1234567:2:1')
 assert(score({title:'1080p',seeders:90})>score({title:'720p',seeders:1}))
 assert.equal((await fetch(base+'/manifest.json')).status,404)
 assert.equal((await fetch(base+'/test/manifest.json')).status,200)
 assert.equal((await fetch(base+'/phone')).status,200)
 assert.equal((await fetch(base+'/download/tt1234567:1:1')).status,404)
 const {streams}=await (await fetch(base+'/test/stream/series/tt1234567:1:1.json')).json()
 const url=base+streams[0].url
 const get=range=>fetch(url,{headers:{Range:'bytes='+range}})
 assert.equal((await fetch(url,{method:'HEAD'})).status,200)
 assert.equal(db.jobs.size,1)
 const dl=await fetch(base+'/test/download/tt1234567:1:1',{headers:{Range:'bytes=20-50'}})
 assert.equal(dl.status,206)
 assert.match(dl.headers.get('content-disposition'),/attachment.*HomeStream-tt1234567_1_1.mp4/)
 assert.deepEqual(Buffer.from(await dl.arrayBuffer()),bytes.subarray(20,51))
 assert.equal(db.jobs.size,1)
 assert.equal((await (await fetch(base+'/test/library')).json())[0].id,'tt1234567:1:1')
 for(const [range,start,end] of [['0-0',0,0],['54321-65432',54321,65432],['-10',255991,256000],['250000-',250000,256000]]){
  const r=await get(range)
  assert.equal(r.status,206)
  assert.equal(r.headers.get('access-control-allow-origin'),'*')
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),Buffer.concat([bytes,Buffer.from([1])]).subarray(start,end+1))
 }
 assert.equal((await get('999999-')).status,416)
 assert.match(await (await get('1-2,5-9')).text(),/Content-Range: bytes 5-9/)
 const second=await db.jobs.get('tt1234567:1:2').ready
 if(!second.done)await once(second,'done')
 assert.equal(second.downloaded,256001)
 const old=path.join(root,'cache','tt1234568')
 fs.mkdirSync(old)
 fs.writeFileSync(path.join(old,'job.json'),JSON.stringify({id:'tt1234568',started:Date.now()-8*86400000}))
 db.expire()
 assert(!fs.existsSync(old))
 assert(db.has('tt1234567:1:2'))
 console.log('PASS manifest, auth, ranking, next season, HEAD, 206, CORS, suffix, multipart, 416, full prefetch, cleanup')
}finally{
 clearTimeout(timeout)
 server.close()
 await Promise.all([seed,client].map(c=>new Promise(resolve=>c.destroy(resolve))))
 fs.rmSync(root,{recursive:true,force:true})
}
