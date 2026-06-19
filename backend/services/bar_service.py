"""
Servicio de Panel de Bar — Fase 3.
Expone las comandas activas de TODAS las mesas en una sola vista,
para que el bartender vea en tiempo real qué debe preparar.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone

import pytz
from database import db
from models.mesa import Mesa
from models.pedido import Pedido
from models.pedido_linea import PedidoLinea

logger = logging.getLogger(__name__)

BOGOTA_TZ = pytz.timezone('America/Bogota')


def listar_comandas_activas() -> list[dict]:
    """
    Retorna todas las comandas pendientes de TODAS las mesas,
    con datos enriquecidos para el panel de bar.

    Returns:
        Lista de dicts, cada uno con:
        - pedido_id, mesa_id, numero_mesa
        - tiempo_transcurrido (segundos desde creación)
        - estado, total
        - articulos: líneas activas del pedido
    """
    ahora = datetime.now(BOGOTA_TZ)

    pedidos = (
        Pedido.query
        .filter(
            Pedido.estado == 'pendiente',
            Pedido.tipo.in_([Pedido.TIPO_INDIVIDUAL, Pedido.TIPO_MAESTRA]),
        )
        .order_by(Pedido.fecha.asc())
        .all()
    )

    resultado = []
    for pedido in pedidos:
        mesa = Mesa.query.get(pedido.mesa_id)
        if not mesa:
            continue

        lineas = pedido.lineas_activas().all()
        if not lineas:
            continue  # No mostrar pedidos vacíos

        fecha_creacion = pedido.fecha
        if fecha_creacion and fecha_creacion.tzinfo is None:
            fecha_creacion = BOGOTA_TZ.localize(fecha_creacion)

        segundos = int((ahora - fecha_creacion).total_seconds()) if fecha_creacion else 0

        resultado.append({
            'pedido_id': pedido.id,
            'mesa_id': pedido.mesa_id,
            'numero_mesa': mesa.numero_mesa,
            'estado': pedido.estado,
            'total': float(pedido.total or 0),
            'tipo': pedido.tipo,
            'fecha': pedido.fecha.isoformat() if pedido.fecha else None,
            'tiempo_transcurrido': segundos,
            'tiempo_formateado': _formatear_tiempo(segundos),
            'cantidad_articulos': sum(int(l.cantidad or 0) for l in lineas),
            'articulos': [
                {
                    'linea_id': str(l.id),
                    'nombre': l.nombre,
                    'cantidad': l.cantidad,
                    'precio': float(l.precio or 0),
                    'producto_id': l.producto_id,
                }
                for l in lineas
            ],
        })

    return resultado


def _formatear_tiempo(segundos: int) -> str:
    """Formato humano: '2m 15s' o '1h 30m'."""
    if segundos < 60:
        return f'{segundos}s'
    minutos = segundos // 60
    segs = segundos % 60
    if minutos < 60:
        return f'{minutos}m {segs}s' if segs else f'{minutos}m'
    horas = minutos // 60
    mins = minutos % 60
    return f'{horas}h {mins}m' if mins else f'{horas}h'
