"""Exercise a running build over HTTP, including its static frontend and PNG output."""
import io
import json
import re
import sys
from urllib.parse import quote, urlencode, urljoin
from urllib.request import Request, urlopen
from uuid import uuid4

from PIL import Image, ImageChops


def check(base):
    def fetch(path, data=None, headers=None):
        req = Request(urljoin(base, path), data=data, headers=headers or {})
        with urlopen(req, timeout=60) as response:
            return response.read()

    html = fetch("/").decode()
    assert "海报设计小魔方" in html
    assets = re.findall(r'(?:src|href)="([^"]+\.(?:js|css))"', html)
    assert len(assets) >= 2 and all(fetch(asset) for asset in assets)
    assert json.loads(fetch("/api/health"))["ok"]
    templates = json.loads(fetch("/api/templates"))
    name = "信息图表型C1"
    assert any(t["name"] == name and t["background_window"] for t in templates)
    gallery = json.loads(fetch("/api/gallery"))["items"]
    photo = next(item for item in gallery if item["name"] == "正念球1.jpg")
    assert fetch(quote(photo["thumb"])).startswith(b"\xff\xd8")

    logo = fetch("/brand/logo.png")
    boundary = uuid4().hex
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="logo.png"\r\n'
            'Content-Type: image/png\r\n\r\n').encode() + logo + f'\r\n--{boundary}--\r\n'.encode()
    uploaded = json.loads(fetch("/api/upload", body, {
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    }))

    def render(**params):
        form = urlencode(dict(template_name=name, bg_name=photo["name"], **params))
        image = Image.open(io.BytesIO(fetch("/api/render", form.encode())))
        assert image.format == "PNG" and image.size == (1080, 1920)
        return image.convert("RGB")

    diff = ImageChops.difference(render(), render(logo_upload_id=uploaded["id"]))
    left, top, right, _ = diff.getbbox()
    assert abs(left + right - 1080) <= 2 and top >= 1800
    photo = max(gallery, key=lambda item: item["width"] * item["height"])
    assert fetch(quote(photo["thumb"])).startswith(b"\xff\xd8")
    assert render().getbbox() is not None
    print(f"OK: {len(templates)} templates, {len(gallery)} photos, C1 logo centered, PNG 1080x1920")


if __name__ == "__main__":
    check(sys.argv[1])
