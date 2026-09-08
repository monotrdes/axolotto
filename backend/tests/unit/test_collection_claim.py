"""Tests de la Fase 3 del MVP — quema de la colección completa → premio físico.

Cubre: progreso parcial/completo, validación de las 54 cartas, quema exacta,
preferencia por copias no-shiny, numeración secuencial de la edición, mint del
trofeo #55, ledger, anti-replay (UNIQUE user+edición), cap agotado, dirección
de envío y transiciones de estado del admin.
"""
import threading

import pytest
from fastapi import HTTPException
from sqlmodel import Session, select

from app.models.collection_claim import CollectionClaim, PhysicalEdition
from app.models.economy import TransactionLedger, TransactionType
from app.models.items import ItemCatalog, ItemType, PlayerInventory, Rarity
from app.services import collection_service
from tests.conftest import make_item, make_user

SIZE = collection_service.COLLECTION_SIZE  # 54

# Rarezas de ejemplo para verificar el desglose de `get_progress`.
_RARITY_BY_NUMERO = {1: Rarity.MYTHIC, 2: Rarity.LEGENDARY, 3: Rarity.EPIC, 4: Rarity.RARE}

VALID_SHIPPING = {
    "nombre": "Ana Ramírez",
    "calle": "Av. Insurgentes Sur 1234",
    "colonia": "Del Valle",
    "cp": "03100",
    "ciudad": "Ciudad de México",
    "estado": "CDMX",
    "telefono": "5512345678",
}


# --- Helpers -----------------------------------------------------------------

def _seed_catalog(session: Session, size: int = SIZE) -> dict:
    """Crea las `size` cartas del mazo. Devuelve numero_loteria -> ItemCatalog."""
    cards = {}
    for n in range(1, size + 1):
        cards[n] = make_item(
            session,
            name=f"Carta Loteria {n}",
            item_type=ItemType.CARD,
            rarity=_RARITY_BY_NUMERO.get(n, Rarity.COMMON),
            item_metadata={"numero_loteria": n, "first_edition": True},
        )
    return cards


def _grant(session: Session, user_id: str, card: ItemCatalog, quantity: int = 1,
           is_shiny: bool = False, is_first_edition: bool = False) -> PlayerInventory:
    row = PlayerInventory(
        user_id=user_id,
        item_id=card.id,
        quantity=quantity,
        is_shiny=is_shiny,
        is_first_edition=is_first_edition,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def _grant_full_collection(session: Session, user_id: str, cards: dict, skip: set | None = None):
    skip = skip or set()
    for numero, card in cards.items():
        if numero in skip:
            continue
        _grant(session, user_id, card)


def _make_edition(session: Session, cap: int = 100, name: str = "Edición Test",
                  sku: str = "AXO-TEST-ED") -> PhysicalEdition:
    edition = PhysicalEdition(
        name=name,
        description="Figura de prueba",
        edition_cap=cap,
        claimed_count=0,
        kit_config=dict(collection_service.DEFAULT_KIT_CONFIG),
        tridyland_sku=sku,
        is_active=True,
    )
    session.add(edition)
    session.commit()
    session.refresh(edition)
    return edition


# --- Progreso ----------------------------------------------------------------

def test_progress_partial_collection(session):
    make_user(session, privy_did="collector_partial")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "collector_partial", cards, skip={7, 42})

    progress = collection_service.get_progress(session, "collector_partial")

    assert progress["total_required"] == SIZE
    assert progress["owned_distinct"] == SIZE - 2
    assert progress["complete"] is False
    assert progress["missing_numeros"] == [7, 42]
    # Desglose por rareza: la mítica (#1) la tiene, y hay 1 sola en el mazo.
    assert progress["by_rarity"]["mythic"] == {"owned": 1, "total": 1}
    assert sum(b["total"] for b in progress["by_rarity"].values()) == SIZE


def test_progress_full_collection_ignores_trophy(session):
    make_user(session, privy_did="collector_full")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "collector_full", cards)

    # La carta trofeo #55 existe y está en el inventario: NO debe contar como #55
    # ni romper el total de 54.
    trophy = collection_service.get_or_create_trophy_card(session)
    session.commit()
    _grant(session, "collector_full", trophy)

    progress = collection_service.get_progress(session, "collector_full")

    assert progress["complete"] is True
    assert progress["owned_distinct"] == SIZE
    assert progress["missing_numeros"] == []
    assert 55 not in progress["owned_numeros"]


