import {installNews,newsManifest,newsRoute} from './news.mjs'
import express from 'express'
import sdk from 'stremio-addon-sdk'
import WebTorrent from 'webtorrent'
import {search} from './search.mjs'
import {serve} from './media.mjs'
import {storage,valid} from './store.mjs'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
export function build(client,root,lookup,base,token){
 const pending=new Map()
 const provider=lookup
 lookup=id=>{
  if(!pending.has(id))pending.set(id,Promise.resolve().then(()=>provider(id)).finally(()=>pending.delete(id)))
  return pending.get(id)
 }
 const app=express(), db=storage(client,root,lookup)
 const addon=new sdk.addonBuilder({id:'local.stream.lan',name:'Home Stream',...newsManifest})
 installNews(addon)
 addon.defineStreamHandler(async({id,type})=>{
  if(type==='tv')return newsRoute('stream/tv/'+id+'.json')||{streams:[]}
  if(!/^tt\d{5,12}(:\d{1,3}:\d{1,4})?$/.test(id)||(type==='series')!==id.includes(':'))return {streams:[]}
  try{
   const cached=db.has(id),row=cached?null:(await lookup(id)).rows[0]
   if(!cached&&!row)return {streams:[]}
   return {streams:[{name:'Home Stream',title:cached?'Local cache':row.source+' - '+row.title+(row.seeders?' - '+row.seeders+' seeds':''),
    url:base+'/'+token+'/play/'+id,behaviorHints:{notWebReady:true,bingeGroup:'home-stream'}}]}
  }catch{return {streams:[]}}
 })
 app.disable('x-powered-by')
 const router=express.Router()
 app.get('/phone-sw.js',(_,res)=>res.type('js').send("self.addEventListener('install',e=>e.waitUntil(caches.open('pocket-1').then(c=>c.add('/phone')).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>{if(e.request.url===location.origin+'/phone')e.respondWith(fetch(e.request).catch(()=>caches.match('/phone')))})"))
 app.get('/phone',(_,res)=>res.set({'Referrer-Policy':'no-referrer','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; worker-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https://images.metahub.space https://live.metahub.space data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'"}).sendFile(fileURLToPath(new URL('./phone.html',import.meta.url))))
 router.get('/android',(_,res)=>res.download(fileURLToPath(new URL('./HomePocket.apk',import.meta.url))))
 router.get('/library',(_,res)=>{
  const items=[]
  for(const name of fs.readdirSync(root).filter(valid)){
   try{
    const id=name.replaceAll('_',':')
    const data=JSON.parse(fs.readFileSync(path.join(root,name,'job.json')))
    if(data.id===id&&db.has(id))items.push({id,name:data.title||id,finished:!!data.finished,time:data.started})
   }catch{}
  }
  res.set('Cache-Control','no-store').json(items.sort((a,b)=>b.time-a.time))
 })
 router.get('/find',async(req,res)=>{
  const type=req.query.type==='series'?'series':'movie'
  const q=String(req.query.q||'').trim().slice(0,100)
  const key=String(req.query.id||'')
  const meta=/^tt\d{5,12}$/.test(key)
  if(!meta&&q.length<2)return res.sendStatus(400)
  const route=meta?'meta/'+type+'/'+key:'catalog/'+type+'/top/search='+encodeURIComponent(q)
  try{
   const r=await fetch('https://v3-cinemeta.strem.io/'+route+'.json',{signal:AbortSignal.timeout(12000)})
   if(!r.ok)throw Error()
   const data=await r.json()
   if(meta)return res.json({name:data.meta.name,episodes:(data.meta.videos||[]).filter(v=>Number.isInteger(v.season)&&Number.isInteger(v.episode)).map(v=>({id:key+':'+v.season+':'+v.episode,s:v.season,e:v.episode,title:v.title}))})
   res.json(data.metas.filter(m=>/^tt\d{5,12}$/.test(m.id)).slice(0,36).map(m=>({name:m.name,id:m.id,year:m.releaseInfo||m.year})))
  }catch{res.sendStatus(502)}
 })
 router.use((req,res,next)=>{
  res.set({'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Range, Content-Type','Access-Control-Allow-Methods':'GET, HEAD, OPTIONS','Access-Control-Expose-Headers':'Content-Range, Accept-Ranges, Content-Length'})
  if(req.method==='OPTIONS')return res.sendStatus(204)
  next()
 })
 router.get(['/play/:id','/download/:id'],async(req,res)=>{
  const id=req.params.id
  if(!valid(id.replaceAll(':','_'))||id.includes('_'))return res.sendStatus(400)
  const job=db.acquire(id)

  try{
   const file=await job.ready
   if(res.destroyed)return
   const download=req.path.startsWith('/download/')
   if(download){
    const ext=path.extname(file.name).toLowerCase()
    if(!/^\.(mp4|mkv|avi|webm|mov|m4v)$/.test(ext))return res.sendStatus(415)
    const title=String(req.query.title||'').replace(/[^a-zA-Z0-9 א-ת-]/g,' ').trim().slice(0,70);res.attachment('HomeStream-'+id.replaceAll(':','_')+(title?' - '+title:'')+ext)
   }
   const media=job.local?{name:file.name,length:file.length,createReadStream:opts=>fs.createReadStream(job.local,{...opts,highWaterMark:256*1024})}:file
   await serve(req,res,media,()=>{
    job.waiting=0
    db.balance()
    if(download||!id.includes(':')||Date.now()-(job.prefetched||0)<3600000)return
    job.prefetched=Date.now()
    lookup(id).then(({next})=>next&&db.start(next).ready).catch(()=>{job.prefetched=0})
   })
  }catch{if(!res.headersSent&&!res.destroyed)res.sendStatus(503);else res.destroy()}
  finally{db.release(job)}
 })
 router.use(sdk.getRouter(addon.getInterface()))
 app.use('/'+token,router)
 return {app,db}
}
if(process.argv[1]&&path.resolve(process.env.pm_exec_path||process.argv[1])===fileURLToPath(import.meta.url)){
 function fatal(err){console.error(new Date(),err?.name,err?.code);process.exit(1)}
 process.on('uncaughtException',fatal)
 process.on('unhandledRejection',fatal)
 process.loadEnvFile && fs.existsSync('.env') && process.loadEnvFile()
 const port=Number(process.env.PORT||7417),host=process.env.BIND||'127.0.0.1'
 const base=process.env.BASE_URL||'http://'+(host==='0.0.0.0'?os.hostname():host)+':'+port
 if(!fs.existsSync('access.key'))fs.writeFileSync('access.key',randomBytes(24).toString('hex'),{flag:'wx',mode:0o600})
 const token=fs.readFileSync('access.key','utf8').trim()
 if(!/^[a-f0-9]{48}$/.test(token))throw Error('Invalid access.key')
 const client=new WebTorrent({natUpnp:false,natPmp:false,maxConns:90})
 client.on('error',fatal)
 const {app,db}=build(client,path.resolve('downloads'),search,base,token)
 app.listen(port,host,()=>{
  fs.writeFileSync('Stremio.txt',base+'/'+token+'/manifest.json',{mode:0o600})
  console.log('Home Stream listening',host,port)
  db.resume()
  setInterval(db.balance,5000).unref()
  setInterval(()=>db.expire(),86400000).unref()
 })
}

