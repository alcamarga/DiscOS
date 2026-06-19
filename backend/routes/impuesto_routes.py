"""
Rutas CRUD para impuestos configurables (Fase 2 — Gestión de Impuestos).
Solo accesible por admin (JWT + @csrf_required).
"""

from flask import Blueprint, jsonify, request as flask_request, current_app
from database import db
from models.impuesto import Impuesto, CategoriaImpuesto
from services.csrf_service import csrf_required
import jwt as pyjwt

impuesto_bp = Blueprint('impuesto_bp', __name__)


def _verificar_admin():
    encabezado = flask_request.headers.get('Authorization', '')
    if not encabezado.startswith('Bearer '):
        return None, (jsonify({'error': 'Token requerido'}), 401)
    try:
        token = encabezado.split()[1]
        payload = pyjwt.decode(
            token,
            current_app.config['SECRET_KEY'],
            algorithms=['HS256'],
        )
        if (payload.get('role') or '').lower() != 'admin':
            return None, (jsonify({'error': 'Solo administradores'}), 403)
        return payload, None
    except Exception:
        return None, (jsonify({'error': 'Token inválido'}), 401)


@impuesto_bp.route('/impuestos', methods=['GET'])
def listar_impuestos():
    """Lista todos los impuestos (activos e inactivos)."""
    # Lectura disponible para cualquier usuario autenticado (admin y mesero)
    encabezado = flask_request.headers.get('Authorization', '')
    if not encabezado.startswith('Bearer '):
        return jsonify({'error': 'Token requerido'}), 401
    try:
        token = encabezado.split()[1]
        pyjwt.decode(token, current_app.config['SECRET_KEY'], algorithms=['HS256'])
    except Exception:
        return jsonify({'error': 'Token inválido'}), 401

    try:
        impuestos = Impuesto.query.order_by(Impuesto.nombre).all()
        return jsonify({'impuestos': [i.to_dict() for i in impuestos]}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@impuesto_bp.route('/impuestos', methods=['POST'])
@csrf_required
def crear_impuesto():
    """Crea un nuevo impuesto."""
    payload, err = _verificar_admin()
    if err:
        return err

    try:
        data = flask_request.get_json() or {}
        nombre = (data.get('nombre') or '').strip()
        tasa = float(data.get('tasa', 0))
        global_flag = bool(data.get('global_flag', data.get('globalFlag', False)))
        activo = bool(data.get('activo', True))

        if not nombre:
            return jsonify({'error': 'El nombre del impuesto es obligatorio'}), 400
        if tasa <= 0:
            return jsonify({'error': 'La tasa debe ser mayor a 0'}), 400

        impuesto = Impuesto(
            nombre=nombre,
            tasa=tasa,
            global_flag=global_flag,
            activo=activo,
        )
        db.session.add(impuesto)
        db.session.flush()

        # Asignar categorías si se especificaron
        categorias = data.get('categorias', [])
        if isinstance(categorias, list):
            for cat in categorias:
                cat_str = str(cat).strip()
                if cat_str:
                    db.session.add(CategoriaImpuesto(impuesto_id=impuesto.id, categoria=cat_str))

        db.session.commit()
        return jsonify({'mensaje': 'Impuesto creado', 'impuesto': impuesto.to_dict()}), 201

    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@impuesto_bp.route('/impuestos/<int:impuesto_id>', methods=['PUT'])
@csrf_required
def actualizar_impuesto(impuesto_id):
    """Actualiza un impuesto existente."""
    payload, err = _verificar_admin()
    if err:
        return err

    try:
        impuesto = Impuesto.query.get(impuesto_id)
        if not impuesto:
            return jsonify({'error': 'Impuesto no encontrado'}), 404

        data = flask_request.get_json() or {}

        if 'nombre' in data:
            nombre = (data['nombre'] or '').strip()
            if not nombre:
                return jsonify({'error': 'El nombre no puede estar vacío'}), 400
            impuesto.nombre = nombre

        if 'tasa' in data:
            tasa = float(data['tasa'])
            if tasa <= 0:
                return jsonify({'error': 'La tasa debe ser mayor a 0'}), 400
            impuesto.tasa = tasa

        if 'global_flag' in data or 'globalFlag' in data:
            impuesto.global_flag = bool(data.get('global_flag', data.get('globalFlag', False)))

        if 'activo' in data:
            impuesto.activo = bool(data['activo'])

        # Actualizar categorías si se enviaron
        if 'categorias' in data:
            categorias = data['categorias']
            if isinstance(categorias, list):
                # Eliminar asignaciones existentes
                CategoriaImpuesto.query.filter_by(impuesto_id=impuesto.id).delete()
                # Crear nuevas
                for cat in categorias:
                    cat_str = str(cat).strip()
                    if cat_str:
                        db.session.add(CategoriaImpuesto(impuesto_id=impuesto.id, categoria=cat_str))

        db.session.commit()
        return jsonify({'mensaje': 'Impuesto actualizado', 'impuesto': impuesto.to_dict()}), 200

    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@impuesto_bp.route('/impuestos/<int:impuesto_id>', methods=['DELETE'])
@csrf_required
def eliminar_impuesto(impuesto_id):
    """Elimina un impuesto (no permite eliminar si hay ventas asociadas)."""
    payload, err = _verificar_admin()
    if err:
        return err

    try:
        impuesto = Impuesto.query.get(impuesto_id)
        if not impuesto:
            return jsonify({'error': 'Impuesto no encontrado'}), 404

        db.session.delete(impuesto)
        db.session.commit()
        return jsonify({'mensaje': 'Impuesto eliminado'}), 200

    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500
