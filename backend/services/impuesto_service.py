"""
Servicio de impuestos — cálculo dinámico desde base de datos.
Fase 2 — Gestión de Impuestos.

Reemplaza el cálculo hardcodeado de IVA 19% por consultas a la tabla `impuesto`,
permitiendo cambiar tasas sin tocar código.
"""

from __future__ import annotations

import logging
from typing import Any

from database import db
from models.impuesto import Impuesto, CategoriaImpuesto
from models.producto import Producto

logger = logging.getLogger(__name__)


def listar_impuestos_activos() -> list[Impuesto]:
    """Retorna todos los impuestos activos ordenados por nombre."""
    return Impuesto.query.filter_by(activo=True).order_by(Impuesto.nombre).all()


def obtener_tasa_impuestos_para_categoria(categoria: str) -> list[dict]:
    """
    Calcula las tasas de impuestos aplicables a una categoría de producto.

    Retorna lista de {nombre, tasa} combinando:
    - Impuestos globales (aplican a todo)
    - Impuestos asignados específicamente a la categoría
    """
    resultado: list[dict] = []
    vistos: set[str] = set()

    # Impuestos globales
    globales = Impuesto.query.filter_by(activo=True, global_flag=True).all()
    for imp in globales:
        resultado.append({'nombre': imp.nombre, 'tasa': imp.tasa, 'impuesto_id': imp.id})
        vistos.add(imp.nombre)

    # Impuestos por categoría
    joins = (
        db.session.query(Impuesto, CategoriaImpuesto)
        .join(CategoriaImpuesto, Impuesto.id == CategoriaImpuesto.impuesto_id)
        .filter(
            Impuesto.activo == True,
            CategoriaImpuesto.categoria == categoria,
        )
        .all()
    )
    for imp, _ in joins:
        if imp.nombre not in vistos:
            resultado.append({'nombre': imp.nombre, 'tasa': imp.tasa, 'impuesto_id': imp.id})
            vistos.add(imp.nombre)

    return resultado


def calcular_impuestos_para_total(
    total_bruto: float,
    categoria: str | None = None,
) -> dict:
    """
    Calcula el desglose completo de impuestos para un total bruto.

    Args:
        total_bruto: Total antes de impuestos (suma de precios * cantidades).
        categoria: Categoría del producto (opcional, si None solo globales).

    Returns:
        dict con:
        - 'total_bruto': float
        - 'impuestos': list[{nombre, tasa, valor}]
        - 'total_impuestos': float (suma de todos los impuestos)
        - 'total_final': float (total_bruto + total_impuestos)
    """
    impuestos_aplicables = obtener_tasa_impuestos_para_categoria(categoria or '')

    # Todos los impuestos se calculan sobre la misma base (no en cascada)
    # En Colombia: IVA e Impoconsumo se aplican sobre el precio base
    base = float(total_bruto)
    detalle_impuestos = []
    total_impuestos = 0.0

    for imp in impuestos_aplicables:
        valor = round(base * (imp['tasa'] / 100.0), 2)
        detalle_impuestos.append({
            'nombre': imp['nombre'],
            'tasa': imp['tasa'],
            'valor': valor,
        })
        total_impuestos += valor

    total_impuestos = round(total_impuestos, 2)
    total_final = round(base + total_impuestos, 2)

    return {
        'total_bruto': round(base, 2),
        'impuestos': detalle_impuestos,
        'total_impuestos': total_impuestos,
        'total_final': total_final,
    }


def calcular_desglose_impuestos_para_pedido(
    articulos: list[dict],
) -> dict:
    """
    Calcula el desglose de impuestos para un conjunto de artículos.

    Cada artículo debe tener: {nombre, precio, cantidad, categoria (opcional)}

    Returns:
        dict con:
        - 'articulos_con_impuestos': list con impuesto por cada artículo
        - 'resumen_por_impuesto': {nombre_impuesto: {tasa, valor_total}}
        - 'total_impuestos': float
        - 'total_final': float
    """
    resumen: dict[str, dict] = {}
    total_impuestos = 0.0
    total_bruto = 0.0

    articulos_resultado = []
    for art in articulos:
        precio = float(art.get('precio', 0))
        cantidad = int(art.get('cantidad', 1))
        categoria = art.get('categoria', 'General')
        subtotal = precio * cantidad
        total_bruto += subtotal

        calculo = calcular_impuestos_para_total(subtotal, categoria)

        articulos_resultado.append({
            **art,
            'subtotal': subtotal,
            'impuestos': calculo['impuestos'],
            'total_con_impuestos': calculo['total_final'],
        })

        for imp in calculo['impuestos']:
            if imp['nombre'] not in resumen:
                resumen[imp['nombre']] = {'tasa': imp['tasa'], 'valor_total': 0.0}
            resumen[imp['nombre']]['valor_total'] += imp['valor']
            total_impuestos += imp['valor']

    total_impuestos = round(total_impuestos, 2)
    for key in resumen:
        resumen[key]['valor_total'] = round(resumen[key]['valor_total'], 2)

    return {
        'articulos': articulos_resultado,
        'resumen_por_impuesto': resumen,
        'total_bruto': round(total_bruto, 2),
        'total_impuestos': total_impuestos,
        'total_final': round(total_bruto + total_impuestos, 2),
    }


def seed_impuestos_default() -> None:
    """Crea los impuestos por defecto si no existen (IVA 19% + Impoconsumo 8%)."""
    if Impuesto.query.first() is not None:
        return  # Ya hay impuestos configurados

    iva = Impuesto(
        nombre='IVA',
        tasa=19.0,
        global_flag=True,
        activo=False,   # Desactivado por configuración — activar desde admin UI si se necesita
    )
    db.session.add(iva)
    db.session.flush()

    impoconsumo = Impuesto(
        nombre='Impoconsumo',
        tasa=8.0,
        global_flag=False,
        activo=False,   # Desactivado por configuración — activar desde admin UI si se necesita
    )
    db.session.add(impoconsumo)
    db.session.flush()

    # Impoconsumo aplica a licores y botellas
    for cat in ('Licores', 'Botellas', 'Cocteles'):
        db.session.add(CategoriaImpuesto(impuesto_id=impoconsumo.id, categoria=cat))

    db.session.commit()
    logger.info(
        'Impuestos por defecto creados: IVA 19%% (global), Impoconsumo 8%% (Licores/Botellas/Cocteles)'
    )
