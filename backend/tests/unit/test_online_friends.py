from app.api.v1.endpoints import online_friends
from tests.conftest import make_user
from tests.unit.test_online_rooms import online_api, payload


def test_friend_code_and_private_invitation(online_api, session):
    online_api.app.include_router(online_friends.router, prefix="/api/v1/online")
    host = make_user(session, privy_did="did:privy:host")
    guest = make_user(session, privy_did="did:privy:guest")
    other = make_user(session, privy_did="did:privy:other")
    host.nickname = 'Anfitrión'
    session.add(host)
    session.commit()
    host_auth = {"X-Test-User": host.privy_did}
    guest_auth = {"X-Test-User": guest.privy_did}
    other_auth = {"X-Test-User": other.privy_did}

    code = payload(online_api.get("friends", headers=guest_auth))["code"]
    payload(online_api.post("friends/request", headers=host_auth, json={"code": code}))
    request = payload(online_api.get("friends", headers=guest_auth))["pending"][0]
    assert request["name"] == "Anfitrión"
    assert online_api.post(f"friends/{request['id']}/accept", headers=other_auth).status_code == 404
    payload(online_api.post(f"friends/{request['id']}/accept", headers=guest_auth))
    friend = payload(online_api.get("friends", headers=host_auth))["friends"][0]

    room = payload(online_api.post("rooms", headers=host_auth, json={"name": "Anfitrión"}))
    payload(online_api.post(f"rooms/{room['code']}/invite", headers=host_auth,
                            json={"friend_id": friend["id"]}))
    assert payload(online_api.get("friends", headers=guest_auth))["invites"] == [
        {"code": room["code"], "name": "Anfitrión"}
    ]
    assert payload(online_api.get("friends", headers=other_auth))["invites"] == []
    assert online_api.get("friends").status_code == 401
