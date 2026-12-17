import pytest
from app.services.campaign_balance import analyze_layouts, completion_turn, simulate_loadout_curve


def test_completion_turn_uses_layout_positions_and_fair_draw_order():
    board = list(range(1, 17))
    assert completion_turn(board, list(range(1, 55)), ("line",)) == 4
    assert completion_turn(board, list(range(1, 55)), ("line", "full_board")) == 16


def test_balance_probe_covers_requested_many_board_curve():
    rows = simulate_loadout_curve(trials=5)
    assert {(row["player_boards"], row["enemy_boards"]) for row in rows} == {
        (player, enemy) for player in (1, 2, 3, 4) for enemy in (1, 2, 3, 5, 8, 12, 15, 20)
    }
    assert all(0 <= row["win_rate"] <= 1 for row in rows)


def test_layout_probe_validates_canonical_unique_cards():
    with pytest.raises(ValueError):
        analyze_layouts([[1] * 16], trials=1)
    report = analyze_layouts([list(range(1, 17)), list(range(17, 33))], trials=5)
    assert report["trials"] == 5
    assert len(report["layouts"]) == 2
