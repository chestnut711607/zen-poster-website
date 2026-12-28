import type { RenderParams, TemplateItem } from './api';
type XY = [number,number];
export type Layout = TemplateItem & {
  code:string; mask:string; coords:Record<string,XY>; align:string; logo_anchor?:string;
  field_anchors?:Record<string,string>; field_colors?:Record<string,string>;
  cert_body_max_width_px?:number; cert_draw_name_underline?:boolean; cert_title_cn_tracking_px?:number;
};
type Style = { key:string; size:number; ascent:number; line:number; face:string };
type Fonts = { styles:Record<string,Style>; extra:string; chunk:number; extraSize:number; ascents:Record<string,number> };
type Glyph = [number,number,number,number,number,number,number];
type Atlas = { glyphs:Record<string,Glyph>; image:HTMLImageElement };
type Pen = CanvasRenderingContext2D;
type Letter = { width:number; top:number; bottom:number; paint:(x:number,y:number)=>void };

export async function asset<T>(name:string):Promise<T> {
  const res=await fetch('./posters/'+name+'.json');
  if(!res.ok) throw Error('素材暂时无法加载，请重试。');
  return res.json();
}
export function cached<T>(load:(name:string)=>Promise<T>,limit:number){
  const map=new Map<string,Promise<T>>();
  return (key:string)=>{
    const present=map.get(key);
    if(present){ map.delete(key); map.set(key,present); return present; }
    const value=load(key).catch(e=>{ if(map.get(key)===value) map.delete(key); throw e; });
    if(map.size>=limit) map.delete(map.keys().next().value!);
    map.set(key,value);
    return value;
  };
}
async function decode(url:string) {
  const img=new Image();
  img.src=url;
  await img.decode();
  return img;
}
const fonts=cached(asset<Fonts>,1);
const photos=cached(decode,1);
const layers=cached(decode,3);
const atlases=cached<Atlas>(async name=>{
  const [glyphs,image]=await Promise.all([asset<Record<string,Glyph>>(name),decode('./posters/'+name+'.webp')]);
  return {glyphs,image};
},12);

function role(k:string,t:Layout){
  const special=/^C[56]$/.test(t.code);
  if(k.startsWith('cert_')) return k;
  if(k.startsWith('fixed_') || k.startsWith('course_qr_tip')) return 'qr_text';
  if(k.startsWith('sched_')) return k.replace(/_\d+$/,'');
  if(k.startsWith('day_date')) return special?'day_date_c56':'sched_label_cn';
  if(k.startsWith('day_time')) return 'day_time';
  if(k.startsWith('day_cont')) return 'day_cont';
  if(k.startsWith('day_week')) return 'sched_name_cn';
  if(k.includes('label')) return /^B[3-8]$/.test(t.code)?'label':'label_34';
  switch(k){
    case 'course_title_cn': return special?'course_title_c56_cn':'sched_label_cn';
    case 'course_date_range': return 'course_date_range';
    case 'title_text_cn': case 'title_text_mm1': return 'main';
    case 'title_text_mm2': return 'sub2';
    case 'course_title_eg': case 'title_text_eg': return 'sub';
    case 'date_num': return 'date_big';
    case 'date_year_week': case 'date_time': return 'time';
    default: return 'content';
  }
}
function gap(k:string,t:Layout){
  if(k.startsWith('fixed_')) return 4;
  if(k.startsWith('cert_')) return ({cert_body:58,cert_title_cn:50,cert_title_eg:24,cert_footer:4} as Record<string,number>)[k]??0;
  if(k==='course_title_cn') return /^C[56]$/.test(t.code)?35:10;
  if(k==='course_qr_tip_cn') return 8;
  if(k==='course_qr_tip_eg') return 6;
  if(k.includes('title')) return k.includes('cn')?19:8;
  if(k.includes('cont')||k.includes('tip')) return /_[bc]/.test(k)?14:k.includes('eg')?10:20;
  return 0;
}

