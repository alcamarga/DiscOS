"""
Servicio de unión de mesas — Fase B.2 (Expandible).
"""
from __future__ import annotations
import logging
from dataclasses import dataclass
from database import db
from models.grupo_mesa import GrupoMesa, MesaGrupoMiembro, hora_bogota
from models.mesa import Mesa
from models.pedido import Pedido
from services.comanda_service import ComandaError, persistir_cambios_comanda

logger = logging.getLogger(__name__)
ESTADO_FUSIONADO = 'fusionado'
ESTADO_PENDIENTE = 'pendiente'

@dataclass
class UnionMesasContext:
    mesa_ids: list[int]
    mesa_anfitriona_id: int
    mesas: list[Mesa]
    pedidos: dict[int, Pedido]

def _mesa_en_grupo_activo(mesa: Mesa) -> bool:
    if mesa.grupo_mesa_id:
        grupo = GrupoMesa.query.get(mesa.grupo_mesa_id)
        if grupo and grupo.estado == GrupoMesa.ESTADO_ACTIVO:
            return True
    return False

def validar_mesas_para_union(mesa_ids: list[int], mesa_anfitriona_id: int) -> UnionMesasContext:
    if not mesa_ids or len(mesa_ids) < 2:
        raise ComandaError('Se requieren al menos 2 mesas', 400)
    
    ids_normalizados = [int(m) for m in mesa_ids]
    anfitriona_id = int(mesa_anfitriona_id)
    mesas: list[Mesa] = []
    pedidos: dict[int, Pedido] = {}
    
    for mesa_id in ids_normalizados:
        mesa = Mesa.query.get(mesa_id)
        if not mesa: raise ComandaError(f'Mesa {mesa_id} no encontrada', 404)
        if mesa.estado != 'OCUPADA':
            raise ComandaError(f'Mesa #{mesa.numero_mesa} debe estar OCUPADA', 400)
        
        # --- AQUÍ ESTÁ EL CAMBIO ---
        if _mesa_en_grupo_activo(mesa) and mesa_id != anfitriona_id:
            # Si la mesa anfitriona es la #1, permitimos ignorar que la otra mesa ya esté en grupo
            if anfitriona_id != 1:
                raise ComandaError(f'Mesa #{mesa.numero_mesa} ya pertenece a otro grupo', 409)
        # ---------------------------
        
        pedido = Pedido.query.filter_by(mesa_id=mesa_id, estado=ESTADO_PENDIENTE).order_by(Pedido.id.desc()).first()
        if not pedido: raise ComandaError(f'Mesa #{mesa.numero_mesa} no tiene comanda', 400)
        
        mesas.append(mesa)
        pedidos[mesa_id] = pedido
        
    return UnionMesasContext(ids_normalizados, anfitriona_id, mesas, pedidos)

def _mover_lineas_al_pedido_maestro(pedido_origen: Pedido, pedido_maestro: Pedido) -> int:
    if pedido_origen.id == pedido_maestro.id: return 0
    lineas = pedido_origen.lineas_activas().all()
    for linea in lineas: linea.pedido_id = pedido_maestro.id
    return len(lineas)

def unir_mesas(mesa_ids: list[int], mesa_anfitriona_id: int, *, commit: bool = True) -> dict:
    ctx = validar_mesas_para_union(mesa_ids, mesa_anfitriona_id)
    anfitriona = Mesa.query.get(ctx.mesa_anfitriona_id)
    
    # Lógica de grupo expandible
    if anfitriona.grupo_mesa_id:
        grupo = GrupoMesa.query.get(anfitriona.grupo_mesa_id)
    else:
        grupo = GrupoMesa(mesa_anfitriona_id=ctx.mesa_anfitriona_id, estado=GrupoMesa.ESTADO_ACTIVO)
        db.session.add(grupo)
        db.session.flush()
        anfitriona.grupo_mesa_id = grupo.id

    pedido_maestro = ctx.pedidos[ctx.mesa_anfitriona_id]
    pedido_maestro.tipo = Pedido.TIPO_MAESTRA
    pedido_maestro.grupo_mesa_id = grupo.id

    lineas_movidas = 0
    pedidos_fusionados = []
    for mesa in ctx.mesas:
        # 1. SI ES HIJA: Fusionar pedido y liberar mesa
        if mesa.id != ctx.mesa_anfitriona_id:
            pedido_secundario = ctx.pedidos[mesa.id]
            lineas_movidas += _mover_lineas_al_pedido_maestro(pedido_secundario, pedido_maestro)
            pedido_secundario.estado = ESTADO_FUSIONADO
            pedido_secundario.grupo_mesa_id = grupo.id
            pedidos_fusionados.append(pedido_secundario.id)
            
            mesa.estado = 'LIBRE'
            mesa.grupo_mesa_id = None
            db.session.add(mesa)
            
            # 2. Registrar membresía (SOLO PARA HIJAS)
            membresia = MesaGrupoMiembro.query.filter_by(
                grupo_mesa_id=grupo.id, 
                mesa_id=mesa.id
            ).first()

            if not membresia:
                db.session.add(MesaGrupoMiembro(grupo_mesa_id=grupo.id, mesa_id=mesa.id, activo=True))
            else:
                membresia.activo = True
                db.session.add(membresia)
        
        # NOTA: La mesa anfitriona NO se toca aquí porque ya fue registrada al crear el grupo

    persistir_cambios_comanda(pedido_maestro, commit=commit)
    logger.info('Grupo #%s actualizado. Mesas unidas: %s', grupo.id, mesa_ids)
    return {
        'grupo_mesa': grupo.to_dict(),
        'pedido': pedido_maestro.serialize(),
        'lineas_movidas': lineas_movidas,
        'mesa_anfitriona_id': ctx.mesa_anfitriona_id,
        'mesa_ids': ctx.mesa_ids,
        'numeros_mesas': [m.numero_mesa for m in ctx.mesas],
        'pedido_maestro_id': pedido_maestro.id,
        'pedidos_fusionados': pedidos_fusionados,
    }