# --- Claim -------------------------------------------------------------------

def test_claim_fails_with_53_of_54(session):
    make_user(session, privy_did="almost")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "almost", cards, skip={13})
    edition = _make_edition(session)

    with pytest.raises(HTTPException) as exc:
        collection_service.claim(session, "almost", edition.id)

    assert exc.value.status_code == 400
    assert "incompleta" in exc.value.detail.lower()

    session.rollback()
    session.refresh(edition)
    assert edition.claimed_count == 0
    assert session.exec(select(CollectionClaim)).all() == []


def test_claim_happy_path_burns_one_of_each_and_mints_trophy(session):
    make_user(session, privy_did="winner")
    cards = _seed_catalog(session)
    # 2 copias de la #1 para comprobar que se quema exactamente 1.
    for numero, card in cards.items():
        _grant(session, "winner", card, quantity=2 if numero == 1 else 1)
    edition = _make_edition(session, cap=100)

    result = collection_service.claim(session, "winner", edition.id)

    assert result["ok"] is True
    assert result["edition_number"] == 1
    assert result["cards_burned"] == SIZE
    assert result["status"] == "pending_address"

    # Se consumió exactamente 1 de cada carta.
    remaining = {
        row.item_id: row.quantity
        for row in session.exec(
            select(PlayerInventory).where(PlayerInventory.user_id == "winner")
        ).all()
    }
    assert remaining.get(cards[1].id) == 1          # tenía 2, queda 1
    for numero in range(2, SIZE + 1):
        assert cards[numero].id not in remaining     # tenía 1, fila eliminada

    # Trofeo #55 acuñado.
    trophy = session.get(ItemCatalog, result["trophy_item_id"])
    assert trophy.name == collection_service.TROPHY_NAME
    assert trophy.rarity == Rarity.MYTHIC
    assert trophy.is_sellable is False
    assert (trophy.item_metadata or {}).get("numero_loteria") == 55
    assert remaining.get(trophy.id) == 1

    # Ledger.
    ledgers = session.exec(
        select(TransactionLedger).where(TransactionLedger.user_id == "winner")
    ).all()
    assert len(ledgers) == 1
    assert ledgers[0].tx_type == TransactionType.COLLECTION_BURN
    assert ledgers[0].item_id == trophy.id

    # Edición y snapshot.
    session.refresh(edition)
    assert edition.claimed_count == 1
    claim_row = session.exec(select(CollectionClaim)).one()
    assert claim_row.burn_snapshot["edition_number"] == 1
    assert len(claim_row.burn_snapshot["burned"]) == SIZE


def test_claim_prefers_non_shiny_copy(session):
    make_user(session, privy_did="shiny_owner")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "shiny_owner", cards)
    # Copia shiny extra + copia de primera edición de la #1.
    shiny_row = _grant(session, "shiny_owner", cards[1], is_shiny=True)
    first_ed_row = _grant(session, "shiny_owner", cards[2], is_first_edition=True)
    edition = _make_edition(session)

    collection_service.claim(session, "shiny_owner", edition.id)

    # La shiny y la de primera edición se conservan; se quemaron las normales.
    assert session.get(PlayerInventory, shiny_row.id) is not None
    assert session.get(PlayerInventory, first_ed_row.id) is not None

    claim_row = session.exec(select(CollectionClaim)).one()
    burned = {b["numero"]: b for b in claim_row.burn_snapshot["burned"]}
    assert burned[1]["is_shiny"] is False
    assert burned[2]["is_first_edition"] is False


def test_second_claim_same_user_same_edition_fails(session):
    make_user(session, privy_did="repeater")
    cards = _seed_catalog(session)
    for card in cards.values():
        _grant(session, "repeater", card, quantity=2)
    edition = _make_edition(session)

    collection_service.claim(session, "repeater", edition.id)

    with pytest.raises(HTTPException) as exc:
        collection_service.claim(session, "repeater", edition.id)

    assert exc.value.status_code == 409
    session.rollback()
    session.refresh(edition)
    assert edition.claimed_count == 1
    assert len(session.exec(select(CollectionClaim)).all()) == 1


