"""Serial SQLite workshop service contracts; not PostgreSQL lock verification."""
import importlib.util
from pathlib import Path
import pytest
from fastapi import HTTPException
SCRIPT = Path(__file__).resolve().parents[1] / 'capture_workshop_fixtures.py'
spec = importlib.util.spec_from_file_location('capture_workshop_fixtures', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

@pytest.fixture(scope='module')
def snapshots():
    return module.capture()

def test_create_locks_exact_copies_preserves_layout_and_replays(snapshots):
    board = snapshots['workshop_created']
    assert snapshots['workshop_recreated'] == board
    ready = snapshots['workshop_ready']
    number_by_id = {copy['id']: card['number'] for card in ready['cards'] for copy in card['copies']}
    assert board['identity_numbers'] == [number_by_id[value] for value in board['copy_ids']]
    assert len(set(board['identity_numbers'])) == 16
    after = snapshots['workshop_after_create']
    selected = set(board['copy_ids'])
    copies = [c for card in after['cards'] for c in card['copies'] if c['id'] in selected]
    assert len(copies) == 16 and all(c['status'] == 'locked' for c in copies)
    assert board['transfer_eligible'] is False

def test_loadout_stats_and_dismantle_replay(snapshots):
    board = snapshots['workshop_created']
    assert snapshots['workshop_loadout']['board_ids'] == [board['id']]
    stats = snapshots['workshop_stats']
    assert stats['win_rate'] is None and stats['games_played'] == 0
    assert sum(stats['color_distribution'].values()) == 16
    assert snapshots['workshop_dismantled'] == snapshots['workshop_redismantled']
    assert snapshots['workshop_dismantled']['status'] == 'archived'
    after = snapshots['workshop_after_dismantle']
    assert board['id'] not in after['loadout']
    selected = set(board['copy_ids'])
    assert all(c['status'] == 'available' for card in after['cards'] for c in card['copies'] if c['id'] in selected)

def test_invalid_and_conflicting_payloads_do_not_mutate():
    def checks(db, uid, selected, service):
        from app.models.user import User
        db.add(User(privy_did="fixture:foreign", nickname="Otro"))
        db.commit()
        for values, expected in ((selected[:15], 422), ([selected[0]] * 16, 422)):
            with pytest.raises(HTTPException) as error:
                service.create_board(db, uid, 'invalid', 'Invalid', values)
            assert error.value.status_code == expected
        with pytest.raises(HTTPException) as error:
            service.create_board(db, 'fixture:foreign', 'foreign', 'Foreign', selected)
        assert error.value.status_code == 409
        result = service.create_board(db, uid, 'check-retry', '  Retry  ', selected)
        assert service.create_board(db, uid, 'check-retry', 'Retry', selected) == result
        for name, values in (('Changed', selected), ('Retry', list(reversed(selected)))):
            with pytest.raises(HTTPException) as error:
                service.create_board(db, uid, 'check-retry', name, values)
            assert error.value.status_code == 409
        with pytest.raises(HTTPException) as error:
            service.create_board(db, uid, 'new-locked', 'Locked', selected)
        assert error.value.status_code == 409
        with pytest.raises(HTTPException) as error:
            service.dismantle_board(db, 'fixture:foreign', result['id'])
        assert error.value.status_code == 404
        with pytest.raises(HTTPException) as error:
            service.set_loadout(db, 'fixture:foreign', [result['id']])
        assert error.value.status_code == 409
        service.dismantle_board(db, uid, result['id'])
    module.capture(checks)


def test_public_workshop_payloads(snapshots):
    for snapshot in snapshots.values():
        module.assert_public(snapshot)
    with pytest.raises(AssertionError):
        module.assert_public({'nested': [{'deck': [1, 2]}]})
