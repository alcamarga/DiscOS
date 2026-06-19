"""
Servicio CSRF — Double Submit Cookie Pattern (Fase 2 — Seguridad Reforzada).

Genera y valida tokens CSRF sin estado en servidor. El token viaja en
una cookie (SameSite=Strict) que el frontend replica en el header
X-CSRF-Token. El decorador @csrf_required compara ambos valores.

Stateless: no se guarda nada en BD ni sesión.
"""

from __future__ import annotations

import hmac
import logging
from functools import wraps
from typing import Any, Callable

from flask import jsonify, request as flask_request, make_response

logger = logging.getLogger(__name__)


def _obtener_secreto() -> str:
    """Obtiene el secreto desde la app Flask actual."""
    from flask import current_app
    return current_app.config.get('SECRET_KEY', 'fallback-inseguro-cambiar')


def generar_csrf_token() -> str:
    """
    Genera un token CSRF firmado (HMAC-SHA256).

    El token es: <random_hex>.<signature_hex>
    """
    import secrets
    import hashlib

    random_value = secrets.token_hex(32)
    secreto = _obtener_secreto()
    signature = hmac.new(
        secreto.encode('utf-8'),
        random_value.encode('utf-8'),
        hashlib.sha256,
    ).hexdigest()
    return f'{random_value}.{signature}'


def validar_csrf_token(token: str) -> bool:
    """
    Valida un token CSRF firmado.

    Verifica que la firma HMAC-SHA256 coincida con el secreto actual.
    """
    import hashlib

    if not token or '.' not in token:
        return False

    try:
        random_value, signature_received = token.split('.', 1)
        secreto = _obtener_secreto()
        expected_signature = hmac.new(
            secreto.encode('utf-8'),
            random_value.encode('utf-8'),
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected_signature, signature_received)
    except Exception as exc:
        logger.warning('Error al validar token CSRF: %s', exc)
        return False


def _obtener_csrf_token_desde_cookie() -> str | None:
    """Lee el token CSRF desde la cookie."""
    return flask_request.cookies.get('csrf_token')


def _obtener_csrf_token_desde_header() -> str | None:
    """Lee el token CSRF desde el header X-CSRF-Token."""
    return flask_request.headers.get('X-CSRF-Token')


def csrf_required(f: Callable[..., Any]) -> Callable[..., Any]:
    """
    Decorador que protege rutas mutantes (POST/PATCH/PUT/DELETE) contra CSRF.

    Verifica que el header X-CSRF-Token coincida con la cookie csrf_token.
    Si no coinciden, retorna 403 Forbidden.

    Uso:
        @csrf_required
        def mi_ruta_post():
            ...
    """
    @wraps(f)
    def decorada(*args: Any, **kwargs: Any) -> Any:
        # Solo validar métodos mutantes
        if flask_request.method in ('GET', 'HEAD', 'OPTIONS'):
            return f(*args, **kwargs)

        cookie_token = _obtener_csrf_token_desde_cookie()
        header_token = _obtener_csrf_token_desde_header()

        if not cookie_token or not header_token:
            logger.warning(
                'CSRF: token ausente (cookie=%s, header=%s) %s %s',
                '✓' if cookie_token else '✗',
                '✓' if header_token else '✗',
                flask_request.method,
                flask_request.path,
            )
            return jsonify({'error': 'CSRF token ausente. Recargue la página e intente de nuevo.'}), 403

        if not validar_csrf_token(cookie_token):
            logger.warning(
                'CSRF: cookie inválida %s %s',
                flask_request.method,
                flask_request.path,
            )
            return jsonify({'error': 'CSRF cookie inválida. Recargue la página.'}), 403

        if cookie_token != header_token:
            logger.warning(
                'CSRF: mismatch cookie vs header %s %s',
                flask_request.method,
                flask_request.path,
            )
            return jsonify({'error': 'CSRF token no coincide. Posible ataque detectado.'}), 403

        return f(*args, **kwargs)

    return decorada
