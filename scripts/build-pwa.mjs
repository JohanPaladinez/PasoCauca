import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
async function walk(dir) {
  const list = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = dir + "/" + e.name;
    if (e.isDirectory()) list.push(...(await walk(p)));
    else if (e.name !== "sw.js") list.push(p);
  }
  return list;
}
const root = "dist/client";
const files = (await walk(root)).sort();
const hash = createHash("sha256");
for (const file of files) hash.update(await readFile(file));
const cache = "paso-demo-" + hash.digest("hex").slice(0, 12);
await writeFile(
  root + "/sw.js",
  `const CACHE=${JSON.stringify(cache)};const FILES=${JSON.stringify(files.map((f) => "./" + f.slice(root.length + 1)))};
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('paso-demo-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/descargar/'))return;
if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match(new URL('./index.html',self.registration.scope).href)));return;}
if(FILES.some(f=>new URL(f,self.registration.scope).href===url.href)){event.respondWith(caches.match(event.request).then(found=>found||fetch(event.request)));}});
`,
);
console.log("PWA preparada:", cache, files.length, "archivos locales");
