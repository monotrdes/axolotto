import importlib.util
import json
from pathlib import Path

MODULE = Path(__file__).resolve().parents[1] / "prepare_public_config.py"
spec = importlib.util.spec_from_file_location("prepare_public_config", MODULE)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def clear_public(monkeypatch):
    for key in module.PUBLIC_NAMES:
        monkeypatch.delenv(key, raising=False)


def test_missing_configuration_does_not_write(tmp_path, monkeypatch):
    clear_public(monkeypatch)
    result = module.prepare(tmp_path)
    assert result["missing"] == ["supabase_url", "supabase_public_key"]
    assert not (tmp_path / "godot-client/config.local.json").exists()


def test_only_public_fields_are_imported_and_existing_config_preserved(tmp_path, monkeypatch):
    clear_public(monkeypatch)
    frontend = tmp_path / "frontend"
    frontend.mkdir()
    (frontend / ".env.local").write_text('NEXT_PUBLIC_SUPABASE_URL="https://example.supabase.co"\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fixture\nSUPABASE_SERVICE_ROLE_KEY=never-export\n', encoding="utf8")
    assert module.prepare(tmp_path)["written"]
    destination = tmp_path / "godot-client/config.local.json"
    data = json.loads(destination.read_text())
    assert data["supabase_public_key"] == "sb_publishable_fixture"
    assert "never-export" not in destination.read_text()
    assert not module.prepare(tmp_path)["written"]


def test_secret_in_public_variable_is_rejected(tmp_path, monkeypatch):
    clear_public(monkeypatch)
    monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_forbidden")
    assert module.prepare(tmp_path)["missing"] == ["supabase_public_key"]
    assert not module.public_key("e30.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signature")
