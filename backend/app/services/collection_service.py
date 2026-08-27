"""Collection Service — Fase 3 del MVP: quemar la colección completa.

El jugador que posee las 54 cartas distintas de la Lotería Axolotto puede
quemarlas (1 copia de cada una) para reclamar un premio físico impreso en 3D.
El fulfillment es manual: Tridyland (la tienda del dueño) imprime y envía.

A cambio de la quema el jugador recibe la carta trofeo #55 "El Coleccionista",
mítica y NO vendible (`is_sellable=False` + `item_metadata.trophy = True`).

Reglas del proyecto respetadas aquí:
- `SELECT FOR UPDATE` sobre PhysicalEdition e inventario antes de mutar.
- Toda quema escribe una fila en `TransactionLedger`.
- El UNIQUE (user_id, edition_id) de `CollectionClaim` es la protección anti-replay.
- `shipping_info` es PII: nunca se escribe a logs.
"""
from __future__ import annotations

import io
import csv
import logging
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.models.collection_claim import CollectionClaim, PhysicalEdition
from app.models.economy import CurrencyType, TransactionLedger, TransactionType
from app.models.items import ItemCatalog, ItemType, PlayerInventory, Rarity

logger = logging.getLogger("collection_service")

# --- Constantes propias del módulo (NO tocar core/config.py: otro agente trabaja ahí) ---

COLLECTION_SIZE = 54                     # cartas distintas #1..#54
TROPHY_NUMERO = 55                       # la carta trofeo vive fuera de la colección
TROPHY_NAME = "El Coleccionista"
TROPHY_DESCRIPTION = (
    "Trofeo de la Fase 3: prueba de haber quemado las 54 cartas de la Lotería "
    "Axolotto para reclamar un premio físico. No se puede vender ni intercambiar."
)

DEFAULT_KIT_CONFIG: Dict[str, Any] = {
    "requires_distinct_cards": COLLECTION_SIZE,
    "consume_per_card": 1,
    "prefer_non_shiny": True,
    "trophy_item_id": None,
}

# Edición inicial (seed idempotente, ver `seed_initial_edition`).
FIRST_EDITION_NAME = "Axolotl Dorado — Primera Edición"
FIRST_EDITION_SKU = "AXO-GOLD-ED1"
FIRST_EDITION_CAP = 100

# Flujo de estados del fulfillment manual. Solo se avanza un paso a la vez.
CLAIM_STATUS_ORDER: List[str] = [
    "pending_address",
    "confirmed",
    "printing",
    "shipped",
    "delivered",
]

# Campos de dirección: nombre -> (largo mínimo, largo máximo). PII, nunca loguear.
SHIPPING_FIELDS: Dict[str, tuple] = {
    "nombre": (3, 120),
    "calle": (5, 200),
    "colonia": (2, 120),
    "cp": (4, 10),
    "ciudad": (2, 120),
    "estado": (2, 120),
    "telefono": (8, 25),
}
SHIPPING_OPTIONAL_FIELDS: Dict[str, tuple] = {
    "referencias": (0, 300),
}


# ---------------------------------------------------------------------------
# Catálogo
# ---------------------------------------------------------------------------

def _numero_of(item: ItemCatalog) -> Optional[int]:
    """Lee `item_metadata.numero_loteria` tolerando que venga como string."""
    meta = item.item_metadata or {}
    raw = meta.get("numero_loteria")
    if raw is None or isinstance(raw, bool):
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


def _is_trophy(item: ItemCatalog) -> bool:
    meta = item.item_metadata or {}
    return bool(meta.get("trophy")) or _numero_of(item) == TROPHY_NUMERO


def _collection_cards(session: Session, size: int = COLLECTION_SIZE) -> Dict[int, List[ItemCatalog]]:
    """numero_loteria (1..size) -> cartas del catálogo con ese número.

    Devuelve lista porque el catálogo histórico puede tener más de una fila por
    número (renombres). Excluye siempre la carta trofeo #55.
    """
    rows = session.exec(
        select(ItemCatalog).where(ItemCatalog.item_type == ItemType.CARD)
    ).all()

    by_num: Dict[int, List[ItemCatalog]] = {}
    for item in rows:
        if _is_trophy(item):
            continue
        num = _numero_of(item)
        if num is None or not (1 <= num <= size):
            continue
        by_num.setdefault(num, []).append(item)

    for items in by_num.values():
        items.sort(key=lambda i: i.id or 0)
    return by_num


