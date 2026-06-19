"""
Migración: Agrega columna `usuario_nombre` a la tabla `historial_ventas`
para registrar qué usuario procesó cada venta (requerido para exportar a Excel).

Ejecutar una sola vez después de actualizar el código:
    cd backend && python3 migrate_add_usuario.py
"""

import logging
import sys

from sqlalchemy import text, inspect

from app import app as flask_app
from database import db

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def migrar():
    with flask_app.app_context():
        inspector = inspect(db.engine)
        columns = [c['name'] for c in inspector.get_columns('historial_ventas')]

        if 'usuario_nombre' in columns:
            logger.info('✅ La columna usuario_nombre ya existe. Nada que migrar.')
            return

        logger.info('Agregando columna usuario_nombre a historial_ventas...')
        with db.engine.connect() as conn:
            conn.execute(text(
                'ALTER TABLE historial_ventas ADD COLUMN usuario_nombre VARCHAR(100)'
            ))
            conn.commit()
        logger.info('✅ Migración completada: columna usuario_nombre agregada.')


if __name__ == '__main__':
    try:
        migrar()
    except Exception as e:
        logger.exception('Error en migración: %s', e)
        sys.exit(1)
