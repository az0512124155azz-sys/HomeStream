import mime from 'mime-types'
import {parse,combineRanges} from 'range-parser'
import {randomUUID} from 'node:crypto'
import {pipeline} from 'node:stream/promises'
export async function serve(req,res,file,playing){
 const size=file.length,kind=mime.lookup(file.name)||'application/octet-stream'
 res.set({'Accept-Ranges':'bytes','Content-Type':kind,'Cache-Control':'private, no-store'})
 const header=req.headers.range
 let ranges=[{start:0,end:size-1}]
 if(header && !req.headers['if-range']){
  const parsed=parse(size,header)
  if(parsed.type==='bytes'){
   if(!parsed.ranges.length||parsed.ranges.length>16)return res.status(416).set('Content-Range','bytes */'+size).end()
   ranges=combineRanges(parsed.ranges)
   res.status(206)
  }
 }
 const multi=ranges.length>1,boundary=randomUUID()
 const describe=r=>'bytes '+r.start+'-'+r.end+'/'+size
 const prefix=r=>multi?'--'+boundary+'\r\nContent-Type: '+kind+'\r\nContent-Range: '+describe(r)+'\r\n\r\n':''
 const tail=multi?'--'+boundary+'--\r\n':''
 if(multi)res.set('Content-Type','multipart/byteranges; boundary='+boundary)
 else if(res.statusCode===206)res.set('Content-Range',describe(ranges[0]))
 res.set('Content-Length',String(ranges.reduce((n,r)=>n+prefix(r).length+r.end-r.start+1+(multi?2:0),tail.length)))
 if(req.method==='HEAD')return res.end()
 async function* parts(){
  let started=false
  for(const r of ranges){
   if(multi)yield prefix(r)
   let left=r.end-r.start+1
   const stream=file.createReadStream({...r,end:r.end||1})
   const close=()=>stream.destroy()
   res.once('close',close)
   try{
    for await(const b of stream){
     if(!started){started=true;playing()}
     yield b.subarray(0,left)
     left-=Math.min(left,b.length)
     if(!left)break
    }
    if(left)throw Error('Incomplete torrent read')
   }finally{res.off('close',close);stream.destroy()}
   if(multi)yield '\r\n'
  }
  if(multi)yield tail
 }
 res.setTimeout(90000,()=>res.destroy())
 await pipeline(parts(),res)
}