def get_or_create_trophy_card(session: Session) -> ItemCatalog:
    """Devuelve (creando si hace falta) la carta trofeo #55. Idempotente.

    No hace commit: el llamador decide cuándo cerrar la transacción.
    """
    existing = session.exec(
        select(ItemCatalog)
        .where(ItemCatalog.item_type == ItemType.CARD)
        .where(ItemCatalog.name == TROPHY_NAME)
    ).first()

    if existing is None:
        # Segundo intento por metadata, por si la carta fue renombrada.
        for item in session.exec(
            select(ItemCatalog).where(ItemCatalog.item_type == ItemType.CARD)
        ).all():
            if _is_trophy(item):
                existing = item
                break

    if existing:
        existing.rarity = Rarity.MYTHIC
        existing.is_sellable = False
        existing.is_active = True
        existing.item_metadata = {"numero_loteria": TROPHY_NUMERO, "trophy": True}
        session.add(existing)
        session.flush()
        return existing

    trophy = ItemCatalog(
        name=TROPHY_NAME,
        description=TROPHY_DESCRIPTION,
        item_type=ItemType.CARD,
        rarity=Rarity.MYTHIC,
        price_axg=None,
        price_gal=None,
        is_active=True,
        is_sellable=False,
        item_metadata={"numero_loteria": TROPHY_NUMERO, "trophy": True},
    )
    session.add(trophy)
    session.flush()
    return trophy


# ---------------------------------------------------------------------------
# Progreso
# ---------------------------------------------------------------------------

def get_progress(session: Session, user_id: str) -> dict:
    """Progreso de colección del jugador: 54 cartas distintas, sin contar la #55."""
    cards_by_num = _collection_cards(session)
    item_to_num = {
        item.id: num for num, items in cards_by_num.items() for item in items
    }

    rows = session.exec(
        select(PlayerInventory, ItemCatalog)
        .join(ItemCatalog, PlayerInventory.item_id == ItemCatalog.id)
        .where(PlayerInventory.user_id == user_id)
        .where(PlayerInventory.quantity >= 1)
        .where(ItemCatalog.item_type == ItemType.CARD)
    ).all()

    owned_numeros = set()
    for inv, _item in rows:
        num = item_to_num.get(inv.item_id)
        if num is not None:
            owned_numeros.add(num)

    by_rarity: Dict[str, Dict[str, int]] = {}
    for num, items in cards_by_num.items():
        rarity = items[0].rarity
        key = rarity.value if hasattr(rarity, "value") else str(rarity)
        bucket = by_rarity.setdefault(key, {"owned": 0, "total": 0})
        bucket["total"] += 1
        if num in owned_numeros:
            bucket["owned"] += 1

    missing = sorted(n for n in range(1, COLLECTION_SIZE + 1) if n not in owned_numeros)

    return {
        "owned_distinct": len(owned_numeros),
        "total_required": COLLECTION_SIZE,
        "complete": len(missing) == 0,
        "missing_numeros": missing,
        "owned_numeros": sorted(owned_numeros),
        "by_rarity": by_rarity,
    }


def get_editions(session: Session) -> dict:
    """Ediciones físicas activas con su disponibilidad."""
    editions = session.exec(
        select(PhysicalEdition)
        .where(PhysicalEdition.is_active == True)  # noqa: E712
        .order_by(PhysicalEdition.id)
    ).all()

    return {
        "editions": [
            {
                "id": e.id,
                "name": e.name,
                "description": e.description,
                "edition_cap": e.edition_cap,
                "claimed_count": e.claimed_count,
                "remaining": max(0, e.edition_cap - e.claimed_count),
                "tridyland_sku": e.tridyland_sku,
                "kit_config": e.kit_config or {},
                "sold_out": e.claimed_count >= e.edition_cap,
            }
            for e in editions
        ]
    }


