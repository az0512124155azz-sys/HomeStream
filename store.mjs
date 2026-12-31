import fs from 'node:fs'
import path from 'node:path'
import {tag,matches} from './search.mjs'
import WebTorrent from 'webtorrent'
const week=7*86400000
export const valid=id=>/^tt\d{5,12}(_\d{1,3}_\d{1,4})?$/.test(id)
export function storage(client,root,search){
 fs.mkdirSync(root,{recursive:true})
 const jobs=new Map()
 function balance(){
  const now=Date.now()
  const active=[...jobs.values()].filter(j=>j.readers>0||j.until>now)
  let spare=active.some(j=>j.readers&&j.waiting&&now-j.waiting<15000)?0:active.length?1:2
  for(const [id,j] of jobs){
   if(j.loading||!j.file||j.torrent.destroyed)continue
   if(j.file.done){
    if(!j.readers&&now-(j.lastUse||now)>600000&&j.lastUse){
     jobs.delete(id)
     if(j.extra&&!j.extra.destroyed)j.extra.destroy()
     else j.torrent.destroy()
    }
    continue
   }
   const wanted=active.includes(j)||spare-->0
   if(wanted&&!j.selected){j.file.select(0);j.selected=true}
   if(!wanted&&j.selected){j.file.deselect();j.selected=false}
  }
 }
 function acquire(id){
  const j=start(id)
  j.readers++
  if(j.readers===1)j.waiting=Date.now()
  j.until=Date.now()+15000
  balance()
  return j
 }
 function release(j){
  j.readers--
  j.lastUse=Date.now()
  if(!j.readers){j.waiting=0;j.until=j.lastUse+15000}
  balance()
 }
 const dir=id=>path.join(root,id.replaceAll(':','_'))
 const record=id=>path.join(dir(id),'job.json')
 function read(id){try{return JSON.parse(fs.readFileSync(record(id)))}catch{return null}}
 function save(id,data){
  fs.writeFileSync(record(id)+'.tmp',JSON.stringify(data))
  fs.renameSync(record(id)+'.tmp',record(id))
 }
 function expire(){
  for(const entry of fs.readdirSync(root,{withFileTypes:true})){
   if(!entry.isDirectory()||!valid(entry.name))continue
   const id=entry.name.replaceAll('_',':'),job=jobs.get(id),data=read(id)
   if(data?.id!==id||job?.readers||job?.loading||!(Date.now()-(data.finished||data.started)>=week))continue
   const remove=()=>{try{
    if(!jobs.has(id)&&!fs.lstatSync(dir(id)).isSymbolicLink())fs.rmSync(dir(id),{recursive:true,force:true})
   }catch{console.warn('Cleanup postponed',id)}}
   jobs.delete(id)
   if(job?.extra&&!job.extra.destroyed)job.extra.destroy(remove)
   else if(job?.torrent&&!job.torrent.destroyed)job.torrent.destroy(remove)
   else remove()
  }
 }
 function start(id,preferred){
  if(!valid(id.replaceAll(':','_')))throw Error('Invalid ID')
  if(jobs.has(id))return jobs.get(id)
  const job={loading:true,readers:0}
  jobs.set(id,job)
  job.ready=(async()=>{
   const folder=dir(id),data=read(id)||{id,started:Date.now()}
   fs.mkdirSync(folder,{recursive:true})
   if(fs.lstatSync(folder).isSymbolicLink())throw Error('Invalid folder')
   save(id,data)
   const saved=path.join(folder,'source.torrent')
   const rows=fs.existsSync(saved)?[{url:fs.readFileSync(saved),fileIdx:data.fileIdx}]:(preferred||await search(id)).rows
   for(const row of rows){
    try{
     let src=row.url
     if(typeof src==='string'&&/^https?:/.test(src)){
      const response=await fetch(src,{signal:AbortSignal.timeout(10000)})
      if(!response.ok||Number(response.headers.get('content-length'))>16000000)continue
      src=Buffer.from(await response.arrayBuffer())
      if(src.length>16000000)continue
     }
     let engine=client
     if(await client.get(src)){
      engine=job.extra=new WebTorrent({natUpnp:false,natPmp:false,maxConns:32})
      engine.on('error',()=>{if(!engine.destroyed)engine.destroy()})
     }
     const torrent=await new Promise((resolve,reject)=>{
      const t=engine.add(src,{path:path.join(folder,'media'),strategy:'sequential',deselect:true})
      job.torrent=t
      const timer=setTimeout(()=>{t.destroy();reject(Error('Metadata timeout'))},35000)
      t.on('error',err=>{clearTimeout(timer);reject(err);if(!job.loading&&jobs.get(id)===job)jobs.delete(id)})
      t.once('ready',()=>{clearTimeout(timer);resolve(t)})
     })
     const videos=torrent.files.filter(f=>/\.(mp4|mkv|avi|webm|mov|m4v)$/i.test(f.name)&&!/\bsample\b/i.test(f.name))
     const ep=tag(id)
     const indexed=torrent.files[row.fileIdx]
     const file=videos.filter(f=>!ep||matches(f.name,ep)||((indexed?indexed===f:videos.length===1)&&!/(s\d+[ ._-]*e\d+|\d+x\d+)/i.test(f.name)))
      .sort((a,b)=>Number(b===indexed)-Number(a===indexed)||b.length-a.length)[0]
     if(!file)throw Error('No matching file')
     const disk=fs.statfsSync(root)
     let reserved=0
     for(const j of jobs.values())if(j.file)reserved+=j.file.length-j.file.downloaded
     if(!file.done&&disk.bavail*disk.bsize<reserved+file.length-file.downloaded+20*1024**3)throw Error('Disk reserve')
     job.file=file
     data.title=file.name
     data.fileIdx=torrent.files.indexOf(file)
     save(id,data)
     if(!fs.existsSync(saved))fs.writeFileSync(saved,torrent.torrentFile)
     const complete=()=>{
      job.lastUse=Date.now()
      if(!data.finished){data.finished=Date.now();save(id,data)}
      try{
       const dest=fs.realpathSync(path.join(folder,'media',file.path))
       const stat=fs.statSync(dest)
       if(dest.startsWith(fs.realpathSync(folder)+path.sep)&&stat.isFile()&&stat.size===file.length)job.local=dest
      }catch{}
      queueMicrotask(balance)
     }
     if(file.done)complete()
     else file.once('done',complete)
     return file
    }catch(e){if(job.extra&&!job.extra.destroyed)job.extra.destroy();job.extra=null;if(job.torrent&&!job.torrent.destroyed)job.torrent.destroy();console.warn('Source failed',id,e.name)}
   }
   throw Error('No source available')
  })().finally(()=>{job.loading=false;balance()}).catch(e=>{jobs.delete(id);throw e})
  return job
 }
 function resume(){
  expire()
  for(const name of fs.readdirSync(root).filter(valid)){
   const id=name.replaceAll('_',':'),data=read(id)
   if(data?.id===id&&!data.finished&&fs.existsSync(path.join(dir(id),'source.torrent')))start(id).ready.catch(()=>{})
  }
 }
 return {start,expire,resume,acquire,release,balance,has:id=>fs.existsSync(path.join(dir(id),'source.torrent')),jobs}
}
