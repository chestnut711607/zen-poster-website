from pathlib import Path
import sys
root=Path(sys.argv[1]).resolve()
sys.path.insert(0,str(root))
import api_server as a
for t in a.templates():
    n=t['name']
    data={**a.DEFAULT_COPY_DATA,**t['field_defaults']}
    overlay=a.paint_poster(n,a.TEMPLATE_MASTER_CONFIG[n],None,None,None,data,a.get_font_cache(str(root)),font_dir=str(root),transparent_background=True)
    overlay.save('qa-reference/'+n[-2:]+'.png')
