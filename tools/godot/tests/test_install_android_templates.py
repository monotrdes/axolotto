"""Byte-range transport and integrity checks without an HTTP server."""
import importlib.util
import io
from pathlib import Path
import zipfile

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "install_android_templates.py"
spec = importlib.util.spec_from_file_location("install_android_templates", SCRIPT)
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


class Response(io.BytesIO):
    def __init__(self, body, status, headers):
        super().__init__(body)
        self.status, self.headers = status, headers


def transport(payload, honor_range=True):
    def open_request(request, timeout):
        if request.get_method() == "HEAD":
            return Response(b"", 200, {"Content-Length": str(len(payload))})
        start, end = map(int, request.get_header("Range").removeprefix("bytes=").split("-"))
        return Response(payload[start:end + 1], 206 if honor_range else 200,
                        {"Content-Range": f"bytes {start}-{end}/{len(payload)}"})
    return open_request


def test_seek_and_cached_exact_ranges(monkeypatch):
    monkeypatch.setattr(installer.urllib.request, "urlopen", transport(b"abcdef"))
    reader = installer.RangeReader("https://example.test/archive")
    reader.seek(-3, io.SEEK_END)
    assert reader.read(2) == b"de"
    reader.seek(0)
    assert reader.read() == b"abcdef"
    assert reader.read() == b""


def test_range_ignored_is_rejected(monkeypatch):
    monkeypatch.setattr(installer.urllib.request, "urlopen", transport(b"abcdef", honor_range=False))
    reader = installer.RangeReader("https://example.test/archive")
    with pytest.raises(OSError, match="exact byte range"):
        reader.read(1)


def test_install_verified_entry_atomically(monkeypatch, tmp_path):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("templates/android_debug.apk", b"test-template")
    monkeypatch.setattr(installer.urllib.request, "urlopen", transport(buffer.getvalue()))
    installer.install(["android_debug.apk"], tmp_path)
    assert (tmp_path / "android_debug.apk").read_bytes() == b"test-template"
    assert not list(tmp_path.glob("*.tmp"))


def test_corrupt_entry_preserves_existing_template(monkeypatch, tmp_path):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as archive:
        archive.writestr("templates/android_debug.apk", b"uncorrupted-template")
    corrupted = buffer.getvalue().replace(b"uncorrupted-template", b"Xncorrupted-template")
    monkeypatch.setattr(installer.urllib.request, "urlopen", transport(corrupted))
    target = tmp_path / "android_debug.apk"
    target.write_bytes(b"existing")
    with pytest.raises(zipfile.BadZipFile, match="CRC"):
        installer.install(["android_debug.apk"], tmp_path)
    assert target.read_bytes() == b"existing"
    assert not list(tmp_path.glob("*.tmp"))
