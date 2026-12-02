// Cálculo y utilidades que comparten index.html, expediente.html y panel.html
const Recupera=(()=>{
/* ===== TARIFAS: cambie aquí los precios (y también en funcion/cotizacion.js) ===== */
const PRECIOS={inscripcion:50,nit:65,declaracion:75,devolucion:150};
const MULTA=100; // multa de la DGI por cada declaración tardía
const TOPES={escolar:3600,hipoteca:15000,jubilacionPct:.10,jubilacionMax:15000};
const YEARS=[2026,2025,2024,2023];
/* ================================================================================= */
const SERVIDOR='https://mhtxvdngkotgltbgzjop.supabase.co/functions/v1/',KEY='sb_publishable_6sqbPKkM9Izb3KmYQ6JwQA_KCXr9a9O';
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const open=y=>new Date()<new Date(y+1,0,1);
// la declaración de cada año vence el 15 de marzo del año siguiente
const late=y=>new Date()>=new Date(y+1,2,16);
const n=v=>Math.max(0,parseFloat(v)||0);
const r2=v=>Math.round((v+Number.EPSILON)*100)/100;
const money=v=>'B/.'+r2(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const tax=b=>r2(b<=11000?0:b<=50000?(b-11000)*.15:5850+(b-50000)*.25);
function calc(d,y){
  const m=open(y)?+d.month:12,part=m<12,k=12/m,gross=n(d.gross),year12=gross*k;
  // x: 1 = gastos que ya tiene; k = los mismos gastos proyectados a diciembre
  const ded=x=>{
    const school=d.kids.reduce((s,v)=>s+Math.min(n(v)*x,TOPES.escolar),0),home=Math.min(n(d.home)*x,TOPES.hipoteca);
    const pension=Math.min(n(d.pension)*x,year12*TOPES.jubilacionPct,TOPES.jubilacionMax),med=(n(d.medical)+n(d.insurance))*x;
    return {school,home,pension,med,all:school+home+pension+med};
  };
  const a=ded(1),due=tax(Math.max(0,year12-a.all));
  // con el año incompleto se supone que el patrono retiene lo correcto hasta diciembre
  const held=part||d.held===''?tax(year12):n(d.held);
  return {...a,m,part,gross,year12,held,due,back:gross?r2(Math.max(0,held-due)):0,proj:r2(tax(year12)-tax(Math.max(0,year12-ded(k).all)))};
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
    out.push({name:`${d.anio||'Personales'}/${TIPOS[d.tipo]}${dep?' - '+dep:''} - ${String(i+1).padStart(3,'0')} ${d.nombre}`,data:new Uint8Array(await r.arrayBuffer())});
  }
  const a=document.createElement('a');a.href=URL.createObjectURL(zip(out));a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
return {PRECIOS,MULTA,TOPES,YEARS,SERVIDOR,KEY,MESES,TIPOS,open,late,n,r2,money,tax,calc,shrink,zip,bajarTodo};
})();
