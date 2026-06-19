/**
 * Utilidad de exportación a Excel para el historial de ventas.
 * Fase 2 — Exportar a Excel: usa SheetJS (xlsx) para generar .xlsx en el navegador.
 */
import * as XLSX from 'xlsx';

export interface VentaExportRow {
  Fecha: string;
  Mesa: string;
  Usuario: string;
  'Método de Pago': string;
  Subtotal: number;
  IVA: number;
  Total: number;
  Detalle: string;
}

/**
 * Exporta un array de ventas a un archivo .xlsx y lo descarga.
 * @param ventas - Array de ventas con articulos incluidos
 * @param nombreBase - Prefijo del nombre del archivo (default: 'historial-ventas')
 */
export function exportarVentasAExcel(
  ventas: {
    fecha: string;
    numero_mesa: number;
    usuario_nombre?: string | null;
    metodo_pago: string;
    subtotal: number;
    iva: number;
    total: number;
    articulos: { nombre: string; cantidad: number; precio: number }[];
  }[],
  nombreBase = 'historial-ventas',
): void {
  if (!ventas.length) return;

  const rows: VentaExportRow[] = ventas.map((v) => {
    const detalle = (v.articulos ?? [])
      .map((a) => `${a.cantidad}x ${a.nombre} ($${(a.precio * a.cantidad).toLocaleString('es-CO')})`)
      .join('; ');

    return {
      Fecha: formatearFechaLocal(v.fecha),
      Mesa: `#${v.numero_mesa}`,
      Usuario: v.usuario_nombre || '—',
      'Método de Pago': v.metodo_pago,
      Subtotal: v.subtotal,
      IVA: v.iva,
      Total: v.total,
      Detalle: detalle || '—',
    };
  });

  // Hoja principal con resumen
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Ventas');

  // Auto-fit column widths
  const colWidths = [
    { wch: 20 }, // Fecha
    { wch: 8 },  // Mesa
    { wch: 22 }, // Usuario
    { wch: 16 }, // Método de Pago
    { wch: 12 }, // Subtotal
    { wch: 10 }, // IVA
    { wch: 12 }, // Total
    { wch: 60 }, // Detalle
  ];
  worksheet['!cols'] = colWidths;

  // Timestamp para el nombre del archivo
  const ahora = new Date();
  const timestamp = [
    ahora.getFullYear(),
    String(ahora.getMonth() + 1).padStart(2, '0'),
    String(ahora.getDate()).padStart(2, '0'),
    '_',
    String(ahora.getHours()).padStart(2, '0'),
    String(ahora.getMinutes()).padStart(2, '0'),
  ].join('');

  XLSX.writeFile(workbook, `${nombreBase}_${timestamp}.xlsx`);
}

function formatearFechaLocal(iso: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-CO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
