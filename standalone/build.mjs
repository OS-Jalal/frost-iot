import {build} from 'vite'
import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
const outDir=path.resolve('outputs/host1112')
const dict=JSON.parse(await readFile('standalone/en.json','utf8'))
function translate(s){return s.replace(/[\u0621-\u06ff][\u0600-\u06ff\u200c ]*/g,v=>(dict[v.trim()]??v.trim())+v.slice(v.trim().length)).replaceAll("fa-IR","en-GB").replaceAll('dir="rtl"','dir="ltr"').replaceAll("،",",")}
for(const en of [false,true]){
await build({configFile:false,root:'standalone',base:'./',publicDir:path.resolve('public'),build:{outDir,emptyOutDir:!en},plugins:[{
 name:'standalone-hiva',enforce:'pre',
 transform(source,id){
 if(id.endsWith('/app/useHiva.ts')){
 const call='await fetch("/api/fridge" + path, { cache: "no-store", signal })'
 if(!source.includes(call))throw Error('Check useHiva request')
 return 'import {GET} from "./api/fridge/route";\n'+source.replace(call,'await GET(new Request(new URL("./api/fridge"+path,location.href),{signal}))')
 }
 if(id.includes('/app/')&&/\.tsx?$/.test(id))return (en?translate(source):source).replaceAll('src="/','src="./')
 }
}]})
if(!en)await writeFile(path.join(outDir,"fa.tmp"),await readFile(path.join(outDir,'index.html')))
}
const html=path.join(outDir,'index.html')
await writeFile(path.join(outDir,"en.html"),(await readFile(html,'utf8')).replace('lang="fa" dir="rtl"','lang="en" dir="ltr"').replace(/<title>.*?<\/title>/,'<title>Frost | Refrigerator digital twin</title>'))
await writeFile(html,await readFile(path.join(outDir,"fa.tmp")))
await (await import("node:fs/promises")).unlink(path.join(outDir,"fa.tmp"))
const name=path.join(outDir,'manifest.webmanifest')
const manifest=JSON.parse(await readFile(name,'utf8'))
manifest.start_url='./'
manifest.icons[0].src='./favicon.svg'
await writeFile(name,JSON.stringify(manifest))