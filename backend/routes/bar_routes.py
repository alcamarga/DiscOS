"""
Rutas del Panel de Bar — Fase 3.
Expone endpoints para que el frontend del bar consuma comandas activas.
"""

import logging

from flask import Blueprint, jsonify

from services.bar_service import listar_comandas_activas

bar_bp = Blueprint('bar_bp', __name__)
logger = logging.getLogger(__name__)


@bar_bp.route('/comandas-activas', methods=['GET'])
def comandas_activas():
    """
    GET /api/comandas-activas
    Retorna todas las comandas pendientes de todas las mesas,
    ordenadas por antigüedad (más antiguas primero).
    """
    try:
        comandas = listar_comandas_activas()
        return jsonify({
            'comandas': comandas,
            'total': len(comandas),
        }), 200
    except Exception as e:
        logger.exception('Error al listar comandas activas: %s', e)
        return jsonify({
            'status': 'error',
            'message': 'No se pudieron cargar las comandas activas',
        }), 500
