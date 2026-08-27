"""Endpoints de la Fase 3 del MVP — colección física.

Jugador:
  GET  /collection/progress
  GET  /collection/editions
  GET  /collection/claims
  POST /collection/claim
  POST /collection/claim/{claim_id}/shipping

Admin (require_admin):
  GET   /collection/admin/claims
  PATCH /collection/admin/claims/{claim_id}
  GET   /collection/admin/claims.csv

PII: `shipping_info` no se escribe a logs en ningún punto de este módulo.
"""
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlmodel import Session

from app.core.auth import get_verified_user_id, require_admin
from app.database import get_session
from app.services import collection_service

router = APIRouter()


class ClaimRequest(BaseModel):
    edition_id: int


class ShippingRequest(BaseModel):
    nombre: str
    calle: str
    colonia: str
    cp: str
    ciudad: str
    estado: str
    telefono: str
    referencias: Optional[str] = None


class ClaimStatusUpdate(BaseModel):
    status: str = Field(..., description="Siguiente estado del flujo de fulfillment.")


# --- Jugador -----------------------------------------------------------------

@router.get("/progress")
def collection_progress(
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    """Cuántas de las 54 cartas distintas tiene el jugador y cuáles le faltan."""
    return collection_service.get_progress(session, verified_user_id)


@router.get("/editions")
def collection_editions(
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    """Ediciones físicas activas con su disponibilidad."""
    return collection_service.get_editions(session)


@router.get("/claims/me")
@router.get("/claims")
def my_collection_claims(
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    """Reclamos del jugador autenticado.

    Permite al frontend recuperar un reclamo en `pending_address` si el usuario
    cerró el modal antes de capturar su dirección (en vez de depender de
    localStorage). NO expone `shipping_info`: solo el flag `has_shipping_info`.
    """
    return collection_service.get_my_claims(session, verified_user_id)


@router.post("/claim")
def collection_claim(
    payload: ClaimRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    """Quema 1 copia de cada una de las 54 cartas y reclama el premio físico."""
    return collection_service.claim(session, verified_user_id, payload.edition_id)


@router.post("/claim/{claim_id}/shipping")
def collection_claim_shipping(
    claim_id: int,
    payload: ShippingRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    """Registra la dirección de envío y pasa el reclamo a `confirmed`."""
    return collection_service.set_shipping(
        session, verified_user_id, claim_id, payload.model_dump()
    )


# --- Admin -------------------------------------------------------------------

@router.get("/admin/claims")
def admin_list_claims(
    status: Optional[str] = None,
    limit: int = 200,
    offset: int = 0,
    session: Session = Depends(get_session),
    _admin: str = Depends(require_admin),
):
    return collection_service.list_claims(session, status=status, limit=limit, offset=offset)


@router.get("/admin/claims.csv")
def admin_export_claims_csv(
    status: Optional[str] = None,
    session: Session = Depends(get_session),
    _admin: str = Depends(require_admin),
):
    return collection_service.export_claims_csv(session, status=status)


@router.patch("/admin/claims/{claim_id}")
def admin_update_claim_status(
    claim_id: int,
    payload: ClaimStatusUpdate,
    session: Session = Depends(get_session),
    _admin: str = Depends(require_admin),
):
    return collection_service.update_claim_status(session, claim_id, payload.status)