# ---------------------------------------------------------------------------
# Claim (quema de la colección)
# ---------------------------------------------------------------------------

def _kit(edition: PhysicalEdition) -> Dict[str, Any]:
    cfg = dict(DEFAULT_KIT_CONFIG)
    cfg.update(edition.kit_config or {})
    return cfg


def claim(session: Session, user_id: str, edition_id: int) -> dict:
    """Quema 1 copia de cada una de las 54 cartas y reclama un premio físico.

    Transaccional: bloquea la edición (FOR UPDATE) para serializar la asignación
    de `edition_number` y el chequeo del cap, y bloquea las filas de inventario
    antes de decrementarlas.
    """
    edition = session.exec(
        select(PhysicalEdition)
        .where(PhysicalEdition.id == edition_id)
        .with_for_update()
    ).first()

    if not edition or not edition.is_active:
        raise HTTPException(status_code=404, detail="Edición no encontrada o inactiva.")

    if edition.claimed_count >= edition.edition_cap:
        raise HTTPException(
            status_code=409,
            detail=f"La edición '{edition.name}' está agotada ({edition.edition_cap}/{edition.edition_cap}).",
        )

    already = session.exec(
        select(CollectionClaim)
        .where(CollectionClaim.user_id == user_id)
        .where(CollectionClaim.edition_id == edition_id)
    ).first()
    if already:
        raise HTTPException(
            status_code=409,
            detail="Ya reclamaste esta edición.",
        )

    cfg = _kit(edition)
    required = int(cfg.get("requires_distinct_cards") or COLLECTION_SIZE)
    consume_per_card = max(1, int(cfg.get("consume_per_card") or 1))
    prefer_non_shiny = bool(cfg.get("prefer_non_shiny", True))

    cards_by_num = _collection_cards(session, size=required)
    catalog_missing = [n for n in range(1, required + 1) if n not in cards_by_num]
    if catalog_missing:
        raise HTTPException(
            status_code=500,
            detail=f"El catálogo no tiene las cartas {catalog_missing}. Corre el seed de cartas.",
        )

    item_to_num = {
        item.id: num for num, items in cards_by_num.items() for item in items
    }

    inventory_rows = session.exec(
        select(PlayerInventory)
        .where(PlayerInventory.user_id == user_id)
        .where(PlayerInventory.item_id.in_(list(item_to_num.keys())))
        .where(PlayerInventory.quantity >= 1)
        .with_for_update()
    ).all()

    rows_by_num: Dict[int, List[PlayerInventory]] = {}
    for row in inventory_rows:
        num = item_to_num.get(row.item_id)
        if num is not None:
            rows_by_num.setdefault(num, []).append(row)

    missing = [
        n for n in range(1, required + 1)
        if sum(r.quantity for r in rows_by_num.get(n, [])) < consume_per_card
    ]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Colección incompleta: te faltan {len(missing)} cartas "
                f"(números {missing[:10]}{'…' if len(missing) > 10 else ''})."
            ),
        )

    # Preferencia de quema: primero copias comunes (no shiny, no primera edición),
    # para que el jugador conserve las versiones valiosas.
    def _burn_priority(row: PlayerInventory):
        if prefer_non_shiny:
            return (bool(row.is_shiny), bool(row.is_first_edition), row.id or 0)
        return (row.id or 0,)

    burned: List[Dict[str, Any]] = []
    for num in range(1, required + 1):
        pending = consume_per_card
        for row in sorted(rows_by_num[num], key=_burn_priority):
            if pending <= 0:
                break
            take = min(pending, row.quantity)
            row.quantity -= take
            pending -= take
            burned.append({
                "numero": num,
                "item_id": row.item_id,
                "inventory_id": row.id,
                "quantity": take,
                "is_shiny": bool(row.is_shiny),
                "is_first_edition": bool(row.is_first_edition),
            })
            if row.quantity <= 0:
                session.delete(row)
            else:
                session.add(row)

    # Trofeo #55 — PlayerInventory no tiene columna de metadata, así que el
    # edition_number queda registrado en burn_snapshot.
    trophy_id = cfg.get("trophy_item_id")
    trophy = session.get(ItemCatalog, trophy_id) if trophy_id else None
    if trophy is None:
        trophy = get_or_create_trophy_card(session)

    trophy_row = session.exec(
        select(PlayerInventory)
        .where(PlayerInventory.user_id == user_id)
        .where(PlayerInventory.item_id == trophy.id)
        .where(PlayerInventory.is_first_edition == False)  # noqa: E712
        .where(PlayerInventory.is_shiny == False)  # noqa: E712
        .with_for_update()
    ).first()

    if trophy_row:
        trophy_row.quantity += 1
        session.add(trophy_row)
    else:
        trophy_row = PlayerInventory(
            user_id=user_id,
            item_id=trophy.id,
            quantity=1,
            is_first_edition=False,
            is_shiny=False,
        )
        session.add(trophy_row)

    edition_number = edition.claimed_count + 1
    edition.claimed_count = edition_number
    session.add(edition)

    session.add(TransactionLedger(
        user_id=user_id,
        amount=0,  # la quema no mueve saldo: mueve cartas
        currency=CurrencyType.FRIJOLITO,  # moneda dummy, igual que la apertura de sobres
        tx_type=TransactionType.COLLECTION_BURN,
        item_id=trophy.id,
        description=(
            f"Quema de colección ({len(burned)} filas, {required} cartas distintas) → "
            f"{edition.name} #{edition_number} [{edition.tridyland_sku}]"
        ),
    ))

    claim_row = CollectionClaim(
        user_id=user_id,
        edition_id=edition.id,
        edition_number=edition_number,
        status=CLAIM_STATUS_ORDER[0],
        shipping_info=None,
        burn_snapshot={
            "edition_number": edition_number,
            "trophy_item_id": trophy.id,
            "prefer_non_shiny": prefer_non_shiny,
            "consume_per_card": consume_per_card,
            "requires_distinct_cards": required,
            "burned": burned,
        },
    )
    session.add(claim_row)

    try:
        session.commit()
    except IntegrityError:
        # El UNIQUE (user_id, edition_id) atrapa el replay concurrente.
        session.rollback()
        raise HTTPException(status_code=409, detail="Ya reclamaste esta edición.")

    session.refresh(claim_row)
    logger.info(
        "collection_claim creado id=%s edition_id=%s edition_number=%s",
        claim_row.id, edition.id, edition_number,
    )

    return {
        "ok": True,
        "claim_id": claim_row.id,
        "edition_id": edition.id,
        "edition_name": edition.name,
        "edition_number": edition_number,
        "edition_cap": edition.edition_cap,
        "tridyland_sku": edition.tridyland_sku,
        "status": claim_row.status,
        "trophy_item_id": trophy.id,
        "trophy_name": trophy.name,
        "cards_burned": len(burned),
    }


