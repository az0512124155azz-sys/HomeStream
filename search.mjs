const cache=new Map()
const pad=n=>String(n).padStart(2,'0')
export const tag=id=>id.includes(':')?'S'+pad(id.split(':')[1])+'E'+pad(id.split(':')[2]):''
export function next(id,episodes=[]){
 const [im,s,e]=id.split(':')
 const following=episodes.filter(v=>v.season>+s || (v.season===+s && v.episode>+e))
 .sort((a,b)=>a.season-b.season||a.episode-b.episode)[0]
 return following?im+':'+following.season+':'+following.episode:im+':'+s+':'+(+e+1)
}
async function json(url,headers={}){
 const r=await fetch(url,{headers,signal:AbortSignal.timeout(7500)})
 if(!r.ok)throw Error('HTTP '+r.status)
 return r.json()
}
const words=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function matches(name,ep){
 const [,season,episode]=/^S(\d+)E(\d+)$/i.exec(ep)||[]
 if(!season)return false
 const s=Number(season),e=Number(episode)
 return new RegExp('(?:^|[^0-9a-z])(?:s(?:eason)? *0*'+s+' *e(?:p(?:isode)?)? *0*'+e+'|0*'+s+' *x *0*'+e+')(?![0-9])','i').test(words(name))
}
export function fromStreams(streams,id){
 const seen=new Set(),rows=[],ep=tag(id)
 for(const item of streams||[]){
  const hash=String(item.infoHash||'').toLowerCase()
  if(!/^[a-f0-9]{40}$/.test(hash)||seen.has(hash))continue
  const idx=Number.isSafeInteger(item.fileIdx)&&item.fileIdx>=0?item.fileIdx:undefined
  const file=item.behaviorHints?.filename||''
  if(ep&&/\bs\d+ *e\d+|\b\d+x\d+\b/i.test(words(file))&&!matches(file,ep))continue
  const label=String(item.title||item.description||'')
  const quality=(item.name+' '+label).match(/\b(4k|2160p|1080p|720p|480p)\b/i)?.[0]||''
  const seeders=Number(label.match(/(?:\u{1f464}|seeds?:?)\s*(\d+)/iu)?.[1]??NaN)
  if(seeders===0)continue
  seen.add(hash)
  rows.push({title:[ep,quality].filter(Boolean).join(' '),source:'Server',seeders,fileIdx:idx,url:'magnet:?xt=urn:btih:'+hash})
 }
 return rows
}
async function addonRows(type,id){
 const endpoint=process.env.STREAM_ADDON
 if(!endpoint)return []
 const url=new URL(endpoint)
 if(url.protocol!=='https:')return []
 const data=await json(new URL('stream/'+type+'/'+id+'.json',url))
 return fromStreams(data.streams,id)
}
export function score(x){
 const quality=/2160p|4k/i.test(x.title)?3:/1080p/i.test(x.title)?2:/720p/i.test(x.title)?1:0
 return Math.log2(1+Number(x.seeders||0))*3+quality*2
}
async function archive(title,episode,year){
 const params=new URLSearchParams({q:'mediatype:movies AND title:"'+title+'" AND licenseurl:* AND (format:"MPEG4" OR format:"h.264" OR format:"512Kb MPEG4" OR format:"Matroska")',output:'json',rows:25,'sort[]':'downloads desc'})
 for(const f of ['identifier','title','licenseurl','year'])params.append('fl[]',f)
 const {response}=await json('https://archive.org/advancedsearch.php?'+params)
 return response.docs.filter(d=>/^[\w.-]+$/.test(d.identifier)&&/^https?:\/\/creativecommons\.org\/(licenses|publicdomain)\//i.test(d.licenseurl)
 && (episode?matches(d.title,episode):words(d.title)===words(title) && (!year||!d.year||+d.year===year)))
 .map(d=>({title:d.title,url:'https://archive.org/download/'+d.identifier+'/'+d.identifier+'_archive.torrent',source:'Archive'}))
}
async function prowlarr(title,episode,year){
 const key=process.env.PROWLARR_KEY
 if(!key)return []
 const base=process.env.PROWLARR_URL||'http://127.0.0.1:9696'
 const rows=await json(base+'/api/v1/search?'+new URLSearchParams({query:title+' '+(episode||year||''),type:'search'}),{'X-Api-Key':key})
 return rows.filter(d=>d.protocol==='torrent'&&(d.seeders>0||d.indexer==='Open Film Archive')&&(' '+words(d.title)+' ').includes(' '+words(title)+' ')
 &&(episode?matches(d.title,episode):!year||words(d.title).split(' ').includes(String(year))))
 .map(d=>({title:d.title,seeders:d.indexer==='Open Film Archive'?undefined:d.seeders,url:d.magnetUrl||d.downloadUrl,source:'Prowlarr'}))
 .filter(d=>/^(magnet:\?xt=urn:btih:|https?:\/\/)/i.test(d.url))
}
export async function search(id){
 if(!/^tt\d{5,12}(:\d{1,3}:\d{1,4})?$/.test(id))return {rows:[]}
 if(cache.get(id)?.until>Date.now())return cache.get(id)
 const episode=tag(id),type=episode?'series':'movie'
 const remote=episode?addonRows(type,id).catch(()=>[]):Promise.resolve([])
 const {meta}=await json('https://v3-cinemeta.strem.io/meta/'+type+'/'+id.split(':')[0]+'.json').catch(()=>({meta:{name:''}}))
 const title=words(meta.name),year=parseInt(meta.year||meta.releaseInfo)
 const primary=await remote
 const results=primary.length?[{value:primary}]:await Promise.allSettled(title?[archive(title,episode,year),prowlarr(title,episode,year)]:[])
 const rows=results.flatMap(r=>r.value||[]).sort((a,b)=>score(b)-score(a)).slice(0,5)
 for(const r of results)if(r.status==='rejected')console.warn('Search provider unavailable',r.reason.name)
 const data={rows,next:episode?next(id,meta.videos):null,until:Date.now()+(rows.length?600000:30000)}
 if(cache.size>=300)cache.delete(cache.keys().next().value)
 cache.set(id,data)
 return data
}

