"""Read-only gameplay export for the invitation beta. Run on the backend host."""
from collections import Counter
from hashlib import sha256
import json
import sys

from sqlmodel import Session, select

from app.database import engine
from app.models.auth_identity import AuthIdentity
from app.models.campaign import CampaignSession, CampaignSessionEvent
from app.models.campaign_collection import CampaignPackGrant
from app.models.campaign_journey import CampaignJourney
from app.models.user import User


def main():
    include_events = "--events" in sys.argv
    include_contacts = "--contacts" in sys.argv
    with Session(engine) as db:
        players = db.exec(select(User).join(AuthIdentity, AuthIdentity.user_id == User.id)
                          .where(AuthIdentity.provider == "campaign-beta")).all()
        funnel = Counter()
        levels = {}
        actions = Counter()
        events = []
        contacts = []
        for player in players:
            player_key = sha256(player.id.bytes).hexdigest()[:16]
            journey = db.get(CampaignJourney, player.privy_did)
            progress = json.loads(journey.state_json) if journey else {}
            contact = progress.get("beta_contact")
            if include_contacts and contact:
                contacts.append({"player": player_key, **contact})
            funnel.update(progress.get("onboarding_times", {}).keys())
            packs = db.exec(select(CampaignPackGrant).where(
                CampaignPackGrant.user_id == player.privy_did, CampaignPackGrant.status == "opened"
            )).all()
            funnel["opened_a_pack"] += bool(packs)
            runs = db.exec(select(CampaignSession).where(CampaignSession.user_id == player.privy_did)).all()
            funnel["started_match"] += bool(runs)
            funnel["won_match"] += any(json.loads(run.state_json).get("result") == "victory" for run in runs)
            for run in runs:
                state = json.loads(run.state_json)
                level = state["level"].get("number", state["level"]["id"])
                counts = levels.setdefault(level, Counter())
                counts[state.get("result") or run.status] += 1
                counts["calls"] += len(state.get("drawn_card_ids", []))
                counts["errors"] += state.get("errors", 0)
                for row in db.exec(select(CampaignSessionEvent).where(
                    CampaignSessionEvent.session_id == run.id
                ).order_by(CampaignSessionEvent.id)):
                    record = json.loads(row.action_json)
                    value = record.get("payload", record)
                    actions[value["action"]] += 1
                    if include_events:
                        events.append({"player": player_key, "match": run.id, "level": level,
                                       "at": record.get("at"), "turn": record.get("turn"),
                                       "phase": record.get("phase"), "action": value["action"],
                                       "board": value.get("board_id"), "cell": value.get("cell"),
                                       "aid": value.get("powerup")})
        output = {"players": len(players), "funnel": funnel, "levels": levels, "actions": actions}
        if include_events:
            output["events"] = events
        if include_contacts:
            output["contacts"] = contacts
        print(json.dumps(output, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
