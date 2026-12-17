"""Import only public native-client config from existing local environment files.

Does not print values, modify backend env files or send network requests.
"""
import argparse
import base64
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
PUBLIC_NAMES = {"NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL",
                "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"}


def read_public_env(path):
    result = {}
    if not path.is_file():
        return result
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        key, separator, value = line.strip().removeprefix("export ").partition("=")
        if separator and key in PUBLIC_NAMES:
            value = value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            result[key] = value
    return result


def public_key(key):
    if key.startswith("sb_publishable_"):
        return len(key) > len("sb_publishable_")
    try:
        parts = key.split(".")
        if len(parts) != 3:
            return False
        payload = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
        return isinstance(payload, dict) and payload.get("role") == "anon"
    except (ValueError, UnicodeError):
        return False


def https_url(value):
    parsed = urlsplit(value)
    return parsed.scheme == "https" and bool(parsed.hostname) and not parsed.username and not parsed.password and not parsed.query and not parsed.fragment


def prepare(root, api_base="https://api.axolot.to/api/v1", web_base="https://axolot.to"):
    values = {}
    for relative in ("backend/.env", ".env", "frontend/.env", "frontend/.env.local"):
        values.update(read_public_env(root / relative))
    values.update({key: value for key, value in os.environ.items() if key in PUBLIC_NAMES})
    url = values.get("NEXT_PUBLIC_SUPABASE_URL") or values.get("SUPABASE_URL", "")
    key = values.get("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") or values.get("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")
    missing = []
    if not https_url(url):
        missing.append("supabase_url")
    if not public_key(key):
        missing.append("supabase_public_key")
    if not https_url(api_base) or not api_base.endswith("/api/v1") or not https_url(web_base):
        raise ValueError("HTTPS public API/web URLs required")
    if missing:
        return {"written": False, "missing": missing}
    destination = root / "godot-client/config.local.json"
    if destination.exists():
        return {"written": False, "reason": "Existing native config preserved"}
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps({"api_base_url": api_base, "web_base_url": web_base,
                                       "supabase_url": url, "supabase_public_key": key,
                                       "allow_local_http": False}, indent=2) + "\n", encoding="utf-8")
    return {"written": True, "path": str(destination), "notice": "Public values only; excluded from APK exports"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api-base", default="https://api.axolot.to/api/v1")
    parser.add_argument("--web-base", default="https://axolot.to")
    args = parser.parse_args()
    print(json.dumps(prepare(ROOT, args.api_base, args.web_base), indent=2))
