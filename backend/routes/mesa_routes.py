"""
-------------------------------------------------------------
🌌 SEASONS CLUB APP - BACKEND ROUTES
-------------------------------------------------------------
  @file        mesa_routes.py
  @description Endpoints del ORM para controlar el estado y consumos de mesas.
  @author      Camilo Martinez Galarza <Developer>
  @created     2026-05-19
  @version     1.5.0 — Fase C.2: facturación por pedido_id (subcuenta)
-------------------------------------------------------------
"""

import json
import logging

from flask import Blueprint, current_app, jsonify, request

from database import db
from models.mesa import Mesa
from models.venta import Venta
from models.corte_caja import CorteCaja
from models.historial_ventas import HistorialVentas
from services.comanda_service import (
    ComandaError,
    agregar_producto,
    articulos_para_factura,
    crear_pedido_pendiente,
    marcar_comanda_facturada,
    modificar_cantidad,
    modificar_precio,
    obtener_consumo_mesa,
    obtener_mesa,
    obtener_pedido_pendiente,
)
from services.grupo_mesa_service import pagar_grupo_activo, unir_mesas, desunir_mesas
from services.subcuenta_service import (
    aplicar_cierre_mesa_tras_factura,
    crear_subcuenta,
    eliminar_subcuenta,
    resolver_pedido_para_factura,
)
from services.reporte_service import (
    calcular_reporte_jornada,
    normalizar_metodo_pago,
)
from services.cajon_service import abrir_cajon
from services.csrf_service import csrf_required
from services.auditoria_service import (
    ACCION_APERTURA_MESA,
    ACCION_CIERRE_MESA,
    ACCION_CIERRE_CAJA,
    ACCION_CAMBIO_PRECIO,
    ACCION_CREAR_SUBCUENTA,
    ACCION_ELIMINAR_SUBCUENTA,
    ACCION_PAGO_FACTURA,
    ACCION_PAGO_GRUPO,
    ACCION_PIN_FALLIDO,
    ACCION_UNIR_MESAS,
    _ip_desde_request,
    registrar_evento,
)
from models.auditoria import Auditoria

mesa_bp = Blueprint('mesa_bp', __name__)
logger = logging.getLogger(__name__)


@mesa_bp.route('/mesas', methods=['GET'])
def obtener_mesas():
    try:
        mesas = Mesa.query.order_by(Mesa.numero_mesa.asc()).all()
        return jsonify([m.to_dict() for m in mesas]), 200
    except Exception as e:
        logger.exception('Error al consultar mesas: %s', e)
        return jsonify({"status": "error", "message": "No se pudieron cargar las mesas"}), 500


@mesa_bp.route('/mesas/unir', methods=['POST'])
@csrf_required
def unir_mesas_route():
    datos = request.get_json() or {}
    mesa_ids = datos.get('mesa_ids')
    mesa_anfitriona_id = datos.get('mesa_anfitriona_id')

    if not mesa_ids or mesa_anfitriona_id is None:
        return jsonify({
            "status": "error",
            "message": "mesa_ids y mesa_anfitriona_id son requeridos",
        }), 400

    try:
        resultado = unir_mesas(mesa_ids, mesa_anfitriona_id)
        registrar_evento(
            accion=ACCION_UNIR_MESAS,
            entidad_tipo='grupo_mesa',
            entidad_id=resultado.get('grupo_mesa', {}).get('id'),
            detalle={
                'mesa_anfitriona_id': mesa_anfitriona_id,
                'mesa_ids': mesa_ids,
            },
            ip_address=_ip_desde_request(),
            commit=True,
        )
        return jsonify({
            "status": "success",
            "message": "Mesas unidas correctamente",
            **resultado,
        }), 201
    except ComandaError as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al unir mesas: %s', e)
        return jsonify({"status": "error", "message": "No se pudieron unir las mesas"}), 500


