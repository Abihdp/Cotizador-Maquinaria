// Exporta a Excel el detalle completo de una máquina, con formato:
// materiales, mano de obra, otros costos, pintura, resumen, precio de venta y formas de pago.
// ExcelJS se carga recién al exportar, para no hacer más pesada la página.
import { calcCostoTotal, calcVenta } from './utils.js'

const PESOS = '"$"#,##0.00'
const NUM   = '#,##0.##'
const PCT   = '0.##"%"'

const C = {
  oscuro:    'FF1F2937',
  texto:     'FF111827',
  gris:      'FF6B7280',
  linea:     'FFE5E7EB',
  cabecera:  'FFF3F4F6',
  seccion:   'FFE0E7FF',
  seccionTx: 'FF1E3A8A',
  total:     'FFF9FAFB',
  verde:     'FFDCFCE7',
  verdeTx:   'FF166534',
  blanco:    'FFFFFFFF',
}
const FUENTE = 'Arial'
const relleno = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })
const borde   = (style, argb) => ({ style, color: { argb } })

export async function exportarDetalleMaquina(maq, cfg = {}) {
  const { default: ExcelJS } = await import('exceljs')
  const c     = calcCostoTotal(maq)
  const venta = calcVenta(c.total, maq.margen)
  const pint  = c.pinturaDetalle || {}
  const fecha = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const empresa = cfg.empresa || {}

  const wb = new ExcelJS.Workbook()
  wb.creator = empresa.nombre || 'Cotizador'
  const ws = wb.addWorksheet('Detalle', {
    views: [{ showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
  })
  ws.columns = [{ width: 24 }, { width: 15 }, { width: 42 }, { width: 11 }, { width: 9 }, { width: 15 }, { width: 18 }]

  let fila = 0
  const nueva = (valores = [], estilo = {}) => {
    fila += 1
    const row = ws.getRow(fila)
    valores.forEach((v, i) => { if (v !== undefined && v !== null && v !== '') row.getCell(i + 1).value = v })
    for (let i = 1; i <= 7; i++) row.getCell(i).font = { name: FUENTE, size: 10, color: { argb: C.texto }, ...(estilo.font || {}) }
    return row
  }
  const espacio = (alto = 8) => { nueva().height = alto }
  const pintarFila = (row, fill) => { for (let i = 1; i <= 7; i++) row.getCell(i).fill = relleno(fill) }
  const lineaAbajo = (row, style = 'thin', argb = C.linea) => { for (let i = 1; i <= 7; i++) row.getCell(i).border = { bottom: borde(style, argb) } }
  const fmtCol = (row, formatos) => { for (const [col, z] of Object.entries(formatos)) row.getCell(Number(col)).numFmt = z }
  const derecha = (row, cols) => cols.forEach(col => { row.getCell(col).alignment = { horizontal: 'right', vertical: 'middle' } })
  const ref = (formula, result) => ({ formula, result })

  // ── Encabezado ──
  const tieneLogo = typeof empresa.logo === 'string' && /^data:image\/(png|jpe?g);base64,/.test(empresa.logo)
  const titulo = nueva([`Detalle de costos — ${maq.nombre}`], { font: { size: 16, bold: true, color: { argb: C.blanco } } })
  titulo.height = 34
  ws.mergeCells(fila, 1, fila, tieneLogo ? 5 : 7)
  pintarFila(titulo, C.oscuro)
  titulo.getCell(1).alignment = { vertical: 'middle', indent: 1 }
  const sub = nueva([empresa.nombre || '', '', '', '', '', '', `Fecha: ${fecha}`], { font: { color: { argb: C.blanco } } })
  sub.height = 20
  pintarFila(sub, C.oscuro)
  sub.getCell(1).alignment = { vertical: 'middle', indent: 1 }
  derecha(sub, [7])
  if (tieneLogo) {
    const ext = empresa.logo.includes('image/png') ? 'png' : 'jpeg'
    const img = wb.addImage({ base64: empresa.logo, extension: ext })
    ws.addImage(img, { tl: { col: 5.2, row: 0.15 }, ext: { width: 150, height: 44 }, editAs: 'oneCell' })
  }
  espacio(10)
  const dato = (label, valor) => {
    const r = nueva([label, valor])
    r.getCell(1).font = { name: FUENTE, size: 10, bold: true, color: { argb: C.gris } }
    ws.mergeCells(fila, 2, fila, 7)
    r.getCell(2).alignment = { wrapText: true, vertical: 'top' }
  }
  dato('Máquina', maq.nombre)
  dato('Categoría', maq.categoria || '—')
  if (maq.notas) dato('Notas', maq.notas)

  // ── Bloques reutilizables ──
  const seccion = (texto) => {
    espacio(14)
    const r = nueva([texto], { font: { bold: true, size: 11, color: { argb: C.seccionTx } } })
    r.height = 22
    ws.mergeCells(fila, 1, fila, 7)
    pintarFila(r, C.seccion)
    r.getCell(1).alignment = { vertical: 'middle', indent: 1 }
    r.getCell(1).border = { left: borde('thick', C.seccionTx) }
  }
  const cabecera = (valores) => {
    const r = nueva(valores, { font: { bold: true, size: 9, color: { argb: C.gris } } })
    r.height = 18
    pintarFila(r, C.cabecera)
    lineaAbajo(r, 'thin', 'FFD1D5DB')
    derecha(r, [4, 6, 7])
  }
  const item = (valores, formatos) => {
    const r = nueva(valores)
    fmtCol(r, formatos)
    lineaAbajo(r)
    derecha(r, [4, 6, 7])
    return r
  }
  // Fila de total: la etiqueta va en la columna C (subtotales) o en la A (costo total)
  const totalFila = (label, valor, colLabel = 3) => {
    const vals = ['', '', '', '', '', '', valor]
    vals[colLabel - 1] = label
    const r = nueva(vals, { font: { bold: true } })
    pintarFila(r, C.total)
    for (let i = 1; i <= 7; i++) r.getCell(i).border = { top: borde('thin', 'FF9CA3AF') }
    r.getCell(7).numFmt = PESOS
    derecha(r, colLabel === 3 ? [3, 7] : [7])
    if (colLabel === 1) r.getCell(1).alignment = { indent: 1 }
    return r.number
  }
  const suma = (desde, hasta, resultado) => hasta >= desde ? ref(`SUM(G${desde}:G${hasta})`, resultado) : resultado

  // ── Materiales ──
  seccion('MATERIALES')
  cabecera(['Código interno', 'Código sistema', 'Artículo', 'Cantidad', 'Unidad', 'Precio unit.', 'Subtotal'])
  const iniMat = fila + 1
  for (const comp of (maq.componentes || [])) {
    const a = comp.articulo || {}
    const precio = Number(a.precio) || 0
    const cant   = Number(comp.cantidad) || 0
    const r = item([a.codigo || '', a.codigoSistema || '', a.nombre || '(artículo borrado)', cant, a.unidad || '', precio, null],
      { 4: NUM, 6: PESOS, 7: PESOS })
    r.getCell(7).value = ref(`D${fila}*F${fila}`, precio * cant)
    r.getCell(1).font = r.getCell(2).font = { name: FUENTE, size: 9, color: { argb: C.gris } }
  }
  const filaTotMat = totalFila('Total materiales', suma(iniMat, fila, c.materiales))

  // ── Mano de obra ──
  let filaTotMO = null
  const recursos = (maq.recursosHora || []).filter(r => Number(r.horas) > 0)
  if (recursos.length) {
    seccion('MANO DE OBRA')
    cabecera(['Recurso', '', '', 'Horas', '', 'Tarifa / hora', 'Subtotal'])
    const ini = fila + 1
    for (const rec of recursos) {
      const h = Number(rec.horas) || 0, t = Number(rec.tarifa) || 0
      const r = item([rec.nombre, '', '', h, 'h', t, null], { 4: NUM, 6: PESOS, 7: PESOS })
      r.getCell(7).value = ref(`D${fila}*F${fila}`, h * t)
    }
    filaTotMO = totalFila('Total mano de obra', suma(ini, fila, c.manoObra))
  }

  // ── Otros costos ──
  const filasOtros = {}
  if (c.consumibles > 0 || c.placas > 0 || c.pintura > 0) {
    seccion('OTROS COSTOS')
    cabecera(['Concepto', '', '', 'Cantidad', 'Unidad', 'Precio unit.', 'Subtotal'])
    if (c.consumibles > 0) filasOtros.consumibles = item(['Consumibles', '', '', '', '', '', c.consumibles], { 7: PESOS }).number
    if (c.placas > 0) {
      const kg = Number(maq.placaKg) || 0, p = Number(maq.placaKgPrice) || 0
      const r = item(['Placas de corte', '', '', kg, 'kg', p, null], { 4: NUM, 6: PESOS, 7: PESOS })
      r.getCell(7).value = ref(`D${fila}*F${fila}`, c.placas)
      filasOtros.placas = r.number
    }
    if (c.pintura > 0) {
      const r1 = item(['Pintura — primer', '', '', pint.primer, 'L', '', pint.costoPrimer], { 4: NUM, 7: PESOS })
      const r2 = item(['Pintura — PU mezclado', '', '', pint.puMezcla, 'L', '', pint.costoPU], { 4: NUM, 7: PESOS })
      filasOtros.pintura = [r1.number, r2.number]
      const nota = nueva([`${fmtN(pint.m2)} m² a pintar · PU: ${fmtL(pint.pu)} pintura + ${fmtL(pint.endurecedor)} endurecedor + ${fmtL(pint.diluyente)} diluyente`],
        { font: { italic: true, size: 9, color: { argb: C.gris } } })
      ws.mergeCells(fila, 1, fila, 7)
      nota.getCell(1).alignment = { indent: 1 }
    }
  }

  // ── Resumen (con fórmulas, para que se pueda tocar un % y se recalcule) ──
  seccion('RESUMEN DE COSTOS')
  const rubro = (label, valor, pct) => {
    const r = item([label, '', '', pct ?? '', '', '', valor], { 4: PCT, 7: PESOS })
    if (pct !== undefined) r.getCell(4).font = { name: FUENTE, size: 9, color: { argb: C.gris } }
    return r.number
  }
  const filasBase = [rubro('Materiales', ref(`G${filaTotMat}`, c.materiales))]
  if (filaTotMO)              filasBase.push(rubro('Mano de obra', ref(`G${filaTotMO}`, c.manoObra)))
  if (filasOtros.consumibles) filasBase.push(rubro('Consumibles', ref(`G${filasOtros.consumibles}`, c.consumibles)))
  if (filasOtros.placas)      filasBase.push(rubro('Placas de corte', ref(`G${filasOtros.placas}`, c.placas)))
  if (filasOtros.pintura)     filasBase.push(rubro('Pintura', ref(`G${filasOtros.pintura[0]}+G${filasOtros.pintura[1]}`, c.pintura)))
  const base = filasBase.map(n => `G${n}`).join('+')
  // fila + 1 = la fila que se está por crear (donde queda el % de ese rubro)
  const filaFlete = c.flete > 0 ? rubro('Flete', ref(`(${base})*D${fila + 1}/100`, c.flete), Number(maq.pctFlete) || 0) : null
  const subtotal  = filaFlete ? `(${base}+G${filaFlete})` : `(${base})`
  const filasRecargo = []
  if (c.impuestos > 0) filasRecargo.push(rubro('Impuestos', ref(`${subtotal}*D${fila + 1}/100`, c.impuestos), Number(maq.pctImpuestos) || 0))
  if (c.garantia > 0)  filasRecargo.push(rubro('Garantía',  ref(`${subtotal}*D${fila + 1}/100`, c.garantia),  Number(maq.pctGarantia)  || 0))
  const totalFormula = [base, filaFlete && `G${filaFlete}`, ...filasRecargo.map(n => `G${n}`)].filter(Boolean).join('+')
  const filaCosto  = totalFila('COSTO TOTAL', ref(totalFormula, c.total), 1)
  const filaMargen = rubro('Margen', ref(`G${filaCosto}*D${fila + 1}/100`, venta - c.total), Number(maq.margen) || 0)

  const filaVenta = nueva(['PRECIO DE VENTA', '', '', '', '', '', ref(`G${filaCosto}+G${filaMargen}`, venta)],
    { font: { bold: true, size: 13, color: { argb: C.verdeTx } } })
  filaVenta.height = 26
  pintarFila(filaVenta, C.verde)
  filaVenta.getCell(7).numFmt = PESOS
  for (let i = 1; i <= 7; i++) {
    filaVenta.getCell(i).alignment = i === 7 ? { vertical: 'middle', horizontal: 'right' } : { vertical: 'middle', indent: i === 1 ? 1 : 0 }
    filaVenta.getCell(i).border = { top: borde('medium', C.verdeTx), bottom: borde('medium', C.verdeTx) }
  }

  // ── Formas de pago ──
  const pagos = {
    efectivo:      maq.pagos?.efectivo      ?? cfg.pagos?.efectivo      ?? 0,
    transferencia: maq.pagos?.transferencia ?? cfg.pagos?.transferencia ?? 0,
    tarjeta:       maq.pagos?.tarjeta       ?? cfg.pagos?.tarjeta       ?? 0,
  }
  seccion('PRECIO FINAL POR FORMA DE PAGO')
  cabecera(['Forma de pago', '', '', 'Recargo', '', '', 'Precio final'])
  for (const [key, label] of [['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['tarjeta', 'Tarjeta']]) {
    const pct = Number(pagos[key]) || 0
    const r = item([label, '', '', pct, '', '', null], { 4: PCT, 7: PESOS })
    r.getCell(7).value = ref(`G${filaVenta.number}*(1+D${fila}/100)`, venta * (1 + pct / 100))
    r.getCell(7).font = { name: FUENTE, size: 11, bold: true, color: { argb: C.texto } }
    r.height = 20
    r.getCell(1).alignment = { vertical: 'middle' }
  }

  espacio(14)
  const pie = nueva([`Generado por el cotizador el ${fecha}. Los precios surgen de los valores cargados en el sistema a esa fecha.`],
    { font: { italic: true, size: 8, color: { argb: C.gris } } })
  ws.mergeCells(fila, 1, fila, 7)
  pie.getCell(1).alignment = { indent: 1 }

  // ── Descargar ──
  const buffer = await wb.xlsx.writeBuffer()
  const nombreArchivo = `Detalle ${maq.nombre}`.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80) + '.xlsx'
  if (typeof document === 'undefined') return { buffer, nombreArchivo }   // fuera del navegador (pruebas)
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombreArchivo
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const fmtN = (n) => (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })
const fmtL = (n) => `${fmtN(n)} L`