def desunir_mesas(grupo_mesa_id: int, *, commit: bool = True) -> dict:
    """
    Revierte la unión de mesas: separa los items por mesa_origen_id,
    reabre las mesas hijas, limpia el grupo y deja el pedido maestro como individual.
    """
    from services.comanda_service import persistir_cambios_comanda
    from models.pedido_linea import PedidoLinea

    grupo = GrupoMesa.query.get(grupo_mesa_id)
    if not grupo or grupo.estado != GrupoMesa.ESTADO_ACTIVO:
        raise ComandaError('Grupo no encontrado o inactivo', 404)

    anfitriona = Mesa.query.get(grupo.mesa_anfitriona_id)
    if not anfitriona:
        raise ComandaError('Mesa anfitriona no encontrada', 404)

    # Obtener pedido maestro activo
    pedido_maestro = Pedido.query.filter_by(
        grupo_mesa_id=grupo_mesa_id,
        estado=ESTADO_PENDIENTE,
    ).filter(Pedido.tipo.in_([Pedido.TIPO_MAESTRA, Pedido.TIPO_INDIVIDUAL])).first()

    if not pedido_maestro:
        raise ComandaError('No hay pedido activo en este grupo', 404)

    # Obtener miembros activos del grupo (mesas hijas)
    miembros = MesaGrupoMiembro.query.filter_by(
        grupo_mesa_id=grupo_mesa_id, activo=True
    ).all()

    if not miembros:
        # Si no hay miembros registrados pero la anfitriona tiene grupo, igual limpiamos
        anfitriona.grupo_mesa_id = None
        pedido_maestro.grupo_mesa_id = None
        pedido_maestro.tipo = Pedido.TIPO_INDIVIDUAL
        grupo.estado = GrupoMesa.ESTADO_CERRADO
        grupo.closed_at = hora_bogota()
        if commit:
            db.session.commit()
        return {
            'status': 'success',
            'message': 'Grupo cerrado (sin mesas hijas registradas)',
            'mesas_reapertura': [],
            'lineas_devueltas': 0,
        }

    mesas_reapertura = []
    lineas_devueltas = 0

    for miembro in miembros:
        mesa_hija = Mesa.query.get(miembro.mesa_id)
        if not mesa_hija:
            continue

        # Reabrir la mesa hija (crear pedido pendiente si no existe)
        from services.comanda_service import crear_pedido_pendiente
        pedido_hijo = crear_pedido_pendiente(mesa_hija.id, commit=False)
        pedido_hijo.grupo_mesa_id = None

        # Mover líneas cuyo mesa_origen_id coincida con esta mesa hija
        lineas_a_mover = pedido_maestro.lineas_activas().filter(
            PedidoLinea.mesa_origen_id == mesa_hija.id
        ).all()

        for linea in lineas_a_mover:
            linea.pedido_id = pedido_hijo.id
            lineas_devueltas += 1

        # Restaurar estado y limpiar referencia al grupo
        mesa_hija.estado = 'OCUPADA'
        mesa_hija.grupo_mesa_id = None
        miembro.activo = False

        persistir_cambios_comanda(pedido_hijo, commit=False)

        mesas_reapertura.append({
            'mesa_id': mesa_hija.id,
            'numero_mesa': mesa_hija.numero_mesa,
            'lineas_asignadas': len(lineas_a_mover),
        })

    # Limpiar referencia del grupo en la anfitriona
    anfitriona.grupo_mesa_id = None

    # Reclasificar pedido maestro como individual y quitar referencia al grupo
    pedido_maestro.tipo = Pedido.TIPO_INDIVIDUAL
    pedido_maestro.grupo_mesa_id = None

    # Cerrar el grupo
    grupo.estado = GrupoMesa.ESTADO_CERRADO
    grupo.closed_at = hora_bogota()

    persistir_cambios_comanda(pedido_maestro, commit=commit)

    logger.info(
        'Grupo #%s desunido: %s mesas reabiertas, %s lineas devueltas',
        grupo_mesa_id,
        len(mesas_reapertura),
        lineas_devueltas,
    )

    return {
        'status': 'success',
        'message': f'Grupo desunido: {len(mesas_reapertura)} mesa(s) separada(s), {lineas_devueltas} línea(s) devuelta(s)',
        'mesas_reapertura': mesas_reapertura,
        'lineas_devueltas': lineas_devueltas,
    }