@mesa_bp.route('/mesas/desunir', methods=['POST'])
@csrf_required
def desunir_mesas_route():
    """
    Revierte la unión de mesas activas: separa items por mesa_origen_id,
    reabre las mesas hijas y cierra el grupo.
    """
    datos = request.get_json() or {}
    grupo_mesa_id = datos.get('grupo_mesa_id')

    if not grupo_mesa_id:
        return jsonify({"status": "error", "message": "grupo_mesa_id es requerido"}), 400

    try:
        resultado = desunir_mesas(int(grupo_mesa_id))
        return jsonify(resultado), 200
    except ComandaError as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al desunir grupo #%s: %s', grupo_mesa_id, e)
        return jsonify({"status": "error", "message": "Error al separar las mesas"}), 500


@mesa_bp.route('/mesas/<int:id>/separar', methods=['POST'])
@csrf_required
def separar_cuenta_mesa_route(id):
    datos = request.get_json() or {}
    etiqueta = datos.get('etiqueta')
    lineas = datos.get('lineas')

    if not etiqueta or not lineas:
        return jsonify({
            "status": "error",
            "message": "etiqueta y lineas son requeridos",
        }), 400

    try:
        resultado = crear_subcuenta(id, etiqueta, lineas)
        sub_id = resultado.get('subcuenta', {}).get('id')
        registrar_evento(
            accion=ACCION_CREAR_SUBCUENTA,
            entidad_tipo='pedido',
            entidad_id=sub_id,
            detalle={'mesa_id': id, 'etiqueta': etiqueta, 'lineas_movidas': resultado.get('lineas_movidas')},
            ip_address=_ip_desde_request(),
            commit=True,
        )
        return jsonify({
            "status": "success",
            "message": "Subcuenta creada correctamente",
            **resultado,
        }), 201
    except ComandaError as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al separar cuenta mesa %s: %s', id, e)
        return jsonify({"status": "error", "message": "No se pudo separar la cuenta"}), 500


@mesa_bp.route('/mesas/<int:id>/subcuentas/<int:sub_id>', methods=['DELETE'])
@csrf_required
def eliminar_subcuenta_route(id, sub_id):
    """
    Elimina (cancela) una subcuenta pendiente y devuelve sus líneas al pedido padre.
    Solo funciona si la subcuenta NO ha sido pagada.
    """
    try:
        resultado = eliminar_subcuenta(id, sub_id)
        registrar_evento(
            accion=ACCION_ELIMINAR_SUBCUENTA,
            entidad_tipo='subcuenta',
            entidad_id=sub_id,
            detalle={'mesa_id': id, 'lineas_devueltas': resultado.get('lineas_devueltas')},
            ip_address=_ip_desde_request(),
            commit=True,
        )
        return jsonify(resultado), 200
    except ComandaError as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al eliminar subcuenta #%s de mesa #%s: %s', sub_id, id, e)
        return jsonify({"status": "error", "message": "No se pudo eliminar la subcuenta"}), 500


@mesa_bp.route('/mesas/<int:id>/estado', methods=['PATCH'])
@csrf_required
def cambiar_estado_mesa(id):
    datos = request.get_json() or {}
    nuevo_estado = datos.get('estado')

    if not nuevo_estado or nuevo_estado not in ['LIBRE', 'OCUPADA']:
        return jsonify({"status": "error", "message": "Estado inválido"}), 400

    try:
        mesa = obtener_mesa(id)

        if nuevo_estado == 'OCUPADA':
            crear_pedido_pendiente(id, commit=False)
            mesa.estado = 'OCUPADA'
            accion_audit = ACCION_APERTURA_MESA

        elif nuevo_estado == 'LIBRE':
            pedido_activo = obtener_pedido_pendiente(id)
            if pedido_activo:
                pedido_activo.estado = 'pagado'
            mesa.estado = 'LIBRE'
            accion_audit = ACCION_CIERRE_MESA

        db.session.commit()

        registrar_evento(
            accion=accion_audit,
            entidad_tipo='mesa',
            entidad_id=mesa.id,
            detalle={'numero_mesa': mesa.numero_mesa, 'estado': mesa.estado},
            ip_address=_ip_desde_request(),
            commit=False,
        )
        db.session.commit()

        return jsonify({
            "status": "success",
            "message": f"Mesa #{mesa.numero_mesa} ahora está {mesa.estado}",
        }), 200

    except ComandaError as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al cambiar estado de mesa %s: %s', id, e)
        return jsonify({"status": "error", "message": "Error interno del servidor"}), 500


