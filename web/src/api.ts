import { asset, cached, render, type Layout } from './render';
export type TemplateType = {
  name: string;
  desc: string;
  emoji: string;
  tag: string;
  available: boolean;
  template_count: number;
  preview_bg_color: string;
  preview_text_color: string;
};

export type BackgroundWindow = { x: number; y: number; width: number; height: number; allow_shrink: boolean };

export type TemplateItem = {
  background_window?: BackgroundWindow | null;
  name: string;
  color: string;
  bg_img: string;
  include: string[];
  field_defaults: Record<string, string>;
};

export type GalleryItem = { name: string; url: string; thumb?: string; width?: number; height?: number };

export type TemplateFileItem = { name: string; size: number };

export type BgRef =
  | { kind: "gallery"; name: string; url: string }
  | { kind: "upload"; id: string; url: string };

export type Transform = { scale: number; x: number; y: number };

export type RenderParams = {
  template: string;
  data: Record<string, string>;
  bg?: BgRef | null;
  logoId?: string | null;
  qrId?: string | null;
  transform?: Transform;
  width: number;
  format: "png" | "jpeg";
  overlayOnly?: boolean;
};

const layouts = cached(asset<Record<string,Layout[]>>,1);
const defaults = cached(asset<Record<string,string>>,1);
export const fetchDefaultCopy = () => defaults('defaults');
export const fetchTemplateTypes = () => asset<TemplateType[]>('types');
export const fetchTemplates = async (type:string) => (await layouts('layouts'))[type] ?? [];
export const fetchGallery = () => asset<GalleryItem[]>('gallery');
export const fetchTemplateFiles = async ():Promise<Record<string,TemplateFileItem[]>> => ({});

export async function uploadFile(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('请选择 JPG、PNG 或 WebP 图片。');
  if(file.size>32*1024*1024) throw Error('图片不能超过 32 MB。');
  const url=URL.createObjectURL(file);
  try {
    const im=new Image();
    im.src=url;
    await im.decode();
    if(im.naturalWidth*im.naturalHeight>50_000_000) throw Error('图片不能超过 5000 万像素。');
    return {id:url,url};
  } catch(e) {
    URL.revokeObjectURL(url);
    throw e instanceof DOMException?Error('无法读取这张图片，请换一张重试。'):e;
  }
}

// Limit simultaneous canvases when opening the nine-template gallery on phones.
let ready=Promise.resolve();
function paint(p:RenderParams){
  const task=ready.then(async()=>{
    const t=Object.values(await layouts('layouts')).flat().find(t=>t.name===p.template);
    if(!t) throw Error('模板加载失败，请重试。');
    return render(t,{...p,data:{...await fetchDefaultCopy(),...t.field_defaults,...p.data}});
  });
  ready=task.then(()=>{},()=>{});
  return task;
}

const previews=cached(async key=>paint(JSON.parse(key)),20);
export async function fetchRenderURL(p:RenderParams){
  const blob=await previews(JSON.stringify(p));
  return URL.createObjectURL(blob);
}
export async function downloadPoster(p:RenderParams,filename:string){
  const url=URL.createObjectURL(await paint(p));
  const a=document.createElement('a');
  a.href=url;
  a.download=filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
