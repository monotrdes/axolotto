"""Authentic workshop DTOs from isolated SQLite and trusted free construction grants.

No cleared-level/progression claim: grant helper supplies test copies only.
SQLite serial checks do not establish production concurrency correctness.
"""
from __future__ import annotations
import importlib
import json
import os
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
os.environ['DATABASE_URL'] = 'sqlite://'
os.environ['PRODUCT_MODE'] = 'non_gambling'
os.environ['ENABLE_FREE_GAMEPLAY'] = 'true'
os.environ['ENABLE_PAID_GAMEPLAY'] = 'false'

def assert_public(value):
    forbidden = {'email', 'phone', 'wallet_address', 'access_token', 'refresh_token',
                 'result_json', 'state_json', 'owner_id', 'user_id', 'deck', 'enemy_rolls'}
    if isinstance(value, dict):
        assert not forbidden.intersection(value), 'Private field in workshop fixture'
        for child in value.values():
            assert_public(child)
    elif isinstance(value, list):
        for child in value:
            assert_public(child)

def capture(checks=None):
    from sqlmodel import Session, SQLModel, create_engine
    from app.models.user import User
    for name in ('economy', 'items', 'axolotito', 'board', 'campaign', 'campaign_journey', 'campaign_collection'):
        importlib.import_module(f'app.models.{name}')
    from app.services import campaign_collection_service as collection
    from app.services import campaign_journey_service as journey
    from app.services.campaign_catalog import seed_campaign_catalog
    engine = create_engine('sqlite://')
    SQLModel.metadata.create_all(engine)
    try:
        with Session(engine) as db:
            uid = 'fixture:workshop'
            db.add(User(privy_did=uid, nickname='Explorador', tutorial_completed=True,
                age_band='adult_18_plus', terms_accepted_version=journey.DOCUMENT_VERSION,
                privacy_accepted_version=journey.DOCUMENT_VERSION))
            db.commit()
            seed_campaign_catalog(db)
            journey.bootstrap(db, uid)
            out = {'workshop_initial': collection.inventory(db, uid)}
            grants = collection.grant_construction_kit(db, uid, 3)
            db.commit()
            for grant in grants:
                collection.open_pack(db, uid, grant['id'])
            ready = collection.inventory(db, uid)
            out['workshop_ready'] = ready
            selected = [next(c['id'] for c in card['copies'] if c['status'] == 'available')
                for card in ready['cards'] if card['available']][:16]
            assert len(selected) == 16
            selected.reverse()  # Preserve explicit layout, never SQL IN ordering.
            if checks:
                checks(db, uid, selected, collection)
            created = collection.create_board(db, uid, 'fixture-workshop-create', 'Tabla del taller', selected)
            out['workshop_created'] = created
            out['workshop_recreated'] = collection.create_board(db, uid, 'fixture-workshop-create', 'Tabla del taller', selected)
            out['workshop_after_create'] = collection.inventory(db, uid)
            out['workshop_loadout'] = collection.set_loadout(db, uid, [created['id']])
            out['workshop_stats'] = collection.board_stats(db, uid, created['id'])
            out['workshop_dismantled'] = collection.dismantle_board(db, uid, created['id'])
            out['workshop_redismantled'] = collection.dismantle_board(db, uid, created['id'])
            out['workshop_after_dismantle'] = collection.inventory(db, uid)
            for snapshot in out.values():
                assert_public(snapshot)
            return out
    finally:
        engine.dispose()

if __name__ == '__main__':
    target = ROOT / 'godot-client/tests/fixtures'
    target.mkdir(parents=True, exist_ok=True)
    for name, payload in capture().items():
        (target / f'{name}.json').write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('Captured authentic workshop service fixtures (no progression forged).')
