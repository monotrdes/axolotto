"""Idempotent canonical deck seed; never creates user-owned economic inventory."""
from sqlmodel import Session, select
from app.models.items import ItemCatalog, ItemType

NAMES = (
    "El Axolotl", "El Diablito", "La Jefa", "El Godín", "La Piñata", "La Tlanchana", "El Trompo", "La Botella", "El Molcajete", "El Chilaquil", "El Aguacate", "El Luchador", "El Sombrero", "La Catrina", "La Milpa", "La Bandera", "El Acordeón", "La Chancla", "El Firulais", "El Michi", "El Chacmool", "La Monarca", "La Luna", "El Colibrí", "La Caguama", "El Café", "El Corazón", "El Pozole", "El Chamoy", "El Aguachile", "La Matraca", "El Mariachi", "La Araña", "El Alebrije", "La Estrella", "El Pan", "El Tlacuache", "El Taco", "El Nopal", "El Alacrán", "La Rosa", "La Calavera", "La Campana", "El Cantarito", "El Cacomixtle", "El Sol", "El Penacho", "La Chalupa", "El Vocho", "La Vaquita", "La Cobija", "La Maceta", "El Elote", "La Botarga",
)
LEGACY_NAMES = {31: "El Papel Picado", 22: "Los Tenis", 50: "El Pejelagarto", 28: "La Salsa", 4: "El Godin", 15: "El Maíz", 32: "El Músico", 52: "La maceta", 3: "La Patrona", 6: "La sirena", 21: "La mano", 30: "El camarón", 36: "La concha", 37: "El mundo", 45: "El venado", 50: "El pescado"}


def seed_campaign_catalog(session: Session):
    rows = session.exec(select(ItemCatalog).where(ItemCatalog.item_type == ItemType.CARD)).all()
    numbered = {}
    for card in rows:
        raw = (card.item_metadata or {}).get("numero_loteria")
        try:
            number = int(raw)
        except (ValueError, TypeError):
            continue
        if 1 <= number <= 54:
            if number in numbered:
                raise RuntimeError(f"Duplicate canonical card number {number}; review catalog without deleting assets.")
            numbered[number] = card
    for number, name in enumerate(NAMES, 1):
        card = numbered.get(number)
        if card is None:
            card = next((c for c in rows if c.name.casefold() in {name.casefold(), LEGACY_NAMES.get(number, name).casefold()} and not (c.item_metadata or {}).get("numero_loteria")), None)
        if card is None:
            card = ItemCatalog(name=name, item_type=ItemType.CARD, is_active=True, is_sellable=False)
        # A canonical campaign card must be usable even if a legacy catalog
        # disabled it. This does not create inventory or make it sellable.
        card.is_active = True
        card.is_sellable = False
        card.item_metadata = {**(card.item_metadata or {}), "numero_loteria": number}
        session.add(card)
    session.commit()
