"""Server-clock Lotería. One versioned room snapshot per table, no client clocks."""
import hashlib
import secrets
import time

from fastapi import HTTPException
from sqlalchemy import update
from sqlmodel import Session, select

from app.models.board import PlayerBoard
from app.models.campaign_collection import CampaignBoardAsset
from app.models.online import OnlineBoardResult, OnlineRoom
from app.models.social import FriendRelation, FriendStatus
from app.services.campaign_session_service import canonical_cards
from app.services.campaign_service import PATTERN_ROUTES

RNG = secrets.SystemRandom()
INTERVAL = 3500
TTL = 12 * 3600_000
NUMBERS = list(range(1, 55))


def now_ms():
    return time.time_ns() // 1_000_000


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def get_room(db: Session, code: str):
    room = db.exec(select(OnlineRoom).where(OnlineRoom.code == code.upper()).with_for_update()).first()
    if not room or room.code == "_QUEUE" or room.expires_ms <= now_ms():
        raise HTTPException(404, "La mesa no existe o ya caducó.")
    return room


def save(db, room, *, commit=True):
    # Conditional revision also protects SQLite, where FOR UPDATE is ignored.
    changed = db.execute(update(OnlineRoom).where(
        OnlineRoom.code == room.code, OnlineRoom.version == room.version
    ).values(state=room.state, version=room.version + 1).execution_options(synchronize_session=False))
    if changed.rowcount != 1:
        raise HTTPException(409, "La mesa cambió. Actualiza la partida.")
    if commit:
        db.commit()


def identify(room, uid, token):
    for player in room.state["players"]:
        if uid and player["uid"] == uid:
            return player
        if token and secrets.compare_digest(player["hash"], digest(token)):
            return player
    raise HTTPException(403, "No formas parte de esta mesa.")


def new_room(db, uid, name, pattern, pocito):
    # Bounded cleanup on creation, independent of permanent board results.
    expired = db.exec(select(OnlineRoom).where(OnlineRoom.expires_ms > 0,
        OnlineRoom.expires_ms <= now_ms()).limit(8).with_for_update(skip_locked=True)).all()
    for old in expired:
        if old.state["status"] in ("playing", "claiming"):
            advance(db, old, old.expires_ms + 300000)
        db.delete(old)
    code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(8))
    room = OnlineRoom(code=code, expires_ms=now_ms() + TTL, state={
        "players": [], "round": 1, "status": "waiting", "pattern": pattern, "pocito": pocito,
        "deck": [], "winning_boards": [], "host": None,
    })
    player, token = join_room(db, room, uid, name)
    room.state["host"] = player["id"]
    return room, player, token


def join_room(db, room, uid, name):
    state = room.state
    players = state["players"]
    if uid:
        for player in players:
            if player["uid"] == uid:
                return player, None
        peers = [p["uid"] for p in players if p["uid"]]
        if peers and db.exec(select(FriendRelation).where(
            FriendRelation.status == FriendStatus.BLOCKED,
            ((FriendRelation.user_a == uid) & FriendRelation.user_b.in_(peers)) |
            ((FriendRelation.user_b == uid) & FriendRelation.user_a.in_(peers))
        )).first():
            raise HTTPException(403, "No puedes unirte a esta mesa.")
    if state["status"] != "waiting" or len(players) >= 8:
        raise HTTPException(409, "La mesa está completa o ya empezó.")
    token = None if uid else secrets.token_urlsafe(32)
    player = {"id": secrets.token_hex(8), "uid": uid, "hash": digest(token) if token else "",
              "name": " ".join(name.split()) or f"Jugador {len(players)+1}",
              "ready": False, "wins": 0, "boards": [], "requests": []}
    players.append(player)
    return player, token


def ready(db, player, board_ids, count):
    uid = player["uid"]
    boards = []
    if uid:
        if not board_ids or len(set(board_ids)) != len(board_ids) or any(
            not i.isascii() or not i.isdigit() or len(i) > 10 or int(i) > 2147483647 for i in board_ids
        ):
            raise HTTPException(422, "Elige tablas distintas de tu colección.")
        rows = db.exec(select(CampaignBoardAsset, PlayerBoard).join(
            PlayerBoard, CampaignBoardAsset.player_board_id == PlayerBoard.id
        ).where(CampaignBoardAsset.user_id == uid, CampaignBoardAsset.status == "active",
                PlayerBoard.user_id == uid, PlayerBoard.is_dead == False, PlayerBoard.is_npc_pool == False,
                PlayerBoard.id.in_([int(i) for i in board_ids]))).all()
        by_id = {str(row.id): (asset, row) for asset, row in rows}
        if set(by_id) != set(board_ids):
            raise HTTPException(403, "Solo puedes usar tus tablas activas.")
        numbers = {v: k for k, v in enumerate(canonical_cards(db), 1)}
        for key in board_ids:
            asset, row = by_id[key]
            cards = [numbers.get(card) for card in row.card_ids]
            if None in cards or len(cards) != 16 or len(set(cards)) != 16:
                raise HTTPException(409, "Tabla incompatible.")
            boards.append(dict(id=key, name=asset.name, cards=cards, marks=[], asset=asset.id))
    else:
        if board_ids or not 1 <= count <= 4:
            raise HTTPException(422, "Selecciona de una a cuatro tablas temporales.")
        for i in range(count):
            boards.append(dict(id=f"g{i+1}", name=f"Tabla {i+1}", cards=RNG.sample(NUMBERS, 16), marks=[]))
    player.update(boards=boards, ready=True)


