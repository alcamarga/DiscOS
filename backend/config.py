## Creado por Camilo Martinez
## Fecha: 27/04/2026

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


def _default_sqlite_uri() -> str:
    """Archivo local para instalación desktop (todo en uno)."""
    db_path = BASE_DIR / 'data' / 'seasons.db'
    db_path.parent.mkdir(parents=True, exist_ok=True)
    return f'sqlite:///{db_path.as_posix()}'


class Config:
    # Postgres en dev: export DATABASE_URL=postgresql://user:pass@localhost:5432/seasons_club_db
    SQLALCHEMY_DATABASE_URI = os.getenv('DATABASE_URL', _default_sqlite_uri())
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SECRET_KEY = os.getenv('SECRET_KEY', 'seasons-club-clave-segura-2026')

    # PIN de seguridad para operaciones críticas (cambio de precios, etc.)
    # Cambiar via: export PIN_SEGURIDAD=1234
    PIN_SEGURIDAD = os.getenv('PIN_SEGURIDAD', '1982')
