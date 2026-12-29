const TIPOS_SERVICIO = [
  ['confeccion_completa', 'Confección completa'],
  ['armado', 'Armado'],
  ['otro', 'Otro'],
]

const clp = (valor) =>
  new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(valor)

const fecha = (valor) => {
  if (!valor) return '—'
  const [anio, mes, dia] = valor.slice(0, 10).split('-')
  return `${dia}/${mes}/${anio}`
}

export async function descargarFichaPedidoPdf(pedido) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])

  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const margen = 16
  const ancho = pdf.internal.pageSize.getWidth()
  const tipoServicio = pedido.tipo_servicio ?? 'confeccion_completa'

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(18)
  pdf.text('FICHA DE SERVICIO', margen, 20)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10)
  pdf.text(`Pedido N° ${pedido.id_pedido}`, ancho - margen, 20, { align: 'right' })
  pdf.setDrawColor(35, 83, 74)
  pdf.setLineWidth(0.7)
  pdf.line(margen, 25, ancho - margen, 25)

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(10)
  pdf.text('Cliente', margen, 34)
  pdf.setFont('helvetica', 'normal')
  pdf.text(pedido.cliente?.nom_cli ?? '—', margen + 25, 34)
  pdf.setFont('helvetica', 'bold')
  pdf.text('Fecha comienzo', margen, 42)
  pdf.setFont('helvetica', 'normal')
  pdf.text(fecha(pedido.fec_ini), margen + 31, 42)
  pdf.setFont('helvetica', 'bold')
  pdf.text('Fecha entrega', margen + 92, 42)
  pdf.setFont('helvetica', 'normal')
  pdf.text(fecha(pedido.fec_ter), margen + 126, 42)

  pdf.setFont('helvetica', 'bold')
  pdf.text('Tipo de servicio', margen, 53)
  pdf.setFont('helvetica', 'normal')
  const servicioX = margen + 37
  const posicionesServicio = [servicioX, servicioX + 49, servicioX + 91]
  TIPOS_SERVICIO.forEach(([valor, etiqueta], indice) => {
    const x = posicionesServicio[indice]
    pdf.rect(x, 49.5, 4, 4)
    if (tipoServicio === valor) pdf.text('X', x + 0.7, 53)
    pdf.text(etiqueta, x + 6, 53)
  })

  pdf.setFont('helvetica', 'bold')
  pdf.text('Abono', margen, 63)
  pdf.setFont('helvetica', 'normal')
  pdf.text(clp(Number(pedido.abono || 0)), margen + 25, 63)

  const mostrarObservaciones = (pedido.detalle_pedido ?? []).some((detalle) => detalle.obs_detalle?.trim())
  const filas = []
  for (const detalle of pedido.detalle_pedido ?? []) {
    const fichas = [...(detalle.ficha_prenda ?? [])].sort((a, b) => a.unidad - b.unidad)
    if (fichas.length) {
      fichas.forEach((ficha) => filas.push([
        detalle.tipo_prenda ?? '—',
        detalle.talla ?? '—',
        ...(mostrarObservaciones ? [detalle.obs_detalle?.trim() || '—'] : []),
        ficha.codigo ?? '—',
        clp(Number(detalle.precio || 0)),
      ]))
    } else {
      for (let copia = 0; copia < Number(detalle.cant_prendas || 1); copia += 1) {
        filas.push([
          detalle.tipo_prenda ?? '—',
          detalle.talla ?? '—',
          ...(mostrarObservaciones ? [detalle.obs_detalle?.trim() || '—'] : []),
          '—',
          clp(Number(detalle.precio || 0)),
        ])
      }
    }
  }

  const columnas = tipoServicio === 'otro'
    ? ['Prenda o actividad', ...(mostrarObservaciones ? ['Observaciones'] : []), 'Código', 'Coste']
    : ['Prenda', 'Talla', ...(mostrarObservaciones ? ['Observaciones'] : []), 'Código', 'Coste']
  const filasTabla = tipoServicio === 'otro'
    ? filas.map((fila) => mostrarObservaciones
      ? [fila[0], fila[2], fila[3], fila[4]]
      : [fila[0], fila[2], fila[3]])
    : filas

  autoTable(pdf, {
    startY: 72,
    head: [columnas],
    body: filasTabla,
    margin: { left: margen, right: margen },
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 3, textColor: [35, 35, 35] },
    headStyles: { fillColor: [35, 83, 74], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 247, 245] },
  })

  const subtotal = (pedido.detalle_pedido ?? []).reduce(
    (total, detalle) => total + Number(detalle.precio || 0) * Number(detalle.cant_prendas || 0) +
      (detalle.ficha_prenda ?? []).reduce((extras, ficha) => extras + (ficha.ficha_extra ?? []).reduce(
        (sum, extra) => sum + Number(extra.coste || 0),
        0,
      ), 0),
    0,
  )
  const abono = Number(pedido.abono || 0)
  const tieneAbono = abono > 0
  const totalConAbono = Math.max(0, subtotal - abono)
  const yTotal = (pdf.lastAutoTable?.finalY ?? 72) + 10
  const requierePaginaNueva = yTotal > pdf.internal.pageSize.getHeight() - (tieneAbono ? 28 : 20)
  if (requierePaginaNueva) pdf.addPage()
  const yFinal = requierePaginaNueva ? 24 : yTotal

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(10)
  if (tieneAbono) {
    pdf.text('COSTE TOTAL CON ABONO', ancho - margen - 75, yFinal)
    pdf.text(clp(totalConAbono), ancho - margen, yFinal, { align: 'right' })
    pdf.text('COSTE TOTAL SIN ABONO', ancho - margen - 75, yFinal + 7)
    pdf.text(clp(subtotal), ancho - margen, yFinal + 7, { align: 'right' })
  } else {
    pdf.text('COSTE TOTAL', ancho - margen - 75, yFinal)
    pdf.text(clp(subtotal), ancho - margen, yFinal, { align: 'right' })
  }
  pdf.save(`ficha-pedido-${pedido.id_pedido}.pdf`)
}