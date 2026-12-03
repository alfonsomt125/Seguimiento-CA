// Prueba rápida en navegador sin red (datos de ejemplo, no toca Supabase).
// Uso: npm i -D playwright && npx playwright install chromium && node tools/smoke.js
const {chromium}=require('playwright');const path=require('path');
(async()=>{const b=await chromium.launch();
for(const w of [1300,390]){
  const p=await b.newPage({viewport:{width:w,height:850}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort());
  await p.goto('file://'+path.resolve('index.html'));await p.waitForTimeout(700);
  await p.evaluate(()=>{document.getElementById('loginScreen').style.display='none';openModule('inventario');});
  await p.waitForTimeout(300);
  console.log(w,'overflowX',await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'errores',errs);
  await p.close();}
await b.close();})();