def test_edition_number_is_sequential_and_cap_is_enforced(session):
    make_user(session, privy_did="user_a")
    make_user(session, privy_did="user_b")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "user_a", cards)
    _grant_full_collection(session, "user_b", cards)
    edition = _make_edition(session, cap=1)

    first = collection_service.claim(session, "user_a", edition.id)
    assert first["edition_number"] == 1

    with pytest.raises(HTTPException) as exc:
        collection_service.claim(session, "user_b", edition.id)

    assert exc.value.status_code == 409
    assert "agotada" in exc.value.detail.lower()

    session.rollback()
    # El inventario de user_b quedó intacto.
    remaining = session.exec(
        select(PlayerInventory).where(PlayerInventory.user_id == "user_b")
    ).all()
    assert len(remaining) == SIZE


def test_edition_numbers_increment_across_users(session):
    make_user(session, privy_did="user_1")
    make_user(session, privy_did="user_2")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "user_1", cards)
    _grant_full_collection(session, "user_2", cards)
    edition = _make_edition(session, cap=10)

    assert collection_service.claim(session, "user_1", edition.id)["edition_number"] == 1
    assert collection_service.claim(session, "user_2", edition.id)["edition_number"] == 2

    session.refresh(edition)
    assert edition.claimed_count == 2


# --- Dirección de envío ------------------------------------------------------

def test_set_shipping_saves_and_confirms(session):
    make_user(session, privy_did="shipper")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "shipper", cards)
    edition = _make_edition(session)
    claim_id = collection_service.claim(session, "shipper", edition.id)["claim_id"]

    result = collection_service.set_shipping(session, "shipper", claim_id, dict(VALID_SHIPPING))
    assert result["status"] == "confirmed"

    claim_row = session.get(CollectionClaim, claim_id)
    assert claim_row.shipping_info["cp"] == "03100"
    assert claim_row.shipping_info["nombre"] == "Ana Ramírez"

    # Segunda vez: ya no está en pending_address.
    with pytest.raises(HTTPException) as exc:
        collection_service.set_shipping(session, "shipper", claim_id, dict(VALID_SHIPPING))
    assert exc.value.status_code == 409

    # El reclamo de otro usuario no es accesible.
    make_user(session, privy_did="intruso")
    with pytest.raises(HTTPException) as exc:
        collection_service.set_shipping(session, "intruso", claim_id, dict(VALID_SHIPPING))
    assert exc.value.status_code == 404


def test_set_shipping_rejects_invalid_address(session):
    make_user(session, privy_did="bad_shipper")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "bad_shipper", cards)
    edition = _make_edition(session)
    claim_id = collection_service.claim(session, "bad_shipper", edition.id)["claim_id"]

    incompleto = dict(VALID_SHIPPING)
    incompleto.pop("colonia")
    with pytest.raises(HTTPException) as exc:
        collection_service.set_shipping(session, "bad_shipper", claim_id, incompleto)
    assert exc.value.status_code == 400
    assert "colonia" in exc.value.detail

    corto = dict(VALID_SHIPPING, telefono="123")
    with pytest.raises(HTTPException) as exc:
        collection_service.set_shipping(session, "bad_shipper", claim_id, corto)
    assert exc.value.status_code == 400
    # PII: el mensaje de error nunca incluye el valor enviado.
    assert "123" not in exc.value.detail.replace("8 y 25", "")

    session.rollback()
    claim_row = session.get(CollectionClaim, claim_id)
    assert claim_row.status == "pending_address"
    assert claim_row.shipping_info is None


# --- Admin -------------------------------------------------------------------

def test_admin_status_transitions(session):
    make_user(session, privy_did="admin_target")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "admin_target", cards)
    edition = _make_edition(session)
    claim_id = collection_service.claim(session, "admin_target", edition.id)["claim_id"]
    collection_service.set_shipping(session, "admin_target", claim_id, dict(VALID_SHIPPING))

    # Salto de estado inválido: confirmed → delivered.
    with pytest.raises(HTTPException) as exc:
        collection_service.update_claim_status(session, claim_id, "delivered")
    assert exc.value.status_code == 400
    session.rollback()

    # Estado inexistente.
    with pytest.raises(HTTPException) as exc:
        collection_service.update_claim_status(session, claim_id, "en_camino")
    assert exc.value.status_code == 400
    session.rollback()

    # Avance válido paso a paso.
    assert collection_service.update_claim_status(session, claim_id, "printing")["status"] == "printing"
    assert collection_service.update_claim_status(session, claim_id, "shipped")["status"] == "shipped"
    claim_row = session.get(CollectionClaim, claim_id)
    assert claim_row.shipped_at is not None
    assert collection_service.update_claim_status(session, claim_id, "delivered")["status"] == "delivered"

    # Retroceder no se permite.
    with pytest.raises(HTTPException) as exc:
        collection_service.update_claim_status(session, claim_id, "printing")
    assert exc.value.status_code == 400