def grand(state):
    return bool(state["pocito"] and state["round"] % state["pocito"] == 0)


def pattern(state):
    return "full_board" if grand(state) else state["pattern"]


def start(db, room, now):
    s = room.state
    if s["status"] != "waiting" or len(s["players"]) < 2 or not all(p["ready"] for p in s["players"]):
        raise HTTPException(409, "Se necesitan al menos dos personas y todas deben estar listas.")
    for p in s["players"]:
        if p["uid"] and not s.get("public"):
            ready(db, p, [b["id"] for b in p["boards"]], 0)
    s.update(status="playing", deck=RNG.sample(NUMBERS, 54), first=now + 3000,
             match_id=secrets.token_hex(16), end=now + 3000 + INTERVAL * 53 + 30000)


def called(s, now):
    if not s["deck"]:
        return []
    if s["status"] in ("claiming", "finished"):
        now = s["end"] - 2000
    return s["deck"][:max(0, (now - s["first"]) // INTERVAL + 1)]


def finish_if_due(db, room, now):
    s = room.state
    if s["status"] not in ("playing", "claiming") or now < s["end"]:
        return False
    s["status"] = "finished"
    for p in s["players"]:
        wins = {w["board_id"] for w in s["winning_boards"] if w["player_id"] == p["id"]}
        p["wins"] += len(wins)
        for b in p["boards"]:
            if "asset" in b:
                result = "victory" if b["id"] in wins else "participation" if wins else "defeat"
                db.add(OnlineBoardResult(match_id=s["match_id"], board_id=b["asset"],
                       outcome=result, pattern=pattern(s), is_grand=grand(s), finished_ms=s["end"]))
    return True


def missing(s, board):
    return min(len(route.difference(board["marks"])) for route in PATTERN_ROUTES[pattern(s)])


def act(db, room, p, req, now):
    s = room.state
    if req.request_id in p["requests"]:
        return
    if req.round != s["round"]:
        raise HTTPException(409, "Esta ronda ya terminó.")
    action = req.action
    if action in ("start", "rematch") and p["id"] != s["host"]:
        raise HTTPException(403, "Solo puede hacerlo quien creó la mesa.")
    if action == "start" and s.get("public"):
        raise HTTPException(409, "Esta mesa comienza automáticamente.")
    if action == "leave":
        if s["status"] in ("playing", "claiming"):
            for board in p["boards"]:
                if "asset" in board:
                    won = any(w["player_id"] == p["id"] and w["board_id"] == board["id"]
                              for w in s["winning_boards"])
                    db.add(OnlineBoardResult(match_id=s["match_id"], board_id=board["asset"],
                           outcome="victory" if won else "abandoned", pattern=pattern(s),
                           is_grand=grand(s), finished_ms=now))
        s["players"].remove(p)
        if not any(not other.get("bot") for other in s["players"]):
            s["status"] = "closed"
        elif s["host"] == p["id"]:
            s["host"] = next(other["id"] for other in s["players"] if not other.get("bot"))
    elif action == "start":
        start(db, room, now)
    elif action == "ready" and s["status"] == "waiting":
        ready(db, p, req.board_ids, req.guest_table_count)
    elif action == "rematch" and s["status"] == "finished":
        s.update(status="waiting", round=s["round"] + 1, winning_boards=[], deck=[], events=[])
        if s.get("public"):
            s.update(deadline=now + 8000, pattern=("line", "cuadrito", "esquinas", "pocito")[(s["round"] - 1) % 4])
            for other in s["players"]:
                for b in other["boards"]:
                    b["marks"] = []
        else:
            for other in s["players"]:
                other.update(ready=False, boards=[])
    elif action in ("mark", "claim") and s["status"] in ("playing", "claiming"):
        boards = [b for b in p["boards"] if b["id"] == req.board_id]
        if action == "mark":
            if not boards or req.cell is None:
                raise HTTPException(422, "Selecciona una casilla de tu tabla.")
            b = boards[0]
            if b["cards"][req.cell] not in called(s, now):
                raise HTTPException(409, "Esa carta todavía no ha salido.")
            if req.cell not in b["marks"]:
                b["marks"].append(req.cell)
        else:
            complete = [b for b in (boards if req.board_id is not None else p["boards"]) if not missing(s, b)]
            if not complete:
                raise HTTPException(409, "Todavía no completas la figura.")
            if s["status"] == "playing":
                s.update(status="claiming", end=now + 2000)
            for b in complete:
                win = dict(player_id=p["id"], board_id=b["id"], name=b["name"])
                if win not in s["winning_boards"]:
                    s["winning_boards"].append(win)
    else:
        raise HTTPException(409, "Acción no disponible en este momento.")
    p["requests"] = (p["requests"] + [req.request_id])[-32:]


def snapshot(room, player, now, guest_token=None):
    s = room.state
    players = []
    for p in s["players"]:
        players.append(dict(bot=p.get("bot", False), id=p["id"], name=p["name"], ready=p["ready"], wins=p["wins"],
                            board_count=len(p["boards"]), marked=sum(len(b["marks"]) for b in p["boards"]),
                            near=any(missing(s, b) <= 1 for b in p["boards"])))
    data = dict(code=room.code, round=s["round"], status=s["status"], me=player["id"], host=s["host"],
                players=players, boards=[{k: b[k] for k in ("id", "name", "cards", "marks")} for b in player["boards"]],
                called=called(s, now), pattern=pattern(s), pocito=s["pocito"], is_grand=grand(s),
                interval_ms=INTERVAL, remaining_ms=max(0, s.get("end", 0) - now),
                winners=[win["player_id"] for win in s["winning_boards"]], winning_boards=s["winning_boards"])
    data.update(public=s.get("public", False), waiting_ms=max(0, s.get("deadline", 0) - now))
    if guest_token:
        data["guest_token"] = guest_token
    return data


def enqueue(db, uid, name, board_ids):
    """Lock one shared queue pointer. Full or elapsed rooms stop admitting players."""
    if not uid:
        raise HTTPException(401, "Inicia sesión para jugar en público.")
    if db.get_bind().dialect.name == "sqlite":
        from sqlalchemy.dialects.sqlite import insert
    else:
        from sqlalchemy.dialects.postgresql import insert
    db.execute(insert(OnlineRoom).values(code="_QUEUE", version=0, expires_ms=0, state={})
               .on_conflict_do_nothing(index_elements=["code"]))
    queue = db.exec(select(OnlineRoom).where(OnlineRoom.code == "_QUEUE").with_for_update()).one()
    now = now_ms()
    room = None
    if queue.state.get("code"):
        room = get_room(db, queue.state["code"]) if queue.state["deadline"] > now else None
    if room and room.state["status"] == "waiting" and len(room.state["players"]) < 4:
        p, _ = join_room(db, room, uid, name)
        ready(db, p, board_ids, 0)
        save(db, room, commit=False)
    else:
        room, p, _ = new_room(db, uid, name, "line", 5)
        room.state.update(public=True, deadline=now+8000)
        ready(db, p, board_ids, 0)
        db.add(room)
    queue.state.update(code=room.code, deadline=room.state["deadline"])
    response = snapshot(room, p, now)
    save(db, queue)
    return response


def _start_public(db, room):
    s = room.state
    # Storage can change while the queue is open. Return this player to the lobby
    # instead of blocking all remaining participants on a stale selection.
    for player in list(s["players"]):
        if not player["uid"]:
            continue
        try:
            ready(db, player, [b["id"] for b in player["boards"]], 0)
        except HTTPException as exc:
            if exc.status_code not in (403, 409, 422):
                raise
            s["players"].remove(player)
    humans = [p for p in s["players"] if p["uid"]]
    if not humans:
        s["status"] = "closed"
        return
    s["host"] = humans[0]["id"]
    while len(s["players"]) < 4:
        p, _ = join_room(db, room, None, ("Nube", "Tacho", "Lola")[len(s["players"])-1])
        p["bot"] = True
    for p in s["players"]:
        if p.get("bot"):
            ready(db, p, [], 1)
    start(db, room, s["deadline"])
    events = []
    for p in s["players"]:
        if not p.get("bot"):
            continue
        for cell, number in enumerate(p["boards"][0]["cards"]):
            if RNG.random() < 0.8:
                call = s["first"] + INTERVAL * s["deck"].index(number)
                events.append([call + RNG.randint(650, 2000), p["id"], cell, number])
    s["events"] = sorted(events)


def advance(db, room, now):
    """Replay scheduled marks in timestamp order, independent of polling frequency."""
    s = room.state
    changed = False
    if s.get("public") and s["status"] == "waiting" and now >= s["deadline"]:
        _start_public(db, room)
        changed = True
    events = s.get("events", [])
    while s["status"] in ("playing", "claiming") and events and events[0][0] <= now:
        when, pid, cell, number = events.pop(0)
        changed = True
        if when >= s["end"] or number not in called(s, when):
            continue
        bot = next(p for p in s["players"] if p["id"] == pid)
        b = bot["boards"][0]
        b["marks"].append(cell)
        if not missing(s, b):
            if s["status"] == "playing":
                s.update(status="claiming", end=when + 2000)
            win = dict(player_id=pid, board_id=b["id"], name=b["name"])
            if win not in s["winning_boards"]:
                s["winning_boards"].append(win)
    return finish_if_due(db, room, now) or changed