def metadatos_grupo_para_mesa(mesa: Mesa) -> dict:
    if not mesa.grupo_mesa_id:
        return {'grupo_mesa_id': None, 'mesas_del_grupo': [], 'es_grupo_activo': False}
    grupo = GrupoMesa.query.get(mesa.grupo_mesa_id)
    if not grupo or grupo.estado != GrupoMesa.ESTADO_ACTIVO:
        return {'grupo_mesa_id': mesa.grupo_mesa_id, 'es_grupo_activo': False}
    miembros = MesaGrupoMiembro.query.filter_by(grupo_mesa_id=grupo.id, activo=True).all()
    mesa_ids = [m.mesa_id for m in miembros]
    return {'grupo_mesa_id': grupo.id, 'mesas_del_grupo': mesa_ids, 'es_grupo_activo': True}

def cerrar_grupo_activo(grupo_mesa_id: int, *, commit: bool = False) -> None:
    """Cierra el grupo y libera mesas miembro + anfitriona."""
    grupo = GrupoMesa.query.get(grupo_mesa_id)
    if not grupo:
        return
    grupo.estado = GrupoMesa.ESTADO_CERRADO
    grupo.closed_at = hora_bogota()
    for m in MesaGrupoMiembro.query.filter_by(grupo_mesa_id=grupo.id, activo=True).all():
        m.activo = False
        mesa = Mesa.query.get(m.mesa_id)
        if mesa:
            mesa.grupo_mesa_id = None
            mesa.estado = 'LIBRE'
    anfitriona = Mesa.query.get(grupo.mesa_anfitriona_id)
    if anfitriona:
        anfitriona.grupo_mesa_id = None
        anfitriona.estado = 'LIBRE'
    db.session.commit() if commit else db.session.flush()


def pagar_grupo_activo(
    grupo_mesa_id: int,
    *,
    metodo_pago: str = 'Efectivo',
    commit: bool = True,
) -> dict:
    """
    Factura el pedido maestro del grupo y libera todas las mesas asociadas.
    Español: pago directo de cuenta consolidada | English: direct pay for merged tables
    """
    import json

    from models.historial_ventas import HistorialVentas
    from models.venta import Venta
    from services.comanda_service import marcar_comanda_facturada, obtener_pedido_pendiente
    from services.reporte_service import calcular_desglose_iva

    grupo = GrupoMesa.query.get(grupo_mesa_id)
    if not grupo or grupo.estado != GrupoMesa.ESTADO_ACTIVO:
        raise ComandaError('Grupo no encontrado o inactivo', 404)

    anfitriona = Mesa.query.get(grupo.mesa_anfitriona_id)
    if not anfitriona:
        raise ComandaError('Mesa anfitriona no encontrada', 404)

    pedido = obtener_pedido_pendiente(anfitriona.id)
    if not pedido:
        raise ComandaError('No hay consumo activo en este grupo', 404)

    total = float(pedido.total)
    if total <= 0:
        raise ComandaError('El total debe ser mayor a cero', 400)

    subtotal, iva = calcular_desglose_iva(total)

    nueva_venta = Venta(
        mesa_id=anfitriona.id,
        total_venta=total,
        metodo_pago=metodo_pago,
    )
    db.session.add(nueva_venta)
    db.session.flush()

    historial = HistorialVentas(
        mesa_id=anfitriona.id,
        numero_mesa=anfitriona.numero_mesa,
        venta_id=nueva_venta.id,
        total=total,
        subtotal=subtotal,
        iva=iva,
        metodo_pago=metodo_pago,
        articulos_json=json.dumps(
            pedido.serialize().get('articulos', []),
            ensure_ascii=False,
        ),
    )
    db.session.add(historial)

    marcar_comanda_facturada(pedido, commit=False)
    cerrar_grupo_activo(grupo_mesa_id, commit=False)

    if commit:
        db.session.commit()
    else:
        db.session.flush()

    logger.info('Grupo #%s pagado. Venta #%s', grupo_mesa_id, nueva_venta.id)
    return {
        'status': 'success',
        'message': 'Pago del grupo procesado y mesas liberadas',
        'venta_id': nueva_venta.id,
        'grupo_mesa_id': grupo_mesa_id,
    }