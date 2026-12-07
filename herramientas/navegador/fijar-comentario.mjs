#!/usr/bin/env node
// fijar-comentario.mjs <videoId> <commentId> <@handle-esperado>  — fija un comentario propio en la página de reproducción (piloto 8777).
// Lanzar bajo: flock -w 1800 /tmp/piloto.lock node fijar-comentario.mjs ...
const P = "http://127.0.0.1:8777";
const get = async (r, q = {}) => (await fetch(`${P}${r}?${new URLSearchParams(q)}`)).text();
const ev = async (js) => JSON.parse(await get("/eval", { js }));
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const [vid, cid, handle] = process.argv.slice(2);
await get("/ir", { url: `https://www.youtube.com/watch?v=${vid}&lc=${cid}` });
await dormir(5000);
let ok = false;
for (let i = 0; i < 8 && !ok; i++) {
  await ev(`window.scrollTo(0, 700+${i}*500); 1`); await dormir(2000);
  ok = await ev(`!!document.querySelector('ytd-comment-thread-renderer')`);
}
const info = await ev(`(()=>{const ts=[...document.querySelectorAll('ytd-comment-thread-renderer')];const t=ts.find(t=>t.innerText.includes(${JSON.stringify(handle)}));return t?{pinned:/Pinned by/i.test(t.innerText),txt:t.innerText.slice(0,120)}:{n:ts.length}})()`);
console.log(vid, JSON.stringify(info));
if (!info.txt) process.exit(2);
if (info.pinned) { console.log("ya fijado"); process.exit(0); }
// menú ⋮ del hilo propio
await ev(`(()=>{const t=[...document.querySelectorAll('ytd-comment-thread-renderer')].find(t=>t.innerText.includes(${JSON.stringify(handle)}));t.scrollIntoView({block:'center'});t.querySelector('button[aria-label="Action menu"]')?.click();return 1})()`);
await dormir(1200);
const m = await ev(`(()=>{const it=[...document.querySelectorAll('ytd-menu-service-item-renderer, yt-list-item-view-model, tp-yt-paper-item')].map(e=>e.innerText.trim());return it})()`);
console.log("menu", JSON.stringify(m));
const click = await ev(`(()=>{const e=[...document.querySelectorAll('ytd-menu-service-item-renderer, yt-list-item-view-model, tp-yt-paper-item')].find(e=>/^\\s*Pin\\s*$/i.test(e.innerText));if(!e)return false;e.click();return true})()`);
console.log("clic Pin", click); await dormir(1500);
const conf = await ev(`(()=>{const b=[...document.querySelectorAll('yt-confirm-dialog-renderer button, tp-yt-paper-dialog button, yt-button-renderer button')].find(b=>/^\\s*Pin\\s*$/i.test(b.innerText));if(!b)return false;b.click();return true})()`);
console.log("confirmar", conf); await dormir(2500);
const fin = await ev(`(()=>{const t=[...document.querySelectorAll('ytd-comment-thread-renderer')].find(t=>t.innerText.includes(${JSON.stringify(handle)}));return t&&/Pinned by/i.test(t.innerText)})()`);
console.log("fijado:", fin);
