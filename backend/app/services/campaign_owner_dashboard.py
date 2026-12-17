"""Read-only beta metrics for the campaign owner."""
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from statistics import median
import json

from sqlmodel import Session, func, select

from app.models.auth_identity import AuthIdentity
from app.models.campaign import CampaignSession, CampaignSessionEvent
from app.models.campaign_collection import CampaignBoardAsset, CampaignCardCopy, CampaignPackGrant
from app.models.campaign_journey import CampaignJourney
from app.models.user import User


def dashboard(db: Session) -> dict:
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    beta = select(AuthIdentity.user_id).where(AuthIdentity.provider == "campaign-beta")
    users = db.exec(select(User).where(User.id.in_(beta)).order_by(User.created_at.desc())).all()
    ids = [user.privy_did for user in users]
    journeys = {row.user_id: json.loads(row.state_json) for row in db.exec(
        select(CampaignJourney).where(CampaignJourney.user_id.in_(ids))
    )}
    games = defaultdict(list)
    by_level = defaultdict(Counter)
    durations = []
    recent = []
    aliases = {user.privy_did: user.nickname or "Sin alias" for user in users}
    runs = db.exec(select(CampaignSession).where(CampaignSession.user_id.in_(ids))
                   .order_by(CampaignSession.updated_at.desc())).all()
    for row in runs:
        state = json.loads(row.state_json)
        level = state["level"].get("number", state["level"]["id"])
        outcome = state.get("result") or row.status
        games[row.user_id].append((level, outcome, row.updated_at))
        if level > 0:
            counts = by_level[level]
            counts["attempts"] += 1
            counts[outcome] += 1
            counts["calls"] += len(state.get("drawn_card_ids", []))
            counts["errors"] += state.get("errors", 0)
        if outcome in {"victory", "defeat"}:
            durations.append(max(0, (row.updated_at - row.created_at).total_seconds()))
        if len(recent) < 20:
            recent.append({"alias": aliases[row.user_id], "level": level, "result": outcome,
                           "calls": len(state.get("drawn_card_ids", [])), "stars": state.get("stars") or 0,
                           "at": row.updated_at.isoformat() + "Z"})
    packs = defaultdict(Counter)
    for row in db.exec(select(CampaignPackGrant).where(CampaignPackGrant.user_id.in_(ids))):
        packs[row.user_id][row.status] += 1
    free_copies = dict(db.exec(
        select(CampaignCardCopy.owner_id, func.count()).where(
            CampaignCardCopy.owner_id.in_(ids), CampaignCardCopy.status == "available"
        ).group_by(CampaignCardCopy.owner_id)
    ).all())
    first_created = dict(db.exec(
        select(CampaignBoardAsset.user_id, func.min(CampaignBoardAsset.created_at)).where(
            CampaignBoardAsset.user_id.in_(ids), CampaignBoardAsset.origin.like("request:%")
        ).group_by(CampaignBoardAsset.user_id)
    ).all())
    events = Counter()
    for value in db.exec(select(CampaignSessionEvent.action_json).where(
        CampaignSessionEvent.session_id.in_([row.id for row in runs])
    )):
        record = json.loads(value)
        action = record.get("payload", record).get("action")
        if action:
            events[action] += 1
    funnel = Counter()
    players = []
    active = 0
    for user in users:
        key = user.privy_did
        progress = journeys.get(key, {})
        contact = progress.get("beta_contact") or {}
        played = games[key]
        wins = {level for level, outcome, _ in played if level > 0 and outcome == "victory"}
        funnel["registered"] += 1
        funnel["profile"] += bool(progress.get("profile_complete"))
        funnel["adopted"] += progress.get("onboarding_step") in {"axo", "board", "practice", "complete"}
        funnel["tutorial"] += user.tutorial_completed
        funnel["played"] += bool(played)
        funnel["won"] += bool(wins)
        funnel["opened"] += packs[key]["opened"] > 0
        funnel["played_again"] += len(played) > 1
        last = played[0][2] if played else None
        active += bool(last and last >= now - timedelta(days=7))
        players.append({"alias": aliases[key], "email": contact.get("email"),
                        "verified": bool(contact.get("verified")), "news": bool(contact.get("news_opt_in")),
                        "step": progress.get("onboarding_step", "egg"), "games": len(played),
                        "levels": len(wins), "opened": packs[key]["opened"], "sealed": packs[key]["sealed"],
                        "free_copies": free_copies.get(key, 0),
                        "games_before_first_custom_board": (
                            sum(level > 0 and outcome in {"victory", "defeat"} and at <= first_created[key]
                                for level, outcome, at in played)
                            if key in first_created else None
                        )})
    return {"updated_at": now.isoformat() + "Z", "funnel": funnel, "active_week": active,
            "median_seconds": round(median(durations)) if durations else None,
            "levels": [{"level": level, **counts} for level, counts in sorted(by_level.items())],
            "actions": events, "recent": recent, "players": players}