@mesa_bp.route('/mesas/<int:id>/cantidad', methods=['POST'])
@csrf_required
def modificar_cantidad_articulo(id):
    datos = request.get_json() or {}
    linea_id = datos.get('linea_id')
    producto_id = datos.get('producto_id')
    operacion = datos.get('operacion')

    if operacion not in ['sumar', 'restar']:
        return jsonify({"status": "error", "message": "Parámetros insuficientes"}), 400
    if not linea_id and not producto_id:
        return jsonify({"status": "error", "message": "linea_id o producto_id requerido"}), 400

    try:
        pedido = modificar_cantidad(
            id,
            linea_id=str(linea_id) if linea_id else None,
            producto_id=int(producto_id) if producto_id else None,
            operacion=operacion,
        )
        return jsonify({"status": "success", "pedido": pedido.serialize()}), 200
    except ComandaError as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al modificar cantidad en mesa %s: %s', id, e)
        return jsonify({"status": "error", "message": "Error al alterar cantidades"}), 500


@mesa_bp.route('/mesas/<int:id>/precio', methods=['POST'])
@csrf_required
def modificar_precio_articulo(id):
    """
    Modifica el precio de una línea de comanda.
    Requiere PIN de seguridad (4 dígitos) para autorizar la operación.
    """
    datos = request.get_json() or {}
    linea_id = datos.get('linea_id')
    producto_id = datos.get('producto_id')
    nuevo_precio = datos.get('nuevo_precio')
    pin = datos.get('pin', '')

    if nuevo_precio is None:
        return jsonify({"status": "error", "message": "Parámetros insuficientes"}), 400
    if not linea_id and not producto_id:
        return jsonify({"status": "error", "message": "linea_id o producto_id requerido"}), 400

    # Validar PIN de seguridad
    pin_maestro = current_app.config.get('PIN_SEGURIDAD', '1982')
    if str(pin) != str(pin_maestro):
        registrar_evento(
            accion=ACCION_PIN_FALLIDO,
            entidad_tipo='mesa',
            entidad_id=id,
            detalle={'linea_id': linea_id, 'producto_id': producto_id},
            ip_address=_ip_desde_request(),
            commit=True,
        )
        return jsonify({
            "status": "error",
            "message": "PIN de seguridad incorrecto. Acción no autorizada.",
        }), 403

    try:
        pedido = modificar_precio(
            id,
            linea_id=str(linea_id) if linea_id else None,
            producto_id=int(producto_id) if producto_id else None,
            nuevo_precio=nuevo_precio,
        )
        registrar_evento(
            accion=ACCION_CAMBIO_PRECIO,
            entidad_tipo='pedido_linea',
            entidad_id=linea_id,
            detalle={'mesa_id': id, 'nuevo_precio': nuevo_precio},
            ip_address=_ip_desde_request(),
            commit=True,
        )
        return jsonify({"status": "success", "pedido": pedido.serialize()}), 200
    except ComandaError as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al modificar precio en mesa %s: %s', id, e)
        return jsonify({"status": "error", "message": "Error al alterar el precio"}), 500


@mesa_bp.route('/mesas/<int:id>/consumo', methods=['GET'])
def obtener_consumo_mesa_route(id):
    try:
        return jsonify(obtener_consumo_mesa(id)), 200
    except ComandaError as e:
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        logger.exception('Error al consultar consumo de la mesa %s: %s', id, e)
        return jsonify({"status": "error", "message": "No se pudo recuperar el consumo de la barra"}), 500


