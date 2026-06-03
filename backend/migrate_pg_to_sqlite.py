#!/usr/bin/env python3
"""
Migración one-shot: PostgreSQL → SQLite (seasons.db).

Lee la base de origen desde DATABASE_URL (Postgres) y escribe en el archivo
SQLite de destino (por defecto backend/data/seasons.db).

Uso:
  cd backend
  export DATABASE_URL="postgresql://postgres:admin123@localhost:5432/seasons_club_db"
  python3 migrate_pg_to_sqlite.py
  python3 migrate_pg_to_sqlite.py --dry-run
  python3 migrate_pg_to_sqlite.py --dest-uri "sqlite:////ruta/abs/seasons.db" -y

Requisitos:
  - psycopg2-binary instalado (solo para el origen Postgres)
  - Hacer pg_dump de seguridad antes de ejecutar en producción
"""
from __future__ import annotations

import argparse
import os
import sys
import uuid
from decimal import Decimal
from pathlib import Path

from sqlalchemy import MetaData, create_engine, inspect, text
from sqlalchemy.engine import Engine

# Bootstrap Flask solo para crear esquema destino desde modelos ORM
from config import _default_sqlite_uri
from database import configure_db, db

TABLAS_ORDEN = [
    'usuario',
    'producto',
    'insumos',
    'recetas',
    'mesas',
    'grupo_mesa',
    'mesa_grupo_miembro',
    'pedido',
    'pedido_linea',
    'venta',
    'historial_ventas',
    'corte_caja',
]

TABLAS_OPCIONALES = ['users']

TABLAS_SECUENCIA_SQLITE = [
    'usuario',
    'producto',
    'insumos',
    'recetas',
    'mesas',
    'grupo_mesa',
    'mesa_grupo_miembro',
    'pedido',
    'venta',
    'historial_ventas',
    'corte_caja',
    'users',
]


def _normalizar_valor(valor):
    """Adapta tipos Postgres → SQLite."""
    if valor is None:
        return None
    if isinstance(valor, uuid.UUID):
        return valor.hex
    if isinstance(valor, Decimal):
        return float(valor)
    if isinstance(valor, memoryview):
        return bytes(valor)
    return valor


def _normalizar_fila(fila: dict) -> dict:
    return {clave: _normalizar_valor(valor) for clave, valor in fila.items()}


def _validar_uris(origen: str, destino: str) -> None:
    if not origen.startswith('postgresql'):
        raise SystemExit(
            'DATABASE_URL / --source-uri debe ser PostgreSQL '
            f'(recibido: {origen[:40]}...)'
        )
    if not destino.startswith('sqlite'):
        raise SystemExit(
            f'El destino debe ser SQLite (recibido: {destino[:40]}...)'
        )


def _crear_esquema_destino(dest_uri: str) -> None:
    """Recrea tablas vacías en SQLite según modelos ORM."""
    from flask import Flask

    # Importar modelos para registrar metadata
    import app  # noqa: F401

    flask_app = Flask(__name__)
    flask_app.config['SQLALCHEMY_DATABASE_URI'] = dest_uri
    flask_app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
    configure_db(flask_app)

    with flask_app.app_context():
        db.drop_all()
        db.create_all()


def _tabla_existe(engine: Engine, nombre: str) -> bool:
    return nombre in inspect(engine).get_table_names()


def _contar_filas(engine: Engine, tabla: str) -> int:
    if not _tabla_existe(engine, tabla):
        return 0
    with engine.connect() as conn:
        return conn.execute(text(f'SELECT COUNT(*) FROM {tabla}')).scalar_one()


def _copiar_tabla(
    origen: Engine,
    destino: Engine,
    tabla: str,
    *,
    dry_run: bool,
) -> tuple[int, int]:
    """
    Copia filas de origen → destino.
    Retorna (filas_origen, filas_insertadas).
    """
    if not _tabla_existe(origen, tabla):
        return 0, 0

    filas_origen = _contar_filas(origen, tabla)
    if filas_origen == 0:
        return 0, 0

    if dry_run:
        return filas_origen, filas_origen

    metadata = MetaData()
    metadata.reflect(bind=origen, only=[tabla])
    tabla_ref = metadata.tables[tabla]

    with origen.connect() as src_conn, destino.connect() as dst_conn:
        filas = [dict(row._mapping) for row in src_conn.execute(tabla_ref.select())]
        if not filas:
            return 0, 0

        columnas = list(filas[0].keys())
        cols_sql = ', '.join(columnas)
        params_sql = ', '.join(f':{c}' for c in columnas)
        insert_sql = text(f'INSERT INTO {tabla} ({cols_sql}) VALUES ({params_sql})')

        for fila in filas:
            dst_conn.execute(insert_sql, _normalizar_fila(fila))
        dst_conn.commit()

    return filas_origen, filas_origen


def _ajustar_secuencias_sqlite(destino: Engine) -> None:
    """Evita colisiones de autoincrement tras insertar IDs explícitos."""
    with destino.connect() as conn:
        for tabla in TABLAS_SECUENCIA_SQLITE:
            if not _tabla_existe(destino, tabla):
                continue
            max_id = conn.execute(text(f'SELECT MAX(id) FROM {tabla}')).scalar()
            if max_id is None:
                continue
            conn.execute(
                text("DELETE FROM sqlite_sequence WHERE name = :nombre"),
                {'nombre': tabla},
            )
            conn.execute(
                text(
                    'INSERT INTO sqlite_sequence (name, seq) VALUES (:nombre, :seq)'
                ),
                {'nombre': tabla, 'seq': int(max_id)},
            )
        conn.commit()


