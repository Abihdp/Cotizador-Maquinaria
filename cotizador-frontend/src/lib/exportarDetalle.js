// Exporta a Excel el detalle completo de una máquina: materiales, mano de obra,
// otros costos, pintura, resumen de costos, precio de venta y formas de pago.
import * as XLSX from 'xlsx'
import { calcCostoTotal, calcVenta } from './utils.js'

const PESOS = '"$"#,##0.00'
const NUM   = '#,##0.##'
const PCT   = '0.##"%"'

export function exportarDetalleMaquina(maq, cfg = {}) {
  const c     = calcCostoTotal(maq)
  const venta = calcVenta(c.total, maq.margen)
  const pint  = c.pinturaDetalle || {}
  const fecha = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })

  const filas = []      // filas de la hoja
  const formatos = []   // [fila, columna, formato]
  const add = (row, fmts = {}) => {
    const r = filas.length
    filas.push(row)
    for (const [col, z] of Object.entries(fmts)) formatos.push([r, Number(col), z])
    return r
  }
  const titulo = (t) => { add([]); add([t]) }

  // ── Encabezado ──
  add([`Detalle de costos — ${maq.nombre}`])
  add(['Categoría', maq.categoria || '—'])
  add(['Fecha', fecha])
  if (maq.notas) add(['Notas', maq.notas])

  // ── Materiales ──
  titulo('MATERIALES')
  add(['Código interno', 'Código sistema', 'Artículo', 'Cantidad', 'Unidad', 'Precio unit.', 'Subtotal'])
  for (const comp of (maq.componentes || [])) {
    const a = comp.articulo || {}
    const precio = Number(a.precio) || 0
    const cant   = Number(comp.cantidad) || 0
    add([a.codigo || '', a.codigoSistema || '', a.nombre || '(artículo borrado)', cant, a.unidad || '', precio, precio * cant],
      { 3: NUM, 5: PESOS, 6: PESOS })
  }
  add(['', '', 'Total materiales', '', '', '', c.materiales], { 6: PESOS })

  // ── Mano de obra ──
  const recursos = (maq.recursosHora || []).filter(r => Number(r.horas) > 0)
  if (recursos.length) {
    titulo('MANO DE OBRA')
    add(['Recurso', '', '', 'Horas', '', 'Tarifa / hora', 'Subtotal'])
    for (const r of recursos)
      add([r.nombre, '', '', Number(r.horas), 'h', Number(r.tarifa) || 0, (Number(r.horas) || 0) * (Number(r.tarifa) || 0)],
        { 3: NUM, 5: PESOS, 6: PESOS })
    add(['', '', 'Total mano de obra', '', '', '', c.manoObra], { 6: PESOS })
  }

  // ── Otros costos ──
  if (c.consumibles > 0 || c.placas > 0 || c.pintura > 0) {
    titulo('OTROS COSTOS')
    add(['Concepto', '', '', 'Cantidad', 'Unidad', 'Precio unit.', 'Subtotal'])
    if (c.consumibles > 0) add(['Consumibles', '', '', '', '', '', c.consumibles], { 6: PESOS })
    if (c.placas > 0)
      add(['Placas de corte', '', '', Number(maq.placaKg) || 0, 'kg', Number(maq.placaKgPrice) || 0, c.placas], { 3: NUM, 5: PESOS, 6: PESOS })
    if (c.pintura > 0) {
      add(['Pintura — primer', '', '', pint.primer, 'L', '', pint.costoPrimer], { 3: NUM, 6: PESOS })
      add(['Pintura — PU mezclado', '', '', pint.puMezcla, 'L', '', pint.costoPU], { 3: NUM, 6: PESOS })
      add([`   (${fmtL(pint.pu)} pintura + ${fmtL(pint.endurecedor)} endurecedor + ${fmtL(pint.diluyente)} diluyente · ${fmtN(pint.m2)} m² a pintar)`])
    }
  }

  // ── Resumen ──
  titulo('RESUMEN DE COSTOS')
  const rubro = (label, val, pct) => add([label, '', '', pct ?? '', '', '', val], { 3: PCT, 6: PESOS })
  rubro('Materiales', c.materiales)
  rubro('Mano de obra', c.manoObra)
  if (c.consumibles > 0) rubro('Consumibles', c.consumibles)
  if (c.placas > 0)      rubro('Placas de corte', c.placas)
  if (c.pintura > 0)     rubro('Pintura', c.pintura)
  if (c.flete > 0)       rubro('Flete', c.flete, Number(maq.pctFlete) || 0)
  if (c.impuestos > 0)   rubro('Impuestos', c.impuestos, Number(maq.pctImpuestos) || 0)
  if (c.garantia > 0)    rubro('Garantía', c.garantia, Number(maq.pctGarantia) || 0)
  rubro('COSTO TOTAL', c.total)
  rubro('Margen', venta - c.total, Number(maq.margen) || 0)
  rubro('PRECIO DE VENTA', venta)

  // ── Formas de pago ──
  const pagos = {
    efectivo:      maq.pagos?.efectivo      ?? cfg.pagos?.efectivo      ?? 0,
    transferencia: maq.pagos?.transferencia ?? cfg.pagos?.transferencia ?? 0,
    tarjeta:       maq.pagos?.tarjeta       ?? cfg.pagos?.tarjeta       ?? 0,
  }
  titulo('PRECIO FINAL POR FORMA DE PAGO')
  add(['Forma de pago', '', '', 'Recargo', '', '', 'Precio final'])
  for (const [key, label] of [['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['tarjeta', 'Tarjeta']]) {
    const pct = Number(pagos[key]) || 0
    add([label, '', '', pct, '', '', venta * (1 + pct / 100)], { 3: PCT, 6: PESOS })
  }

  // ── Armar el archivo ──
  const ws = XLSX.utils.aoa_to_sheet(filas)
  for (const [r, col, z] of formatos) {
    const cell = ws[XLSX.utils.encode_cell({ r, c: col })]
    if (cell && typeof cell.v === 'number') cell.z = z
  }
  ws['!cols'] = [{ wch: 26 }, { wch: 16 }, { wch: 44 }, { wch: 11 }, { wch: 8 }, { wch: 15 }, { wch: 17 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Detalle')
  const nombreArchivo = `Detalle ${maq.nombre}`.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80)
  XLSX.writeFile(wb, `${nombreArchivo}.xlsx`)
}

const fmtN = (n) => (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })
const fmtL = (n) => `${fmtN(n)} L`