# ---------------------------------------------------------------------------
# Dirección de envío (PII)
# ---------------------------------------------------------------------------

def _sanitize_shipping(shipping: Optional[dict]) -> dict:
    """Valida y normaliza la dirección. Los errores NUNCA incluyen el valor."""
    if not isinstance(shipping, dict):
        raise HTTPException(status_code=400, detail="Datos de envío inválidos.")

    clean: Dict[str, str] = {}
    for field, (min_len, max_len) in SHIPPING_FIELDS.items():
        raw = shipping.get(field)
        if raw is None or not isinstance(raw, str) or not raw.strip():
            raise HTTPException(status_code=400, detail=f"El campo '{field}' es obligatorio.")
        value = " ".join(raw.split())
        if value and value[0] in "=+-@\t\r":
            # anti CSV-injection: el export admin se abre en Excel/Sheets
            value = "'" + value
        if not (min_len <= len(value) <= max_len):
            raise HTTPException(
                status_code=400,
                detail=f"El campo '{field}' debe tener entre {min_len} y {max_len} caracteres.",
            )
        clean[field] = value

    for field, (min_len, max_len) in SHIPPING_OPTIONAL_FIELDS.items():
        raw = shipping.get(field)
        if raw is None or (isinstance(raw, str) and not raw.strip()):
            continue
        if not isinstance(raw, str):
            raise HTTPException(status_code=400, detail=f"El campo '{field}' es inválido.")
        value = " ".join(raw.split())
        if value and value[0] in "=+-@\t\r":
            value = "'" + value
        if len(value) > max_len:
            raise HTTPException(
                status_code=400,
                detail=f"El campo '{field}' no puede exceder {max_len} caracteres.",
            )
        clean[field] = value

    return clean