function letter(ctx:Pen, char:string, style:Style, pack:Fonts, sheets:Map<string,Atlas>):Letter{
  let sheet=sheets.get(style.key)!;
  let scale=1, baseline=0;
  if(!sheet.glyphs[char]){
    const index=pack.extra.indexOf(char);
    const extra=index<0?undefined:sheets.get(style.face+'-extra'+Math.floor(index/pack.chunk));
    if(extra?.glyphs[char]){
      sheet=extra;
      scale=style.size/pack.extraSize;
      baseline=style.ascent-pack.ascents[style.face]*scale;
    }else{
      const metrics=ctx.measureText(char);
      return {width:metrics.width,top:style.ascent-metrics.actualBoundingBoxAscent,bottom:style.ascent+metrics.actualBoundingBoxDescent,
        paint:(x,y)=>ctx.fillText(char,x,y+style.ascent)};
    }
  }
  const [sx,sy,w,h,dx,dy,advance]=sheet.glyphs[char];
  const top=baseline+dy*scale;
  return {width:advance*scale,top,bottom:top+h*scale,paint:(x,y)=>{
    if(w&&h) ctx.drawImage(sheet.image,sx,sy,w,h,Math.round(x+dx*scale),Math.round(y+top),w*scale,h*scale);
  }};
}
function field(ctx:Pen,t:Layout,k:string,value:string,style:Style,pack:Fonts,sheets:Map<string,Atlas>){
  const [x,y]=t.coords[k];
  const anchor=t.field_anchors?.[k]??t.align;
  const center=anchor==='hcenter_la', topAligned=center||anchor==='multiline_left_la';
  const spaced=/^C[56]$/.test(t.code);
  const tracking=k==='cert_title_cn'?(t.cert_title_cn_tracking_px??6):
    spaced&&k.startsWith('day_date')&&!value.includes('\n')?6:0;
  const limit=k==='cert_body'?(t.cert_body_max_width_px??840):Infinity;
  ctx.font=style.size+'px '+(['face1','face2','face4'].includes(style.face)?'sans-serif':'serif');
  const lines:Letter[][]=[];
  for(const raw of value.split('\n')){
    let line:Letter[]=[], run=0;
    for(const ch of raw){
      const glyph=letter(ctx,ch,style,pack,sheets);
      if(run && run+glyph.width>limit){ lines.push(line); line=[]; run=0; }
      line.push(glyph); run+=glyph.width;
    }
    lines.push(line);
  }
  const widths=lines.map(l=>l.reduce((w,g)=>w+g.width,0)+Math.max(0,l.length-1)*tracking);
  const widest=Math.max(...widths);
  let pos=y;
  lines.forEach((line,i)=>{
    const width=widths[i];
    const top=line.length?Math.min(...line.map(g=>g.top)):0;
    const bottom=line.length?Math.max(...line.map(g=>g.bottom)):0;
    const start=x-(center?width/2:anchor==='ma'?widest/2:anchor==='ra'?widest:0);
    const base=topAligned?pos-top:pos;
    let left=start;
    for(const glyph of line){ glyph.paint(left,base); left+=glyph.width+tracking; }
    if(k==='cert_name'&&t.cert_draw_name_underline&&value.trim()&&i===lines.length-1)
      ctx.fillRect(start,base+bottom+8,width,2);
    pos=base+(topAligned||spaced&&k==='course_title_cn'?bottom:style.line)+gap(k,t);
  });
}

function canvas(width:number){
  const c=document.createElement('canvas');
  c.width=width; c.height=Math.round(width*1920/1080);
  const ctx=c.getContext('2d');
  if(!ctx) throw Error('浏览器可用内存不足，请关闭其他页面后重试。');
  ctx.scale(width/1080,width/1080);
  return ctx;
}
async function drawText(ctx:Pen,t:Layout,data:Record<string,string>){
  const pack=await fonts('styles');
  const keys=t.include.filter(k=>!['qr','logo','course_slogan'].includes(k)&&t.coords[k]&&data[k]);
  const needed=new Set<string>();
  const fields=keys.map(k=>{
    const style=pack.styles[role(k,t)];
    needed.add(style.key);
    for(const ch of data[k]){
      const idx=pack.extra.indexOf(ch);
      if(idx>=0) needed.add(style.face+'-extra'+Math.floor(idx/pack.chunk));
    }
    return {k,style,color:t.field_colors?.[k]??t.color};
  });
  const sheets=new Map<string,Atlas>();
  await Promise.all([...needed].map(async id=>sheets.set(id,await atlases(id))));
  const ink=canvas(ctx.canvas.width);
  for(const color of new Set(fields.map(f=>f.color))){
    ink.clearRect(0,0,1080,1920);
    ink.fillStyle='white';
    for(const f of fields) if(f.color===color) field(ink,t,f.k,data[f.k],f.style,pack,sheets);
    ink.globalCompositeOperation='source-in';
    ink.fillStyle=color; ink.fillRect(0,0,1080,1920);
    ink.globalCompositeOperation='source-over';
    ctx.drawImage(ink.canvas,0,0,1080,1920);
  }
  ink.canvas.width=0;
}

export async function render(t:Layout,p:RenderParams){
  const ctx=canvas(p.width);
  try {
    if(!p.overlayOnly){
      ctx.fillStyle='#fff';ctx.fillRect(0,0,1080,1920);
      if(p.bg){
        const photo=await photos(p.bg.url);
        const tr=p.transform??{scale:1,x:0,y:0};
        const ratio=Math.max(1080/photo.naturalWidth,1920/photo.naturalHeight)*tr.scale;
        const w=photo.naturalWidth*ratio,h=photo.naturalHeight*ratio;
        ctx.drawImage(photo,(1080-w)/2+tr.x,(1920-h)/2+tr.y,w,h);
      }
    }
    ctx.drawImage(await layers(t.mask),0,0,1080,1920);
    if(p.logoId&&t.include.includes('logo')){
      const logo=await layers(p.logoId);
      const [x,y]=t.coords.logo;
      const width=Math.max(1,Math.floor(68*logo.naturalWidth/logo.naturalHeight));
      const a=t.logo_anchor??t.align;
      ctx.drawImage(logo,x-(a==='mm'?Math.floor(width/2):a==='ra'?width:0),y,width,68);
    }
    await drawText(ctx,t,p.data);
    if(p.qrId&&t.include.includes('qr')){
      const [x,y]=t.coords.qr;
      ctx.drawImage(await layers(p.qrId),x,y,130,130);
    }
    return await new Promise<Blob>((resolve,reject)=>ctx.canvas.toBlob(
      blob=>blob?resolve(blob):reject(Error('无法生成图片')), 'image/'+p.format,0.93));
  }finally{ctx.canvas.width=0;}
}
