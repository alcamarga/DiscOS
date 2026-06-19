"""
Modelo ORM: registro de auditoría para operaciones críticas.
Fase 1 — Seguridad y Control.
"""

from datetime import datetime
import pytz
from database import db


def hora_bogota():
    return datetime.now(pytz.timezone('America/Bogota'))


class Auditoria(db.Model):
    __tablename__ = 'auditoria'

    id = db.Column(db.Integer, primary_key=True)
    timestamp = db.Column(db.DateTime, nullable=False, default=hora_bogota)
    usuario_id = db.Column(db.Integer, db.ForeignKey('usuario.id'), nullable=True)
    usuario_email = db.Column(db.String(120), nullable=True)
    accion = db.Column(db.String(50), nullable=False, index=True)
    entidad_tipo = db.Column(db.String(50), nullable=True)
    entidad_id = db.Column(db.Integer, nullable=True)
    detalle = db.Column(db.Text, nullable=True)
    ip_address = db.Column(db.String(45), nullable=True)

    def to_dict(self) -> dict:
        return {
            'id': self.id,
            'timestamp': self.timestamp.isoformat() if self.timestamp else None,
            'usuario_id': self.usuario_id,
            'usuario_email': self.usuario_email,
            'accion': self.accion,
            'entidad_tipo': self.entidad_tipo,
            'entidad_id': self.entidad_id,
            'detalle': self.detalle,
            'ip_address': self.ip_address,
        }
