const http=require('node:http')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const cache=new Map()
async function list(query){
 const key=query.replace(/[^\p{L}\p{N} ]/gu,' ').trim().slice(0,120)
 if(cache.get(key)?.until>Date.now())return cache.get(key).value
 const year=key.match(/\b(19\d\d|20\d\d)$/)?.[0]
 const title=(year?key.slice(0,-4):key).trim()
 const q='mediatype:movies AND licenseurl:* AND title:("'+(title||'Big Buck Bunny')+'") AND (format:"MPEG4" OR format:"h.264" OR format:"Matroska" OR format:"512Kb MPEG4")'
 const p=new URLSearchParams({q,output:'json',rows:50,'sort[]':'downloads desc'})
 for(const f of ['identifier','title','year','licenseurl','item_size','publicdate'])p.append('fl[]',f)
 const r=await fetch('https://archive.org/advancedsearch.php?'+p,{signal:AbortSignal.timeout(6500)})
 if(!r.ok)throw Error('upstream')
 const docs=(await r.json()).response.docs.filter(d=>/^[\w-][\w.-]+$/.test(d.identifier)&&/^https?:\/\/creativecommons\.org\/(licenses|publicdomain)\//i.test(d.licenseurl)&&(!year||+d.year===+year||String(d.title).includes(year)))
 const value=docs.map(d=>{
 const link='https://archive.org/download/'+d.identifier+'/'+d.identifier+'_archive.torrent'
 const size=Number(d.item_size)||0
 return '<item><title>'+esc(d.title)+(d.year?' '+esc(d.year):'')+'</title><guid>'+link+'</guid><link>'+link+'</link><comments>https://archive.org/details/'+d.identifier+'</comments><pubDate>'+new Date(d.publicdate||0).toUTCString()+'</pubDate><size>'+size+'</size><category>2000</category><enclosure url="'+link+'" type="application/x-bittorrent" length="'+size+'"/><torznab:attr name="category" value="2000"/><torznab:attr name="size" value="'+size+'"/></item>'
 })
 if(cache.size>100)cache.clear()
 cache.set(key,{value,until:Date.now()+600000})
 return value
}
http.createServer(async(req,res)=>{
 const p=new URL(req.url,'http://localhost').searchParams
 res.setHeader('Content-Type','application/xml; charset=utf-8')
 if(p.get('t')==='caps')return res.end('<caps><server title="Open Film Archive"/><limits max="50" default="50"/><searching><search available="yes" supportedParams="q"/><movie-search available="yes" supportedParams="q"/><tv-search available="yes" supportedParams="q,season,ep"/></searching><categories><category id="2000" name="Movies"/><category id="5000" name="TV"/></categories></caps>')
 try{
 const rows=await list(p.get('q')||'')
 const offset=Number(p.get('offset'))||0
 res.end('<rss version="2.0" xmlns:torznab="http://torznab.com/schemas/2015/feed" xmlns:newznab="http://www.newznab.com/DTD/2010/feeds/attributes/"><channel><title>Open Film Archive</title><link>https://archive.org/</link><description>Creative Commons films</description><newznab:response offset="'+offset+'" total="'+rows.length+'"/>'+rows.slice(offset).join('')+'</channel></rss>')
 }catch{res.writeHead(502);res.end()}
}).listen(9741,'127.0.0.1')
