// Cálculo y utilidades que comparten index.html, expediente.html y panel.html
const Recupera=(()=>{
/* ===== TARIFAS: cambie aquí los precios (y también en funcion/cotizacion.js) ===== */
const PRECIOS={inscripcion:50,nit:65,declaracion:75,devolucion:150};
const MULTA=100; // multa de la DGI por cada declaración tardía
const TOPES={escolar:3600,hipoteca:15000,jubilacionPct:.10,jubilacionMax:15000};
// del año en curso hasta 2023; cada enero aparece solo el año nuevo
const YEARS=Array.from({length:Math.max(1,new Date().getFullYear()-2022)},(_,i)=>new Date().getFullYear()-i);
const GOOGLE='37166330228-29v6csd0gn19lh49je9vu8n9f2g7clot.apps.googleusercontent.com'; // público
/* ================================================================================= */
const SERVIDOR='https://mhtxvdngkotgltbgzjop.supabase.co/functions/v1/',KEY='sb_publishable_6sqbPKkM9Izb3KmYQ6JwQA_KCXr9a9O';
const open=y=>new Date()<new Date(y+1,0,1);
// la declaración de cada año vence el 15 de marzo del año siguiente
const late=y=>new Date()>=new Date(y+1,2,16);
const n=v=>Math.max(0,parseFloat(v)||0);
const r2=v=>Math.round((v+Number.EPSILON)*100)/100;
const money=v=>'B/.'+r2(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const tax=b=>r2(b<=11000?0:b<=50000?(b-11000)*.15:5850+(b-50000)*.25);
function calc(d){
  const gross=n(d.gross),school=d.kids.reduce((s,v)=>s+Math.min(n(v),TOPES.escolar),0),home=Math.min(n(d.home),TOPES.hipoteca);
  const pension=Math.min(n(d.pension),gross*TOPES.jubilacionPct,TOPES.jubilacionMax),med=n(d.medical)+n(d.insurance),all=school+home+pension+med;
  const due=tax(Math.max(0,gross-all)),held=d.held===''?tax(gross):n(d.held);
  return {school,home,pension,med,all,gross,held,due,back:gross?r2(Math.max(0,held-due)):0};
}
// reduce las fotos del celular
async function shrink(f){
  if(!/^image\//.test(f.type)||f.size<400*1024)return f;
  try{
    const b=await createImageBitmap(f),k=Math.min(1,1900/Math.max(b.width,b.height)),c=document.createElement('canvas');
    c.width=b.width*k;c.height=b.height*k;
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(b,0,0,c.width,c.height);
    const o=await new Promise(z=>c.toBlob(z,'image/jpeg',.75));
    return o&&o.size<f.size?o:f;
  }catch(e){return f;}
}
const TIPOS={salario:'Certificación de salario',cedula:'Cédula',nacimiento:'Certificado de nacimiento',escolar:'Gasto escolar',hipoteca:'Intereses de hipoteca',jubilacion:'Fondo de jubilación',medicos:'Gasto médico',seguro:'Seguro médico',otros:'Otro documento'};
// ===== clasificación automática: palabras que identifican cada tipo =====
const PISTAS={
  salario:/certificacion de salario|carta de trabajo|salario bruto|talonario|comprobante de pago de salario|ficha de pago/g,
  nacimiento:/certificado de nacimiento|partida de nacimiento|acta de nacimiento/g,
  hipoteca:/hipotec\w*/g,
  jubilacion:/jubilacion|fondos? de (?:pension|retiro|cesantia)\w*|pensiones|profuturo|progreso/g,
  seguro:/aseguradora|\bseguros\b|poliza|primas? pagadas?|prima de seguro|seguro medico/g,
  escolar:/colegio|escuela|instituto|academia|universidad|matricula|colegiatura|mensualidad escolar|utiles|uniforme|kinder|preescolar|escolar|educativ\w*/g,
  medicos:/farmacia|hospital|clinica|laboratorio|medic[oa]s?\b|medicamentos?|odontolog\w*|dental|consulta medica|optica|fisioterapia|pediatr\w*|radiolog\w*/g};
const plano=s=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
function clasificar(nombre,texto=''){
  const f=plano(nombre).replace(/\.[^.]*$/,'').replace(/[_-]+/g,' '),t=plano(texto);
  const pts=k=>new Set(f.match(PISTAS[k])).size*3+new Set(t.match(PISTAS[k])).size;
  let tipo=/\bcedula\b/.test(f)?'cedula':null;
  if(!tipo){const r=Object.keys(PISTAS).map(k=>[k,pts(k)]).sort((a,b)=>b[1]-a[1]);if(r[0][1]>0&&r[0][1]>r[1][1])tipo=r[0][0];}
  const num='[^\\d\\n]{0,40}?([\\d,]*\\d\\.\\d{2})(?!\\d)';
  let monto=null;
  for(const l of ['total a pagar','valor total','monto total','total general','total neto','total factura','(?<!sub[ -]?)\\btotal\\b(?! *(?:de )?(?:itbms|impuesto|descuento|recibido|exento|gravado|items|articulos))']){
    const m=[...t.matchAll(new RegExp(l+num,'g'))].at(-1);
    if(m){monto=parseFloat(m[1].replace(/,/g,''));break;}
  }
  const d=t.match(/(?:fecha|emision|emitid[oa])[^\d\n]{0,30}(?:\d{1,2}[\/-]\d{1,2}[\/-](20\d\d)|(20\d\d)-\d\d-\d\d)/)||t.match(/\b\d{1,2}[\/-]\d{1,2}[\/-](20\d\d)\b/);
  return {tipo,monto,anio:d?+(d[1]||d[2]):null};
}
// lee el texto de un PDF en el mismo dispositivo; las fotos se clasifican por su nombre
let lector;
const cargar=u=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=()=>no(new Error(u));document.head.append(s);});
async function leerFactura(f){
  let t='';
  if(/\.pdf$/i.test(f.name))try{
    await (lector??=cargar('pdfjs/pdf.min.js').catch(e=>{lector=null;throw e;}));
    pdfjsLib.GlobalWorkerOptions.workerSrc='pdfjs/pdf.worker.min.js';
    const task=pdfjsLib.getDocument({data:await f.arrayBuffer(),isEvalSupported:false}),d=await task.promise;
    for(let i=1;i<=Math.min(3,d.numPages);i++){
      const L={};
      for(const x of (await (await d.getPage(i)).getTextContent()).items)if(x.str.trim())(L[Math.round(x.transform[5]/3)]??=[]).push(x);
      t+=Object.keys(L).sort((a,b)=>b-a).map(k=>L[k].sort((a,b)=>a.transform[4]-b.transform[4]).map(x=>x.str).join(' ')).join('\n')+'\n';
    }
    task.destroy();
  }catch(e){}
  return clasificar(f.name,t);
}
// arma un .zip sin comprimir (PDF y fotos ya vienen comprimidos)
function zip(list){
  const T=Array.from({length:256},(_,i)=>{for(let k=0;k<8;k++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0;});
  const crc=u=>{let c=~0;for(const b of u)c=T[(c^b)&255]^(c>>>8);return ~c>>>0;};
  const parts=[],dir=[];let off=0;
  for(const {name,data} of list){
    const nm=new TextEncoder().encode(name),c=crc(data),h=new DataView(new ArrayBuffer(30)),d=new DataView(new ArrayBuffer(46));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(12,33,true);h.setUint32(14,c,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,nm.length,true);
    d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint16(14,33,true);d.setUint32(16,c,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,nm.length,true);d.setUint32(42,off,true);
    parts.push(h,nm,data);dir.push(d,nm);off+=30+nm.length+data.length;
  }
  const e=new DataView(new ArrayBuffer(22)),size=dir.reduce((s,x)=>s+x.byteLength,0);
  e.setUint32(0,0x06054b50,true);e.setUint16(8,list.length,true);e.setUint16(10,list.length,true);e.setUint32(12,size,true);e.setUint32(16,off,true);
  return new Blob([...parts,...dir,e],{type:'application/zip'});
}
// baja los documentos ordenados en carpetas por año
async function bajarTodo(docs,links,file){
  const url=Object.fromEntries(links.map(l=>[l.id,l.url])),out=[];
  for(const [i,d] of docs.entries()){
    const r=await fetch(url[d.id]);if(!r.ok)throw new Error('No se pudo bajar un documento. Intente de nuevo.');
    const dep=d.dependiente.replace(/[^\p{L}\p{N} _-]/gu,'');
    out.push({name:`${d.anio||'Personales'}/${TIPOS[d.tipo]}/${dep?dep+' - ':''}${String(i+1).padStart(3,'0')} ${d.nombre}`,data:new Uint8Array(await r.arrayBuffer())});
  }
  const a=document.createElement('a');a.href=URL.createObjectURL(zip(out));a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
return {PRECIOS,MULTA,TOPES,YEARS,SERVIDOR,KEY,TIPOS,open,late,n,r2,money,tax,calc,shrink,zip,bajarTodo,clasificar,leerFactura,GOOGLE,cargar};
})();
