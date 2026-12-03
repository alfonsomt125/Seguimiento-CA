const fs=require('fs');const h=fs.readFileSync('index.html','utf8');
const m=[...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).sort((a,b)=>b.length-a.length)[0];
try{new Function(m);console.log('SYNTAX OK');}catch(e){console.log('ERR',e.message);}