@mesa_bp.route('/productos-barra', methods=['GET'])
def obtener_productos_barra():
    try:
        from models.producto import Producto
        lista_productos = Producto.query.all()
        resultado = []
        for p in lista_productos:
            resultado.append({
                "id": p.id,
                "nombre": p.nombre,
                "categoria": p.categoria or "Barra",
                "precio": float(p.precio_base),
            })
        return jsonify(resultado), 200
    except Exception as e:
        logger.exception('Error al traer productos de barra: %s', e)
        return jsonify({"status": "error", "message": "No se pudo cargar el menú de la barra"}), 500


@mesa_bp.route('/mesas/<int:id>/añadir', methods=['POST'])
@mesa_bp.route('/mesas/<int:id>/agregar', methods=['POST'])
@csrf_required
def añadir_producto_a_mesa(id):
    datos = request.get_json() or {}
    producto_id = datos.get('producto_id')
    nombre_prod = datos.get('nombre')
    precio_prod = datos.get('precio')
    cantidad_a_sumar = int(datos.get('cantidad', 1))

    if not producto_id or not nombre_prod or precio_prod is None:
        return jsonify({"status": "error", "message": "Datos de producto incompletos"}), 400

    try:
        pedido = agregar_producto(
            id,
            producto_id=int(producto_id),
            nombre=str(nombre_prod),
            precio=float(precio_prod),
            cantidad=cantidad_a_sumar,
        )
        return jsonify({
            "status": "success",
            "message": f"💥 ¡{nombre_prod} agregado con éxito!",
            "pedido": pedido.serialize(),
        }), 200
    except ComandaError as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al añadir producto a la mesa %s: %s', id, e)
        return jsonify({"status": "error", "message": "Error interno al cargar el consumo"}), 500


@mesa_bp.route('/grupos/<int:grupo_mesa_id>/pagar', methods=['POST'])
@csrf_required
def pagar_grupo_route(grupo_mesa_id):
    """
    Pago directo de cuenta consolidada (mesas unidas).
    Español: cobra pedido maestro y libera todo el grupo | English: pay master order and free group
    """
    datos = request.get_json() or {}
    metodo_pago = normalizar_metodo_pago(datos.get('metodo_pago', 'Efectivo'))

    try:
        resultado = pagar_grupo_activo(grupo_mesa_id, metodo_pago=metodo_pago)
        registrar_evento(
            accion=ACCION_PAGO_GRUPO,
            entidad_tipo='grupo_mesa',
            entidad_id=grupo_mesa_id,
            detalle={'metodo_pago': metodo_pago, 'venta_id': resultado.get('venta_id')},
            ip_address=_ip_desde_request(),
            commit=True,
        )
        return jsonify(resultado), 201
    except ComandaError as e:
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al pagar grupo #%s: %s', grupo_mesa_id, e)
        return jsonify({"status": "error", "message": "Error al procesar el pago del grupo"}), 500


