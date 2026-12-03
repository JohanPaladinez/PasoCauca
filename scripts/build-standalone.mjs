import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
let html=await readFile('dist/index.html','utf8');
const script=html.match(/<script[^>]+src="([^"]+)"[^>]*><\/script>/);
const style=html.match(/<link[^>]+href="([^"]+\.css)"[^>]*>/);
if(!script||!style)throw Error('No se encontraron los recursos compilados.');
const js=await readFile(resolve('dist',script[1].replace(/^\//,'')),'utf8');
// All application routes are eager; the unused framework loader remains in React Router.
if(/\bimport\s*\(\s*['"]/.test(js))throw Error('El bundle contiene un recurso dinámico externo.');
const cssPath=resolve('dist',style[1].replace(/^\//,''));let css=await readFile(cssPath,'utf8');
for(const match of [...css.matchAll(/url\(([^)]+)\)/g)]){
 const asset=match[1].replace(/^['"]|['"]$/g,'');if(asset.startsWith('data:'))continue;
 const bytes=await readFile(asset.startsWith('/')?resolve('dist',asset.slice(1)):resolve(dirname(cssPath),asset));
 css=css.replace(match[0],`url(data:font/woff2;base64,${bytes.toString('base64')})`);
}
html=html.replace(script[0],()=>'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script>').replace(style[0],()=>'<style>'+css+'</style>');
html=html.replace(/<link[^>]+(?:manifest|apple-touch-icon|rel="icon")[^>]*>/g,'');
await writeFile('Paso_Clinico_Demo.html',html);
console.log('Demo autónoma creada: Paso_Clinico_Demo.html');
