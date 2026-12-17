"""Opt-in ranking for free campaign victories."""
from collections import defaultdict
import json

from fastapi import HTTPException
from sqlalchemy import func
from sqlmodel import Session, select

from app.core.config import settings
from app.models.campaign import CampaignAttempt
from app.models.campaign_journey import CampaignJourney
from app.models.user import User
from app.services.campaign_journey_service import _journey, _save, _user, require_campaign_access
from app.services.campaign_service import ROUTE_LEVELS


def _require_available(db: Session, user_id: str) -> User:
    if not settings.ENABLE_CAMPAIGN_LEADERBOARD:
        raise HTTPException(404, "El ranking todavía no está disponible.")
    user = _user(db, user_id)
    require_campaign_access(user)
    return user


def set_visibility(db: Session, user_id: str, visible: bool) -> dict:
    user = _require_available(db, user_id)
    row, state = _journey(db, user)
    state["leaderboard_visible"] = visible
    _save(db, row, state)
    db.commit()
    return {"visible": visible}


def _rank(scores, aliases, viewer_id):
    ordered = sorted(scores, key=lambda key: (-scores[key][0], -scores[key][1], aliases[key].casefold(), key))
    entries = []
    previous = None
    position = 0
    for index, key in enumerate(ordered, start=1):
        levels, stars = scores[key]
        if (levels, stars) != previous:
            position = index
            previous = (levels, stars)
        entries.append({"rank": position, "alias": aliases[key], "levels": levels, "stars": stars, "you": key == viewer_id})
    return entries


def get_leaderboard(db: Session, user_id: str) -> dict:
    _require_available(db, user_id)
    aliases = {}
    viewer_visible = False
    rows = db.exec(select(CampaignJourney, User.nickname)
                   .join(User, User.privy_did == CampaignJourney.user_id)).all()
    for row, alias in rows:
        if not json.loads(row.state_json).get("leaderboard_visible"):
            continue
        if row.user_id == user_id:
            viewer_visible = True
        if alias:
            aliases[row.user_id] = alias

    scores = defaultdict(lambda: (0, 0))
    if aliases:
        best_results = db.exec(select(CampaignAttempt.user_id, CampaignAttempt.level_id, func.max(CampaignAttempt.stars))
                               .where(CampaignAttempt.result == "victory",
                                      CampaignAttempt.level_id.in_([level["id"] for level in ROUTE_LEVELS]),
                                      CampaignAttempt.user_id.in_(aliases))
                               .group_by(CampaignAttempt.user_id, CampaignAttempt.level_id)).all()
        for key, _, stars in best_results:
            levels, total = scores[key]
            scores[key] = (levels + 1, total + stars)
    entries = _rank(scores, aliases, user_id)
    return {"visible": viewer_visible, "entries": entries[:25], "participants": len(entries),
            "your_place": next((entry for entry in entries if entry["you"]), None)}