@mesa_bp.route('/facturas', methods=['POST'])
@csrf_required
def crear_factura():
    """
    Fase C.2: factura pedido padre o subcuenta (pedido_id opcional).
    Español: cierra solo el pedido indicado | English: bill parent or sub-account only
    """
    datos = request.get_json() or {}
    mesa_id = datos.get('mesa_id')
    pedido_id_raw = datos.get('pedido_id')
    metodo_pago = normalizar_metodo_pago(datos.get('metodo_pago', 'Efectivo'))

    if not mesa_id:
        return jsonify({"status": "error", "message": "mesa_id es requerido"}), 400

    try:
        mesa = obtener_mesa(int(mesa_id))
        pedido_id = int(pedido_id_raw) if pedido_id_raw is not None else None
        pedido = resolver_pedido_para_factura(int(mesa_id), pedido_id)

        total = float(pedido.total)
        if total <= 0:
            return jsonify({"status": "error", "message": "El total debe ser mayor a cero"}), 400

        subtotal, iva = total, 0.0
        articulos = articulos_para_factura(pedido)

        nueva_venta = Venta(
            mesa_id=mesa.id,
            total_venta=total,
            metodo_pago=metodo_pago,
        )
        db.session.add(nueva_venta)
        db.session.flush()

        # Extraer usuario del JWT para registrar quién facturó
        usuario_nombre = None
        auth_header = request.headers.get('Authorization', '')
        if auth_header.startswith('Bearer '):
            try:
                import jwt as pyjwt
                token = auth_header.split()[1]
                payload = pyjwt.decode(
                    token,
                    current_app.config['SECRET_KEY'],
                    algorithms=['HS256'],
                )
                usuario_nombre = payload.get('email') or payload.get('sub') or 'desconocido'
            except Exception:
                pass

        historial = HistorialVentas(
            mesa_id=mesa.id,
            numero_mesa=mesa.numero_mesa,
            venta_id=nueva_venta.id,
            total=total,
            subtotal=subtotal,
            iva=iva,
            metodo_pago=metodo_pago,
            usuario_nombre=usuario_nombre,
            articulos_json=json.dumps(articulos, ensure_ascii=False),
        )
        db.session.add(historial)
        db.session.flush()

        marcar_comanda_facturada(pedido, commit=False)
        mesa_estado = aplicar_cierre_mesa_tras_factura(mesa, pedido)

        db.session.commit()

        registrar_evento(
            accion=ACCION_PAGO_FACTURA,
            entidad_tipo='pedido',
            entidad_id=pedido.id,
            detalle={
                'mesa_id': mesa.id,
                'numero_mesa': mesa.numero_mesa,
                'total': total,
                'metodo_pago': metodo_pago,
                'venta_id': nueva_venta.id,
                'pedido_tipo': pedido.tipo,
                'mesa_estado': mesa_estado,
            },
            ip_address=_ip_desde_request(),
            commit=True,
        )

        return jsonify({
            "status": "success",
            "message": "Factura guardada y venta registrada",
            "venta_id": nueva_venta.id,
            "historial_id": historial.id,
            "pedido_facturado_id": pedido.id,
            "mesa_estado": mesa_estado,
        }), 201

    except ComandaError as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": e.message}), e.status
    except Exception as e:
        db.session.rollback()
        logger.exception('Error al facturar mesa %s: %s', mesa_id, e)
        return jsonify({"status": "error", "message": "Error al procesar el pago"}), 500

@mesa_bp.route('/abrir-cajon', methods=['POST'])
@csrf_required
def abrir_cajon_route():
    """
    Abre el cajón monedero (registradora) vía comando ESC/POS.
    """
    try:
        resultado = abrir_cajon()
        return jsonify(resultado), 200
    except Exception as e:
        logger.exception('Error al abrir cajón: %s', e)
        return jsonify({"status": "error", "message": "No se pudo abrir el cajón"}), 500


@mesa_bp.route('/reporte/diario', methods=['GET'])
def obtener_reporte_diario():
    try:
        reporte = calcular_reporte_jornada()
        return jsonify(reporte), 200
    except Exception as e:
        logger.exception('Error al generar reporte diario: %s', e)
        return jsonify({"status": "error", "message": "No se pudo generar el reporte diario"}), 500


@mesa_bp.route('/reporte/cierre', methods=['POST'])
@csrf_required
def realizar_cierre_caja():
    try:
        reporte = calcular_reporte_jornada()

        if reporte['cantidad_ventas'] == 0:
            return jsonify({
                "status": "error",
                "message": "No hay ventas en la jornada actual para cerrar",
            }), 400

        nuevo_corte = CorteCaja(
            total_ventas=reporte['total'],
            efectivo=reporte['efectivo'],
            transferencia=reporte['transferencia'],
            cantidad_ventas=reporte['cantidad_ventas'],
        )
        db.session.add(nuevo_corte)
        db.session.commit()

        registrar_evento(
            accion=ACCION_CIERRE_CAJA,
            entidad_tipo='corte_caja',
            entidad_id=nuevo_corte.id,
            detalle={
                'total_ventas': reporte['total'],
                'efectivo': reporte['efectivo'],
                'transferencia': reporte['transferencia'],
                'cantidad_ventas': reporte['cantidad_ventas'],
                'inicio_jornada': reporte['inicio_jornada'],
            },
            ip_address=_ip_desde_request(),
            commit=True,
        )

        return jsonify({
            "status": "success",
            "message": "Cierre de caja registrado correctamente",
            "corte": nuevo_corte.to_dict(),
            "reporte_cerrado": reporte,
        }), 201

    except Exception as e:
        db.session.rollback()
        logger.exception('Error al realizar cierre de caja: %s', e)
        return jsonify({"status": "error", "message": "Error al registrar el cierre de caja"}), 500