def set_shipping(session: Session, user_id: str, claim_id: int, shipping: dict) -> dict:
    """Guarda la dirección del reclamo y lo pasa a `confirmed`."""
    claim_row = session.exec(
        select(CollectionClaim)
        .where(CollectionClaim.id == claim_id)
        .where(CollectionClaim.user_id == user_id)
        .with_for_update()
    ).first()

    if not claim_row:
        raise HTTPException(status_code=404, detail="Reclamo no encontrado.")

    if claim_row.status != "pending_address":
        raise HTTPException(
            status_code=409,
            detail=f"El reclamo ya no acepta cambios de dirección (estado: {claim_row.status}).",
        )

    claim_row.shipping_info = _sanitize_shipping(shipping)
    claim_row.status = "confirmed"
    session.add(claim_row)
    session.commit()
    session.refresh(claim_row)

    # PII: se registra el id del reclamo, jamás el contenido de shipping_info.
    logger.info("collection_claim id=%s confirmado con dirección de envío", claim_row.id)

    return {"ok": True, "claim_id": claim_row.id, "status": claim_row.status}


def get_my_claims(session: Session, user_id: str) -> dict:
    claims = session.exec(
        select(CollectionClaim)
        .where(CollectionClaim.user_id == user_id)
        .order_by(CollectionClaim.id)
    ).all()
    return {
        "claims": [
            {
                # `id` es la clave que consume el frontend; `claim_id` se mantiene
                # como alias porque es lo que devuelve POST /collection/claim.
                "id": c.id,
                "claim_id": c.id,
                "edition_id": c.edition_id,
                "edition_number": c.edition_number,
                "status": c.status,
                "has_shipping_info": c.shipping_info is not None,
                "created_at": c.created_at.isoformat() if c.created_at else None,
                "shipped_at": c.shipped_at.isoformat() if c.shipped_at else None,
            }
            for c in claims
        ]
    }


# ---------------------------------------------------------------------------
# Admin — fulfillment manual (Tridyland)
# ---------------------------------------------------------------------------

def _claim_admin_dict(claim_row: CollectionClaim, edition: Optional[PhysicalEdition]) -> dict:
    return {
        "claim_id": claim_row.id,
        "user_id": claim_row.user_id,
        "edition_id": claim_row.edition_id,
        "edition_name": edition.name if edition else None,
        "tridyland_sku": edition.tridyland_sku if edition else None,
        "edition_number": claim_row.edition_number,
        "status": claim_row.status,
        "shipping_info": claim_row.shipping_info or {},
        "created_at": claim_row.created_at.isoformat() if claim_row.created_at else None,
        "shipped_at": claim_row.shipped_at.isoformat() if claim_row.shipped_at else None,
    }


def list_claims(session: Session, status: Optional[str] = None, limit: int = 200, offset: int = 0) -> dict:
    if status is not None and status not in CLAIM_STATUS_ORDER:
        raise HTTPException(
            status_code=400,
            detail=f"Estado inválido. Válidos: {', '.join(CLAIM_STATUS_ORDER)}.",
        )

    stmt = select(CollectionClaim)
    if status:
        stmt = stmt.where(CollectionClaim.status == status)
    stmt = stmt.order_by(CollectionClaim.id).offset(offset).limit(limit)

    claims = session.exec(stmt).all()
    editions = {e.id: e for e in session.exec(select(PhysicalEdition)).all()}

    return {"claims": [_claim_admin_dict(c, editions.get(c.edition_id)) for c in claims]}


