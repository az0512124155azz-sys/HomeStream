const stations=[
 ['kan','כאן 11','https://www.kan.org.il/live/?stationId=4444','Kan11'],
 ['keshet','קשת 12 · חדשות 12','https://www.mako.co.il/mako-vod','Keshet12'],
 ['reshet','רשת 13 · חדשות 13','https://13tv.co.il/live/','Reshet13|Channel13'],
 ['now','עכשיו 14','https://tv.c14.co.il/live','Now14|Channel14'],
 ['i24','i24NEWS · ערוץ 15','https://video.i24news.tv/r/hebrew/page/6875657dd9a706e53126829d','i24newshebrew|i24newsil']
]
const newsManifest={version:'1.1.0',types:['movie','series','tv'],resources:['stream','catalog',{name:'meta',types:['tv'],idPrefixes:['hsnews:']}],catalogs:[{id:'hsnews',type:'tv',name:'חדשות בשידור חי',extra:[{name:'search'},{name:'skip'}]}],idPrefixes:['tt','hsnews:']}
function buildNews(channels=[],streams=[],logos=[]){
 const rows=new Map()
 for(const [id,name,page,alias] of stations)rows.set(id,{id,name,page,alias,streams:[],country:'IL'})
 function safe(s){
 try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)&&!/\.(local|internal|localhost|lan|home|test)$/.test(u.hostname)}catch{return false}
 }
 const pics=new Map(logos.filter(x=>safe(x.url)&&!x.url.includes('.svg')).map(x=>[x.channel,x.url]))
 const known=new Map()
 for(const c of channels){
 if(!c.id||c.is_nsfw||c.closed||c.categories?.includes('xxx'))continue
 const key=c.id.split('.')[0].toLowerCase()
 let item=c.country==='IL'&&[...rows.values()].find(x=>x.alias?.toLowerCase().split('|').includes(key))
 if(!item&&!c.categories?.includes('news'))continue
 if(!item)item={id:Buffer.from(c.id).toString('base64url'),name:c.name,country:c.country,streams:[]}
 item.poster=pics.get(c.id)
 known.set(c.id,item)
 }
 for(const s of streams){
 const r=known.get(s.channel)
 if(!r||!safe(s.url)||!/[.]m3u8(?:[?#]|$)/i.test(s.url)||s.referrer||s.user_agent||r.streams.some(x=>x.url===s.url))continue
 r.streams.push({url:s.url,name:'Home Stream TV',title:['שידור חי',s.quality,s.labels?.includes('Geo-blocked')?'מוגבל לפי אזור':''].filter(Boolean).join(' · '),behaviorHints:{notWebReady:true}})
 rows.set(r.id,r)
 }
 return rows
}
let newsRows=buildNews(),nextSync=0
async function refreshNews(){
 if(Date.now()<nextSync)return
 nextSync=Date.now()+120000
 try{
 const get=async name=>{const r=await fetch('https://iptv-org.github.io/api/'+name+'.json',{signal:AbortSignal.timeout(25000),redirect:'error'});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
 const list=buildNews(...await Promise.all([get('channels'),get('streams'),get('logos').catch(()=>[])]))
 if(list.size>5){newsRows=list;nextSync=Date.now()+6*3600000}
 }catch{console.warn('Live news refresh unavailable')}
}
function newsRoute(path){
 const m=/^(catalog|meta|stream)\/tv\/(hsnews(?::[A-Za-z0-9_-]+)?)(?:\/([^/]{1,600}))?\.json$/.exec(path)
 if(!m)return null
 const meta=r=>({type:'tv',id:'hsnews:'+r.id,name:r.name,poster:r.poster,posterShape:'square',genres:['News'],country:r.country,description:r.streams.length?'שידור חי · '+r.country:'פתיחה בנגן הרשמי של הערוץ',behaviorHints:{defaultVideoId:'hsnews:'+r.id}})
 if(m[1]==='catalog'&&m[2]==='hsnews'){
 const q=new URLSearchParams(m[3]),find=(q.get('search')||'').toLowerCase().trim(),start=Math.max(0,parseInt(q.get('skip'))||0)
 return {metas:[...newsRows.values()].filter(r=>[r.name,r.country,r.alias].join(' ').toLowerCase().includes(find)).slice(start,start+100).map(meta)}
 }
 const r=newsRows.get(m[2].slice(7))
 if(m[1]==='meta')return r?{meta:meta(r)}:{meta:null}
 if(m[1]!=='stream')return null
 if(!r)return {streams:[]}
 const list=r.streams.slice()
 if(r.page)list.push({name:r.name,title:'פתיחה באתר הערוץ',externalUrl:r.page})
 return {streams:list}
}

function installNews(addon){
 const route=(kind,id,extra='')=>{void refreshNews();return newsRoute(kind+'/tv/'+id+extra+'.json')}
 addon.defineCatalogHandler(async({type,id,extra={}})=>{
 if(type!=='tv'||id!=='hsnews')return {metas:[]}
 const q=new URLSearchParams({search:String(extra.search||'').slice(0,40),skip:String(Number(extra.skip)||0)})
 return route('catalog',id,'/'+q)
 })
 addon.defineMetaHandler(async({type,id})=>type==='tv'?route('meta',id)||{meta:null}:{meta:null})
 void refreshNews()
}
function withNews(src){
 if(src.includes('installNews(addon)')||src.includes('const newsReply='))return src
 if(!src.includes('local.stream.tv')){
 const prev="version:'1.0.0',types:['movie','series'],resources:['stream'],catalogs:[],idPrefixes:['tt']"
 const anchor='addon.defineStreamHandler(async({id,type})=>{'
 if(!src.includes(prev)||!src.includes(anchor))throw Error('Unknown Home Stream layout')
 return "import {installNews,newsManifest,newsRoute} from './news.mjs'\n"+src.replace(prev,'...newsManifest').replace(anchor,"installNews(addon)\n "+anchor+"\n  if(type==='tv')return newsRoute('stream/tv/'+id+'.json')||{streams:[]}")
 }
 const guard="if(!play&&!stream&&path!=='manifest.json')"
 const gate="if(req.method==='OPTIONS')return end(204)"
 const manifest=/return end\(200,\{id:'local\.stream\.tv',name:'Home Stream TV',[^\n]+?\}\)/
 if(!src.includes(guard)||!src.includes(gate)||!manifest.test(src)||!src.includes('req.url.startsWith(prefix)'))throw Error('Unknown gateway layout. No changes made.')
 const split=src.includes('if(play){')?'if(play){':null
 if(!split||src.indexOf(split)<src.indexOf(gate))throw Error('Missing playback handler')
 return "import {newsManifest,newsRoute,refreshNews} from './news.mjs'\nvoid refreshNews()\n"+src.replace(guard,"const newsReply=path.length<750?newsRoute(path):null\n if(!newsReply&&!play&&!stream&&path!=='manifest.json')").replace(split,"if(newsReply){void refreshNews();return end(200,newsReply)}\n "+split).replace(manifest,"return end(200,{id:'local.stream.tv',name:'Home Stream TV',...newsManifest})")
}
export {newsManifest,newsRoute,installNews,refreshNews}
import {pathToFileURL} from 'node:url'
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const fs=await import('node:fs'),assert=(await import('node:assert/strict')).default
 const {execFileSync}=await import('node:child_process')
 const path=await import('node:path')
 assert.equal(newsRoute('catalog/tv/hsnews.json').metas.length,5)
 assert.equal(newsRoute('stream/tv/hsnews:kan.json').streams.length,1)
 assert.equal(newsRoute('catalog/tv/hsnews/search=13.json').metas[0].id,'hsnews:reshet')
 assert.equal(newsRoute('play/tt1234567'),null)
 assert.equal(newsRoute('stream/tv/hsnews:unknown.json').streams.length,0)
 if(process.argv[2]==='--test'){
 await refreshNews()
 console.log('Channels:',newsRows.size,'With direct sources:',[...newsRows.values()].filter(x=>x.streams.length).length)
 }else{
 for(const file of process.argv.slice(2)){
 if(!/^[a-z0-9_-]+\.mjs$/i.test(file)||path.resolve(file)!==path.resolve(path.dirname(process.argv[1]),file))throw Error('Run from the addon directory with news.mjs beside the target')
 const src=fs.readFileSync(file,'utf8'),next=withNews(src)
 if(src===next){console.log(file,'already updated');continue}
 const tmp=file+'.news-check.mjs'
 fs.writeFileSync(tmp,next,{flag:'wx'})
 try{
 execFileSync(process.execPath,['--check',tmp])
 fs.copyFileSync(file,file+'.before-news-'+Date.now()+'.bak',fs.constants.COPYFILE_EXCL)
 fs.renameSync(tmp,file)
 console.log(file,'updated. Restart its PM2 process and re-add the same manifest URL in Stremio.')
 }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
 }
 }
}