def _imprimir_resumen(
    resultados: list[tuple[str, int, int, int]],
    origen: Engine,
    destino: Engine,
) -> None:
    print('\n' + '=' * 62)
    print(f'{"Tabla":<22} {"Origen":>8} {"Destino":>8} {"Estado":>10}')
    print('-' * 62)

    total_origen = 0
    total_destino = 0
    advertencias = 0

    for tabla, filas_src, filas_dst, filas_verif in resultados:
        total_origen += filas_src
        total_destino += filas_verif
        if filas_src == filas_verif:
            estado = 'OK'
        elif filas_src == 0 and filas_verif == 0:
            estado = 'vacía'
        else:
            estado = 'REVISAR'
            advertencias += 1
        print(f'{tabla:<22} {filas_src:>8} {filas_dst:>8} {estado:>10}')

    print('-' * 62)
    print(f'{"TOTAL":<22} {total_origen:>8} {total_destino:>8}')
    print('=' * 62)

    if advertencias:
        print(f'\n⚠️  {advertencias} tabla(s) con conteo distinto — revisar manualmente.')
    else:
        print('\n✅ Migración completada: conteos coinciden en todas las tablas.')


def migrar(
    source_uri: str,
    dest_uri: str,
    *,
    dry_run: bool = False,
    skip_schema: bool = False,
) -> int:
    _validar_uris(source_uri, dest_uri)

    origen = create_engine(source_uri)
    destino = create_engine(
        dest_uri,
        connect_args={'check_same_thread': False},
    )

    # Verificar conexión origen
    with origen.connect() as conn:
        conn.execute(text('SELECT 1'))

    dest_path = dest_uri.replace('sqlite:///', '')
    if not dry_run and not skip_schema:
        print(f'Recreando esquema SQLite en: {dest_path}')
        _crear_esquema_destino(dest_uri)
    elif dry_run:
        print(f'[dry-run] Esquema destino: {dest_path} (no se modifica)')

    tablas_a_migrar = list(TABLAS_ORDEN)
    for opcional in TABLAS_OPCIONALES:
        if _tabla_existe(origen, opcional):
            tablas_a_migrar.append(opcional)

    resultados: list[tuple[str, int, int, int]] = []

    if not dry_run:
        with destino.connect() as conn:
            conn.execute(text('PRAGMA foreign_keys=OFF'))
            conn.commit()

    print('\nMigrando tablas...')
    for tabla in tablas_a_migrar:
        filas_src, filas_ins = _copiar_tabla(
            origen, destino, tabla, dry_run=dry_run
        )
        filas_verif = _contar_filas(destino, tabla) if not dry_run else filas_ins
        resultados.append((tabla, filas_src, filas_ins, filas_verif))
        print(f'  • {tabla:<22} → {filas_ins:>5} fila(s)')

    if not dry_run:
        _ajustar_secuencias_sqlite(destino)
        with destino.connect() as conn:
            conn.execute(text('PRAGMA foreign_keys=ON'))
            conn.commit()

    _imprimir_resumen(resultados, origen, destino)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description='Migra datos de PostgreSQL a SQLite (seasons.db).'
    )
    parser.add_argument(
        '--source-uri',
        default=os.getenv('DATABASE_URL', ''),
        help='URI Postgres origen (default: env DATABASE_URL)',
    )
    parser.add_argument(
        '--dest-uri',
        default=os.getenv('SQLITE_DEST_URL', _default_sqlite_uri()),
        help='URI SQLite destino (default: backend/data/seasons.db)',
    )
    parser.add_argument(
        '--dry-run',
        action='store_true',
        help='Solo cuenta filas en origen; no escribe en destino',
    )
    parser.add_argument(
        '--skip-schema',
        action='store_true',
        help='No recrea tablas destino (útil si el esquema ya existe vacío)',
    )
    parser.add_argument(
        '-y',
        '--yes',
        action='store_true',
        help='Sobrescribir seasons.db sin confirmación interactiva',
    )
    args = parser.parse_args()

    if not args.source_uri:
        print(
            'Error: define DATABASE_URL o usa --source-uri con PostgreSQL.',
            file=sys.stderr,
        )
        return 1

    dest_path = Path(args.dest_uri.replace('sqlite:///', ''))
    if (
        not args.dry_run
        and dest_path.exists()
        and dest_path.stat().st_size > 0
        and not args.yes
    ):
        respuesta = input(
            f'⚠️  {dest_path} ya existe y será sobrescrito. ¿Continuar? [s/N]: '
        ).strip()
        lower = respuesta.lower()
        if lower not in ('s', 'si', 'sí', 'y', 'yes'):
            print('Migración cancelada.')
            return 1

    print('Origen :', args.source_uri.split('@')[-1] if '@' in args.source_uri else args.source_uri)
    print('Destino:', dest_path)

    return migrar(
        args.source_uri,
        args.dest_uri,
        dry_run=args.dry_run,
        skip_schema=args.skip_schema,
    )


if __name__ == '__main__':
    raise SystemExit(main())
