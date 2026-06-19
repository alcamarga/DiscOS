"""
Servicio de auditoría — Fase 1.

Registra eventos críticos del sistema (cambios de precio, pagos,
apertura/cierre de mesas, creación de subcuentas, etc.) en la tabla `auditoria`.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from database import db
from models.auditoria import Auditoria

logger = logging.getLogger(__name__)

# --- Constantes de acciones ---
ACCION_CAMBIO_PRECIO = 'cambio_precio'
ACCION_PAGO_FACTURA = 'pago_factura'
ACCION_PAGO_GRUPO = 'pago_grupo'
ACCION_APERTURA_MESA = 'apertura_mesa'
ACCION_CIERRE_MESA = 'cierre_mesa'
ACCION_CREAR_SUBCUENTA = 'crear_subcuenta'
ACCION_ELIMINAR_SUBCUENTA = 'eliminar_subcuenta'
ACCION_UNIR_MESAS = 'unir_mesas'
ACCION_LOGIN = 'login'
ACCION_PIN_FALLIDO = 'pin_fallido'
ACCION_CIERRE_CAJA = 'cierre_caja'


def registrar_evento(
    *,
    accion: str,
    usuario_id: int | None = None,
    usuario_email: str | None = None,
    entidad_tipo: str | None = None,
    entidad_id: int | None = None,
    detalle: Any = None,
    ip_address: str | None = None,
    commit: bool = True,
) -> Auditoria:
    """
    Crea un registro de auditoría y lo persiste.

    Args:
        accion: Código de la acción (constantes ACCION_*).
        usuario_id: ID del usuario que ejecutó la acción (opcional).
        usuario_email: Email del usuario (opcional, para trazabilidad).
        entidad_tipo: Tipo de entidad afectada ('mesa', 'pedido', 'grupo_mesa', etc.).
        entidad_id: ID de la entidad afectada.
        detalle: Dict, string o cualquier serializable como detalle adicional.
        ip_address: Dirección IP del cliente.
        commit: Si False, solo hace flush (para operaciones con transacción externa).
    """
    # Auto-extraer usuario del JWT si no se proveyó explícitamente
    if usuario_id is None:
        uid, uemail = _extraer_usuario_desde_request()
        usuario_id = uid
        usuario_email = uemail

    detalle_str: str | None = None
    if detalle is not None:
        try:
            detalle_str = json.dumps(detalle, ensure_ascii=False)
        except (TypeError, ValueError):
            detalle_str = str(detalle)

    registro = Auditoria(
        usuario_id=usuario_id,
        usuario_email=usuario_email,
        accion=accion,
        entidad_tipo=entidad_tipo,
        entidad_id=entidad_id,
        detalle=detalle_str,
        ip_address=ip_address,
    )
    db.session.add(registro)

    if commit:
        db.session.commit()
    else:
        db.session.flush()

    logger.info(
        'Auditoría [%s] usuario=%s entidad=%s#%s IP=%s',
        accion,
        usuario_email or usuario_id,
        entidad_tipo or '-',
        entidad_id or '-',
        ip_address or '-',
    )
    return registro


def _extraer_usuario_desde_request() -> tuple[int | None, str | None]:
    """
    Intenta extraer usuario_id y usuario_email del JWT en el request actual.
    Retorna (usuario_id, usuario_email).
    """
    import jwt as pyjwt
    from flask import current_app, request as flask_request

    encabezado = flask_request.headers.get('Authorization', '')
    if not encabezado.startswith('Bearer '):
        return None, None
    try:
        token = encabezado.split()[1]
        payload = pyjwt.decode(
            token,
            current_app.config['SECRET_KEY'],
            algorithms=['HS256'],
        )
        usuario_id = payload.get('sub') or payload.get('id')
        usuario_email = payload.get('email')
        return usuario_id, usuario_email
    except Exception:
        return None, None


def _ip_desde_request() -> str:
    """Obtiene la IP del cliente desde el request actual."""
    from flask import request as flask_request
    return flask_request.remote_addr or '0.0.0.0'
