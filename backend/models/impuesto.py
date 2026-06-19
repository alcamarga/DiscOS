"""
Modelo ORM: impuestos configurables con asignación por categoría.
Fase 2 — Gestión de Impuestos.

Permite definir impuestos como IVA (global) o Impoconsumo (por categoría)
sin hardcodear tasas en el código. Los cambios se reflejan al instante.
"""

from datetime import datetime
import pytz
from database import db


def hora_bogota():
    return datetime.now(pytz.timezone('America/Bogota'))


class Impuesto(db.Model):
    """
    Impuesto configurable (IVA, Impoconsumo, etc.).

    Campos:
        nombre:      Nombre legible (ej. "IVA", "Impoconsumo")
        tasa:        Porcentaje (ej. 19.0 para 19%)
        global_flag: Si True, aplica a TODOS los productos sin importar categoría
        activo:      Si False, no se calcula
    """
    __tablename__ = 'impuesto'

    id = db.Column(db.Integer, primary_key=True)
    nombre = db.Column(db.String(100), nullable=False)
    tasa = db.Column(db.Float, nullable=False, default=0.0)
    global_flag = db.Column(db.Boolean, nullable=False, default=False)
    activo = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=hora_bogota)
    updated_at = db.Column(db.DateTime, nullable=False, default=hora_bogota, onupdate=hora_bogota)

    # Relación con categorías (si no es global)
    categorias = db.relationship('CategoriaImpuesto', back_populates='impuesto', cascade='all, delete-orphan')

    def to_dict(self) -> dict:
        return {
            'id': self.id,
            'nombre': self.nombre,
            'tasa': self.tasa,
            'global_flag': self.global_flag,
            'globalFlag': self.global_flag,
            'activo': self.activo,
            'categorias': [c.categoria for c in self.categorias],
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None,
        }


class CategoriaImpuesto(db.Model):
    """
    Asignación de un impuesto a una categoría específica.
    Ej: Impoconsumo 8% aplica a categoría "Licores" y "Botellas".
    """
    __tablename__ = 'categoria_impuesto'

    id = db.Column(db.Integer, primary_key=True)
    impuesto_id = db.Column(db.Integer, db.ForeignKey('impuesto.id'), nullable=False)
    categoria = db.Column(db.String(50), nullable=False)

    impuesto = db.relationship('Impuesto', back_populates='categorias')
