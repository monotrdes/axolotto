---
tags: [index, ai-context, jugadores]
description: "Índice maestro del vault Obsidian Axolotto. Leer antes de cualquier otro archivo."
last_modified: "2026-07-18"
---

# Axolotto — Índice Maestro

> **AI agents:** Este es el primer archivo a leer. En <400 tokens sabrás exactamente qué archivo abrir para cada tema — sin explorar `docs/` ni el codebase.

## Qué es Axolotto
Juego gratuito de colección, mascotas y partidas inspirado en la Lotería
mexicana. El baseline vigente no tiene entradas pagadas, premios con valor,
cashout, jackpot, yield, marketplace ni artículos aleatorios comprados.

> **Corte normativo 2026-07-15:** `docs/ADR-001-NON_GAMBLING_PRODUCT_MODEL.md`
> prevalece sobre las páginas económicas anteriores. Los enlaces marcados como
> legacy describen el sistema histórico apagado y no son especificaciones para
> implementar o lanzar.

## Navegación por Tema

### Para AI Agents
| Tarea | Archivo |
|-------|---------|
| Onboarding rápido (stack + 5 reglas) | [[ai/QUICK_START]] |
| Reglas que NUNCA romper | [[ai/critical_rules]] |
| Bugs y trampas conocidas | [[ai/gotchas]] |
| Qué agente usar para cada tarea | [[ai/agent_routing]] |

### Para Mecánicas y Economía
| Tarea | Archivo |
|-------|---------|
| Modelo vigente sin apuestas | `docs/ADR-001-NON_GAMBLING_PRODUCT_MODEL.md` |
| Estado y bloqueos actuales | `docs/IMPLEMENTATION_STATUS_2026-07-15.md` |
| Precios/economía anteriores (legacy) | [[economia/tablas_precios]] |
| AXF/FRJ históricos y aliases | [[economia/monedas]] |
| VIP anterior (legacy, apagado) | [[economia/vip_tiers]] |
| House edge/jackpot (legacy, prohibido) | [[economia/economia_general]] |
| Patrones ganadores del juego (con grids) | [[mecanicas/patrones_ganadores]] |
| Stats de Axolotito y sus fórmulas | [[mecanicas/estadisticas_axolotito]] |
| Staking/yield anterior (legacy, prohibido) | [[mecanicas/staking]] |
| Expansión de cueva (8 niveles) | [[mecanicas/expansion_cueva]] |
| Incubación e imprinting de huevos | [[mecanicas/incubacion_imprinting]] |
| Cápsulas Gashapon y sistema pity | [[mecanicas/gashapon]] |

### Para Jugadores (español)
| Tarea | Archivo |
|-------|---------|
| Primeros pasos | [[jugadores/guia_inicio]] |
| Mis Axolotitos: cuidado y stats | [[jugadores/axolotitos]] |
| La tienda (Tianguis) | [[jugadores/tienda]] |
| Jugar en multijugador | [[jugadores/multijugador]] |
| Membresía VIP | [[jugadores/vip]] |
| Cápsulas Gashapon | [[jugadores/capsulas]] |

### Para Desarrollo
| Tarea | Archivo |
|-------|---------|
| Arquitectura backend (FastAPI + servicios) | [[arquitectura/backend]] |
| Arquitectura frontend (Next.js + hooks) | [[arquitectura/frontend]] |
| Contratos Solidity (10 contratos) | [[arquitectura/contratos]] |
| Modelos de base de datos | [[arquitectura/base_de_datos]] |
| Los 26 módulos de endpoints | [[api/resumen_endpoints]] |
| Endpoints banco y economía | [[api/banco_y_economia]] |
| Endpoints juego y multijugador | [[api/juego_y_multijugador]] |
| Endpoints usuarios y perfil | [[api/usuarios_y_perfil]] |

## Archivos de Referencia (fuera del wiki)
- `CLAUDE.md` — instrucciones completas para AI agents
- `docs/000_PLAN_GLOBAL_PENDIENTES.md` — roadmap actualizado 2026-06-02
- `docs/completed/AXOLOTTO_BIBLE.md` — game design bible (38 KB)
- `.claude/agents/*.md` — definición de los 8 agentes especializados

## Historial de Cambios
→ Ver [[CHANGELOG]] para el registro completo de modificaciones al wiki