def update_claim_status(session: Session, claim_id: int, new_status: str) -> dict:
    """Avanza el estado del reclamo exactamente un paso en el flujo."""
    if new_status not in CLAIM_STATUS_ORDER:
        raise HTTPException(
            status_code=400,
            detail=f"Estado inválido. Válidos: {', '.join(CLAIM_STATUS_ORDER)}.",
        )

    claim_row = session.exec(
        select(CollectionClaim)
        .where(CollectionClaim.id == claim_id)
        .with_for_update()
    ).first()
    if not claim_row:
        raise HTTPException(status_code=404, detail="Reclamo no encontrado.")

    current_idx = CLAIM_STATUS_ORDER.index(claim_row.status)
    new_idx = CLAIM_STATUS_ORDER.index(new_status)
    if new_idx != current_idx + 1:
        raise HTTPException(
            status_code=400,
            detail=f"Transición inválida: '{claim_row.status}' → '{new_status}'.",
        )

    if new_status == "confirmed" and not claim_row.shipping_info:
        raise HTTPException(
            status_code=400,
            detail="El reclamo no tiene dirección de envío registrada.",
        )

    claim_row.status = new_status
    if new_status == "shipped":
        claim_row.shipped_at = datetime.utcnow()

    session.add(claim_row)
    session.commit()
    session.refresh(claim_row)

    logger.info("collection_claim id=%s → estado %s", claim_row.id, new_status)
    return {"ok": True, "claim_id": claim_row.id, "status": claim_row.status}


def build_claims_csv(session: Session, status: Optional[str] = None) -> str:
    """CSV plano para imprimir/enviar (contenido en memoria)."""
    data = list_claims(session, status=status, limit=10_000, offset=0)["claims"]

    shipping_cols = list(SHIPPING_FIELDS.keys()) + list(SHIPPING_OPTIONAL_FIELDS.keys())
    header = [
        "claim_id", "edition_id", "edition_name", "tridyland_sku",
        "edition_number", "status",
    ] + shipping_cols + ["created_at", "shipped_at"]

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(header)

    for row in data:
        shipping = row.get("shipping_info") or {}
        writer.writerow(
            [
                row["claim_id"], row["edition_id"], row["edition_name"] or "",
                row["tridyland_sku"] or "", row["edition_number"], row["status"],
            ]
            + [shipping.get(col, "") for col in shipping_cols]
            + [row["created_at"] or "", row["shipped_at"] or ""]
        )

    return output.getvalue()


def export_claims_csv(session: Session, status: Optional[str] = None):
    """Respuesta HTTP con el CSV. Se sirve solo a admins autenticados."""
    from fastapi.responses import StreamingResponse

    content = build_claims_csv(session, status=status)
    suffix = f"_{status}" if status else ""
    return StreamingResponse(
        iter([content]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=collection_claims{suffix}.csv"},
    )


# ---------------------------------------------------------------------------
# Seed idempotente
# ---------------------------------------------------------------------------

def seed_initial_edition(session: Session) -> PhysicalEdition:
    """Crea (una sola vez) la edición #1 y la carta trofeo. Idempotente."""
    get_or_create_trophy_card(session)

    edition = session.exec(
        select(PhysicalEdition).where(PhysicalEdition.name == FIRST_EDITION_NAME)
    ).first()

    if edition is None:
        edition = PhysicalEdition(
            name=FIRST_EDITION_NAME,
            description=(
                "Figura del Axolotl Dorado impresa en 3D por Tridyland. "
                "Se obtiene quemando las 54 cartas de la Lotería Axolotto."
            ),
            edition_cap=FIRST_EDITION_CAP,
            claimed_count=0,
            kit_config=dict(DEFAULT_KIT_CONFIG),
            tridyland_sku=FIRST_EDITION_SKU,
            is_active=True,
        )
        session.add(edition)

    session.commit()
    session.refresh(edition)
    return edition