@mesa_bp.route('/reporte/cierres', methods=['GET'])
def obtener_historial_cierres():
    try:
        cortes = CorteCaja.query.order_by(CorteCaja.fecha_corte.desc()).limit(100).all()
        resultado = []
        for corte in cortes:
            data = corte.to_dict()
            subtotal, iva = float(corte.total_ventas), 0.0
            data['total'] = round(float(corte.total_ventas), 2)
            data['subtotal'] = subtotal
            data['iva'] = iva
            resultado.append(data)
        return jsonify(resultado), 200
    except Exception as e:
        logger.exception('Error al consultar historial de cierres: %s', e)
        return jsonify({"status": "error", "message": "No se pudo cargar el historial de cierres"}), 500


@mesa_bp.route('/auditoria', methods=['GET'])
def obtener_auditoria():
    """
    Devuelve el historial de auditoría. Solo accesible con token JWT admin.
    Soporta paginación vía query params: ?limite=50&offset=0
    """
    import jwt as pyjwt

    # Validar token admin
    encabezado = request.headers.get('Authorization', '')
    if not encabezado.startswith('Bearer '):
        return jsonify({'error': 'Token requerido'}), 401
    try:
        token = encabezado.split()[1]
        payload = pyjwt.decode(
            token,
            current_app.config['SECRET_KEY'],
            algorithms=['HS256'],
        )
        if (payload.get('role') or '').lower() != 'admin':
            return jsonify({'error': 'Solo administradores'}), 403
    except Exception:
        return jsonify({'error': 'Token inválido'}), 401

    try:
        limite = request.args.get('limite', 100, type=int)
        offset = request.args.get('offset', 0, type=int)

        total = Auditoria.query.count()
        registros = (
            Auditoria.query
            .order_by(Auditoria.timestamp.desc())
            .limit(limite)
            .offset(offset)
            .all()
        )

        return jsonify({
            'total': total,
            'limit': limite,
            'offset': offset,
            'registros': [r.to_dict() for r in registros],
        }), 200
    except Exception as e:
        logger.exception('Error al consultar auditoría: %s', e)
        return jsonify({'error': 'No se pudo cargar la auditoría'}), 500


@mesa_bp.route('/historial-ventas', methods=['GET'])
def obtener_historial_ventas():
    """
    Historial de ventas con paginación.
    Query params:
        mesa_id (int, opcional): filtrar por mesa
        limite  (int, default 50): registros por página
        offset  (int, default 0): desde qué registro empezar
    Retorna: { total, limit, offset, registros: HistorialVentas[] }
    """
    mesa_id = request.args.get('mesa_id', type=int)
    limite = request.args.get('limite', 50, type=int)
    offset = request.args.get('offset', 0, type=int)

    # Limitar a valores razonables
    limite = min(max(limite, 1), 200)
    offset = max(offset, 0)

    try:
        query = HistorialVentas.query.order_by(HistorialVentas.fecha.desc())
        if mesa_id:
            query = query.filter_by(mesa_id=mesa_id)

        total = query.count()
        registros = query.limit(limite).offset(offset).all()

        return jsonify({
            'total': total,
            'limit': limite,
            'offset': offset,
            'registros': [h.to_dict() for h in registros],
        }), 200
    except Exception as e:
        logger.exception('Error al consultar historial de ventas: %s', e)
        return jsonify({"status": "error", "message": "No se pudo cargar el historial de ventas"}), 500
