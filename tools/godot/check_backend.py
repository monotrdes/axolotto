"""Read-only probe of the public campaign policy. Never sends credentials."""
import argparse
import json
import urllib.error
import urllib.request


def probe(api_base):
    if not api_base.startswith("https://") or not api_base.endswith("/api/v1"):
        raise ValueError("HTTPS API base ending in /api/v1 required")
    results = []
    for agent in ("GodotEngine/4.7.2", "Mozilla/5.0"):
        request = urllib.request.Request(api_base + "/product/policy", headers={"User-Agent": agent})
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                data = json.load(response)
                results.append({"agent": agent, "status": response.status,
                                "product_mode": data.get("product_mode"),
                                "free_play": data.get("gameplay", {}).get("free_play")})
        except urllib.error.HTTPError as error:
            results.append({"agent": agent, "status": error.code,
                            "server": error.headers.get("Server"),
                            "content_type": error.headers.get("Content-Type"),
                            "error": "Public policy was rejected; authenticated gameplay not verified."})
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            results.append({"agent": agent, "status": 0, "error_type": type(error).__name__})
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api-base", default="https://api.axolot.to/api/v1")
    args = parser.parse_args()
    print(json.dumps(probe(args.api_base), indent=2))
