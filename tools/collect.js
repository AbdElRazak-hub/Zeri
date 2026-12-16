// Liste toutes les phrases à synthétiser : "voix|texte" (n = narrateur FR, f/m = albanais)
const path=require('path');const L=require(path.join(__dirname,'..','lesson1.js'));
const s=new Set();const add=(v,t)=>t&&s.add(v+'|'+String(t).trim());
const nk=['f','m'];
for(const it of Object.values(L.items)){add('m',it.sq);it.prompts.forEach(p=>add('n',p));}
for(const b of L.blocks)for(const [k,a] of b.steps){
  if(k==='n')add('n',a); if(k==='f'||k==='m')add(k,a); if(k==='rep')add('m',a);
  if(k==='bu')a.forEach(p=>add('m',p)); if(k==='ant')add('m',typeof a==='string'?L.items[a].sq:a.sq);}
Object.values(L.lines).forEach(t=>add('n',t));
for(const d of L.drills){if(d.sq)add('f',d.sq);if(d.pairs)d.pairs.forEach(p=>add('f',p[0]));
  if(Array.isArray(d.ok)){add('f',d.ok.join(' '));[...d.ok,...d.extra].forEach(w=>add('f',w.replace(/[.,]/g,'')));}}
add('f','Ujë');
process.stdout.write(JSON.stringify([...s],null,0));
