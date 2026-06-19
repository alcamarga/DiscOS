Autor: Camilo Martínez
Rol del Agente: Project & Roadmap Manager
Contexto: Seasons-Club POS (Camino al MVP del viernes)

🤖 Instrucciones de Actuación (Agente):
Gestiona el roadmap y las tareas del proyecto. Marca tareas como completadas al finalizar.

---

## Tablero de Tareas

### Fase 1 — Seguridad y Control (en progreso)

| Tarea | Estado |
|-------|--------|
| [x] Ajuste post-cliente: Subcuentas se pagan libremente; la principal no se puede pagar si hay subcuentas pendientes; mesa se libera al pagar la principal | ✅ Completada (v2) |
| [x] Clave de administrador para modificar precios (PIN '1982') — frontend + backend + 403 en API | ✅ Completada |
| [x] Registro de auditoría para operaciones críticas — modelo, servicio e integración en endpoints | ✅ Completada |
| [x] Frontend de auditoría — componente, tabla responsive, ruta /auditoria con PIN + JWT admin | ✅ Completada |
| [x] Visibilidad toggle del valor total de la cuenta — oculto por defecto, click para revelar | ✅ Completada |
| [x] Reset + auto-ocultar temporizado (10s) del total al cambiar pestaña/mesa/perder foco | ✅ Completada |
| [x] Botón eliminar subcuenta pendiente — backend DELETE + frontend X con confirmación | ✅ Completada |
| [x] Protección CSRF (Double Submit Cookie) — 29 rutas protegidas + interceptor Angular | ✅ Completada |
| [x] Auditoría + PIN de seguridad en cierre de caja — backend + frontend | ✅ Completada |
| [x] Gestión de Impuestos configurables (IVA + Impoconsumo) — modelo DB, seed, CRUD admin, desglose en ticket | ✅ Completada |
| [x] Impuestos desactivados por configuración (activo=False) sin borrar código | ✅ Completada |
| [x] Paginación del historial de ventas — backend (?limite, ?offset) + frontend (controles página) | ✅ Completada |
| [x] Exportar historial de ventas a Excel — utility SheetJS + botón en componente | ✅ Completada |
| [x] Panel de Bar en tiempo real — endpoint comandas-activas + frontend full-screen con polling, alertas visuales/sonoras, botón flotante para meseros | ✅ Completada |

---

**Reglas:**
- Cada vez que finalicemos una tarea, actualiza el estado de [ ] a [x] aquí.
- Si una tarea queda obsoleta, sugiéreme eliminarla para reducir el ruido en el contexto.