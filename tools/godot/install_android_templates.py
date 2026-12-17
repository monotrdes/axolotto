"""Install exact official Godot Android templates without fetching the full TPZ.

Uses HTTPS byte ranges and zipfile CRC verification. No executable is launched.
"""
from __future__ import annotations

import argparse
import io
import os
from pathlib import Path
import shutil
import tempfile
import urllib.request
import zipfile

VERSION = "4.7.2"
URL = f"https://github.com/godotengine/godot-builds/releases/download/{VERSION}-stable/Godot_v{VERSION}-stable_export_templates.tpz"


class RangeReader(io.RawIOBase):
    def __init__(self, url):
        self.url = url
        self.position = 0
        self.transferred = 0
        self.cache_start = -1
        self.cache = b""
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as response:
            self.length = int(response.headers["Content-Length"])

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=io.SEEK_SET):
        target = offset if whence == io.SEEK_SET else self.position + offset if whence == io.SEEK_CUR else self.length + offset
        if target < 0:
            raise ValueError("Negative seek")
        self.position = target
        return target

    def read(self, size=-1):
        size = self.length - self.position if size < 0 else min(size, self.length - self.position)
        if size <= 0:
            return b""
        output = bytearray()
        while size:
            offset = self.position - self.cache_start
            if not 0 <= offset < len(self.cache):
                start = self.position
                end = min(self.length - 1, start + max(size, 4 * 1024 * 1024) - 1)
                request = urllib.request.Request(self.url, headers={"Range": f"bytes={start}-{end}"})
                with urllib.request.urlopen(request, timeout=120) as response:
                    if response.status != 206 or response.headers.get("Content-Range") != f"bytes {start}-{end}/{self.length}":
                        raise OSError("Server did not honor exact byte range")
                    block = response.read(end - start + 2)
                    if len(block) != end - start + 1:
                        raise OSError("Incomplete or oversized byte range")
                self.cache_start, self.cache = start, block
                self.transferred += len(block)
                offset = 0
            chunk = self.cache[offset:offset + size]
            output.extend(chunk)
            self.position += len(chunk)
            size -= len(chunk)
        return bytes(output)


def install(names, destination):
    destination.mkdir(parents=True, exist_ok=True)
    reader = RangeReader(URL)
    with zipfile.ZipFile(reader) as archive:
        for name in names:
            info = archive.getinfo(f"templates/{name}")
            print(f"Installing official {VERSION} {name}: {info.file_size:,} bytes", flush=True)
            temporary = None
            try:
                with tempfile.NamedTemporaryFile(dir=destination, prefix=name + ".", suffix=".tmp", delete=False) as output:
                    temporary = Path(output.name)
                    with archive.open(info) as source:
                        shutil.copyfileobj(source, output, length=1024 * 1024)
                if temporary.stat().st_size != info.file_size:
                    raise OSError("Template size mismatch")
                # Reading ZipExtFile through EOF verifies the ZIP entry CRC.
                temporary.replace(destination / name)
                print(f"Installed {destination / name}; fetched {reader.transferred:,} bytes", flush=True)
            finally:
                if temporary is not None and temporary.exists():
                    temporary.unlink()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", action="store_true", help="Also install unsigned release template")
    args = parser.parse_args()
    target = Path(os.environ["APPDATA"]) / "Godot/export_templates/4.7.2.stable"
    install(["android_debug.apk", "android_release.apk"] if args.release else ["android_debug.apk"], target)