def test_admin_list_and_csv_export(session):
    make_user(session, privy_did="csv_user")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "csv_user", cards)
    edition = _make_edition(session, sku="AXO-GOLD-ED1")
    claim_id = collection_service.claim(session, "csv_user", edition.id)["claim_id"]
    collection_service.set_shipping(session, "csv_user", claim_id, dict(VALID_SHIPPING))

    listed = collection_service.list_claims(session, status="confirmed")["claims"]
    assert len(listed) == 1
    assert listed[0]["tridyland_sku"] == "AXO-GOLD-ED1"
    assert listed[0]["shipping_info"]["ciudad"] == "Ciudad de México"

    assert collection_service.list_claims(session, status="shipped")["claims"] == []
    with pytest.raises(HTTPException):
        collection_service.list_claims(session, status="inventado")

    body = collection_service.build_claims_csv(session)
    assert "edition_number" in body.splitlines()[0]
    assert "AXO-GOLD-ED1" in body
    assert "03100" in body
    assert "Ciudad de México" in body

    response = collection_service.export_claims_csv(session)
    assert response.media_type == "text/csv"
    assert "collection_claims.csv" in response.headers["content-disposition"]


def test_get_my_claims_returns_pending_claim_without_pii(session):
    """GET /collection/claims/me — el frontend recupera un claim pendiente sin localStorage."""
    make_user(session, privy_did="me_user")
    make_user(session, privy_did="other_user")
    cards = _seed_catalog(session)
    _grant_full_collection(session, "me_user", cards)
    edition = _make_edition(session)
    claim_id = collection_service.claim(session, "me_user", edition.id)["claim_id"]

    claims = collection_service.get_my_claims(session, "me_user")["claims"]
    assert len(claims) == 1
    entry = claims[0]
    assert entry["id"] == claim_id
    assert entry["edition_id"] == edition.id
    assert entry["edition_number"] == 1
    assert entry["status"] == "pending_address"
    assert entry["created_at"] is not None
    assert entry["shipped_at"] is None
    # PII: nunca se devuelve la dirección, solo el flag.
    assert "shipping_info" not in entry
    assert entry["has_shipping_info"] is False

    # Tras capturar la dirección el flag cambia, el contenido sigue oculto.
    collection_service.set_shipping(session, "me_user", claim_id, dict(VALID_SHIPPING))
    entry = collection_service.get_my_claims(session, "me_user")["claims"][0]
    assert entry["status"] == "confirmed"
    assert entry["has_shipping_info"] is True
    assert "shipping_info" not in entry

    # No se filtran reclamos de otros usuarios.
    assert collection_service.get_my_claims(session, "other_user")["claims"] == []


def test_seed_initial_edition_is_idempotent(session):
    first = collection_service.seed_initial_edition(session)
    second = collection_service.seed_initial_edition(session)

    assert first.id == second.id
    assert first.tridyland_sku == collection_service.FIRST_EDITION_SKU
    assert first.edition_cap == collection_service.FIRST_EDITION_CAP
    assert len(session.exec(select(PhysicalEdition)).all()) == 1

    trophies = [
        item for item in session.exec(select(ItemCatalog)).all()
        if (item.item_metadata or {}).get("trophy")
    ]
    assert len(trophies) == 1
    assert trophies[0].is_sellable is False


# --- Concurrencia (requiere Postgres para SELECT FOR UPDATE) -----------------

def test_concurrent_claims_respect_edition_cap(engine, session):
    if engine.dialect.name == "sqlite":
        pytest.skip("SQLite no soporta bloqueo a nivel de fila (SELECT FOR UPDATE).")

    cards = _seed_catalog(session)
    user_ids = ["race_a", "race_b", "race_c"]
    for uid in user_ids:
        make_user(session, privy_did=uid)
        _grant_full_collection(session, uid, cards)
    edition = _make_edition(session, cap=1, name="Edición Carrera", sku="AXO-RACE")

    ok, failed = [], []

    def worker(uid: str):
        with Session(engine) as local_session:
            try:
                ok.append(collection_service.claim(local_session, uid, edition.id))
            except HTTPException as e:
                failed.append(e.status_code)

    threads = [threading.Thread(target=worker, args=(uid,)) for uid in user_ids]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert len(ok) == 1
    assert failed == [409, 409]
    session.refresh(edition)
    assert edition.claimed_count == 1
