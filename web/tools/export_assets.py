"""Build the offline layout assets from zen-poster-mvp (commit 3a8895f)."""
import json, sys, re
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageOps
from fontTools.ttLib import TTFont

ROOT = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(ROOT))
import config as c
import api_server as api
import poster
OUT = Path(__file__).resolve().parents[1] / 'public' / 'posters'
OUT.mkdir(parents=True,exist_ok=True)

def save(name, data):
    (OUT / (name+'.json')).write_text(json.dumps(data, ensure_ascii=False, separators=(',',':')),encoding='utf-8')

def gallery_item(pair):
    i,item = pair
    with Image.open(ROOT/'assets'/'backgrounds'/item['name']) as src:
        src.draft('RGB',(2200,2200))
        src.thumbnail((2800,2800),Image.Resampling.LANCZOS)
        im = ImageOps.exif_transpose(src)
        im.save(OUT/f'p{i}.webp',quality=88,method=4)
        im.thumbnail((450,450))
        im.save(OUT/f't{i}.webp',quality=77)
    return dict(item,url=f'./posters/p{i}.webp',thumb=f'./posters/t{i}.webp')

def atlas(job):
    # Rasterized glyphs retain Pillow's hinted metrics without distributing source font files.
    name, path, size, chars = job
    font=poster.ImageFont.truetype(path,size)
    available=TTFont(path).getBestCmap()
    glyphs={}
    x=y=height=0
    sheet=Image.new('L',(2048,2048))
    for char in chars:
        if ord(char) not in available: continue
        mask, (dx,dy)=font.getmask2(char,mode='L')
        w,h=mask.size
        if x+w>2048: x=0; y+=height+2; height=0
        if y+h>2048: raise ValueError(name)
        if w and h: sheet.paste(Image.frombytes('L',(w,h),bytes(mask)),(x,y))
        glyphs[char]=[x,y,w,h,dx,dy,round(font.getlength(char))]
        x+=w+2; height=max(height,h)
    sheet=sheet.crop((0,0,2048,y+height))
    image=Image.new('RGBA',sheet.size,'white')
    image.putalpha(sheet)
    image.save(OUT/(name+'.webp'),lossless=True,method=3)
    save(name,glyphs)

def common_chars():
    chars=set(''.join(c.DEFAULT_COPY_DATA.values())+''.join(''.join(t.get('field_defaults',{}).values()) for t in c.TEMPLATE_MASTER_CONFIG.values()))
    chars.update(chr(i) for i in range(32,127))
    chars.update('静心学堂文化茶会公益课程报名活动修习读书分享智慧开班同喜禅坐瑜伽欢迎您参加上海北京深圳广州成都香港台灣松山谷一二三四五六七八九十年月日周星期上午下午晚上地点地址时间主题联系老师义工春夏秋冬，。！？、“”‘’（）【】《》：；—·～　')
    return ''.join(sorted(chars-set('\n\t\r')))

def font_jobs():
    fonts={**poster.get_font_cache(str(ROOT)),**poster._cert_draw_fonts(str(ROOT))}
    aliases={}; styles={}; jobs=[]
    common=common_chars()
    # Supplemental GB2312 bitmaps are fetched only for custom copy, by typeface.
    extra=''.join(bytes([a,b]).decode('gb2312','ignore') for a in range(176,248) for b in range(161,255))
    extra=''.join(ch for ch in extra if ch not in common)
    faces={}
    for role,font in fonts.items():
        face=faces.setdefault(font.path,'face'+str(len(faces)))
        key=face+'-'+str(font.size)
        if key not in aliases:
            aliases[key]=role
            jobs.append((key,font.path,font.size,common))
        styles[role]=dict(key=key,size=font.size,ascent=font.getmetrics()[0],line=font.getbbox('A')[3],face=face)
    for path,face in faces.items():
        for i in range(0,len(extra),1024):
            jobs.append((face+'-extra'+str(i//1024),path,52,extra[i:i+1024]))
    save('styles',dict(styles=styles,extra=extra,chunk=1024,extraSize=52,
        ascents={face:poster.ImageFont.truetype(path,52).getmetrics()[0] for path,face in faces.items()}))
    return jobs

def main():
    save('types',api.template_types())
    save('defaults',api.default_copy())
    layouts={}
    for group in api.template_types():
        items=api.templates(group['name'])
        for t in items:
            name=t['name']; cfg=c.TEMPLATE_MASTER_CONFIG[name]
            code=re.search('[BCD][0-9]+$',name)[0]
            empty={key:'' for key in cfg['include']}
            mask=poster.paint_poster(name,cfg,None,None,None,empty,poster.get_font_cache(str(ROOT)),font_dir=str(ROOT),transparent_background=True)
            mask.save(OUT/(code+'.webp'),lossless=True,method=4)
            t.update(cfg,code=code,mask='./posters/'+code+'.webp')
            for item in cfg.get('fixed_text1',[])+cfg.get('fixed_text2',[]):
                t['coords'][item['key']]=item['pos']
        layouts[group['name']]=items
    save('layouts',layouts)
    with ProcessPoolExecutor(4) as pool:
        photos=list(pool.map(gallery_item,enumerate(api.gallery()['items'])))
        save('gallery',photos)
        print('gallery',len(photos),flush=True)
        list(pool.map(atlas,font_jobs()))
    print('done',flush=True)

if __name__=='__main__': main()
