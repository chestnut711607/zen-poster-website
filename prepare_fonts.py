"""Resolve Git LFS placeholders at build time, before serving any posters."""
import hashlib
import os
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

from PIL import ImageFont

ROOT = Path(__file__).resolve().parent
# Immutable public revision containing the seven fonts used by these templates.
SOURCE = ("https://media.githubusercontent.com/media/chestnut711607/"
          "zen-poster-website/9c0532869947f9234dfacb8c535d2a077d0aafba/")
FONTS = (
    "HarmonyOS_Sans_SC_Light.ttf", "HarmonyOS_Sans_SC_Medium.ttf",
    "HarmonyOS_Sans_SC_Regular.ttf", "Huiwen-MinchoGBK-Regular.ttf",
    "SourceHanSerifCN-Heavy.otf", "SourceHanSerifCN-Medium.otf",
    "SourceHanSerifSC-SemiBold.otf",
)


def prepare(path: Path) -> None:
    with path.open("rb") as source:
        header = source.read(512)
    if header.startswith(b"version https://git-lfs.github.com/spec/v1"):
        fields = dict(line.split(" ", 1) for line in header.decode().splitlines())
        with TemporaryDirectory(dir=path.parent) as temp:
            candidate = Path(temp) / path.name
            with urlopen(SOURCE + path.name, timeout=90) as response, candidate.open("wb") as target:
                shutil.copyfileobj(response, target)
            with candidate.open("rb") as source:
                digest = hashlib.file_digest(source, "sha256").hexdigest()
            if fields["oid"] != "sha256:" + digest or candidate.stat().st_size != int(fields["size"]):
                raise ValueError(f"Invalid LFS download: {path.name}")
            os.replace(candidate, path)
    ImageFont.truetype(str(path), 24)
    print(f"Verified {path.name}")


if __name__ == "__main__":
    for filename in FONTS:
        prepare(ROOT / filename)
