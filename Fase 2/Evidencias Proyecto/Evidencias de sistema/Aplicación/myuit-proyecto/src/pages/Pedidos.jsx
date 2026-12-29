import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { ESTADOS_PEDIDO } from '../lib/pedidoConstants'
import {
  MAX_DIGITOS_PRECIO,
  construirCelular,
  limpiarPrecio,
  soloErrores,
  validarCantidad,
  validarCelular,
  validarCorreo,
  validarPrecio,
  validarTexto,
} from '../lib/validators'
import { IconEye, IconPencil, IconTicket, IconTrash } from '../components/Icons'
import FieldError from '../components/FieldError'
import TelefonoInput from '../components/TelefonoInput'
import { useValidacion } from '../hooks/useValidacion'
import { useAuth } from '../hooks/useAuth'
import { ROLES } from '../lib/roles'
import iconoTaller from '../assets/icono.png'

const ROLES_SOLO_PROPIOS = [ROLES.CORTADORA, ROLES.OPERARIA, ROLES.TRABAJADOR]
const TIPOS_SERVICIO = [
  { value: 'confeccion_completa', label: 'Confección completa' },
  { value: 'armado', label: 'Armado' },
  { value: 'otro', label: 'Otro' },
]

const emptyDetalle = () => ({
  tipo_prenda: '',
  talla: '',
  precio: '',
  cant_prendas: 1,
  obs_detalle: '',
})

const emptyForm = () => ({
  clienteMode: 'existing',
  id_cli: '',
  nuevoCliente: { nom_cli: '', num_cli: '', correo_cli: '' },
  fec_ini: '',
  fec_ter: '',
  estado_pedido: ESTADOS_PEDIDO[0],
  tipo_servicio: TIPOS_SERVICIO[0].value,
  abono: '',
  detalles: [emptyDetalle()],
})

const formatPrecio = (valor) =>
  new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(valor)

const totalDetalles = (detalles) => detalles.reduce(
  (total, detalle) => total + Number(detalle.precio || 0) * Number(detalle.cant_prendas || 0),
  0,
)

const totalExtrasPedido = (pedido) => (pedido?.detalle_pedido ?? []).reduce(
  (total, detalle) => total + (detalle.ficha_prenda ?? []).reduce(
    (subtotal, ficha) => subtotal + (ficha.ficha_extra ?? []).reduce((sum, extra) => sum + Number(extra.coste || 0), 0),
    0,
  ),
  0,
)

const totalPedido = (pedido) => Math.max(
  0,
  totalDetalles(pedido.detalle_pedido ?? []) + totalExtrasPedido(pedido) - Number(pedido.abono || 0),
)

export default function Pedidos() {
  const { usuario, role } = useAuth()
  const soloPropios = ROLES_SOLO_PROPIOS.includes(role)

  const [pedidos, setPedidos] = useState([])
  const [clientes, setClientes] = useState([])
  const [categoriasPrecio, setCategoriasPrecio] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [modo, setModo] = useState(null) // 'crear' | 'editar' | 'ver' | 'eliminar' | null
  const [pedidoActivo, setPedidoActivo] = useState(null)
  const [fichasCreadas, setFichasCreadas] = useState(null)
  const [exportError, setExportError] = useState(null)
  const [exportandoId, setExportandoId] = useState(null)
  const [form, setForm] = useState(emptyForm())
  const [formError, setFormError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // Clientes ordenados por cantidad de pedidos (el más frecuente primero).
  const clientesOrdenados = useMemo(() => {
    const conteo = new Map()
    pedidos.forEach((p) => {
      if (p.cliente?.id_cli) conteo.set(p.cliente.id_cli, (conteo.get(p.cliente.id_cli) ?? 0) + 1)
    })
    return [...clientes].sort((a, b) => {
      const diff = (conteo.get(b.id_cli) ?? 0) - (conteo.get(a.id_cli) ?? 0)
      return diff !== 0 ? diff : a.nom_cli.localeCompare(b.nom_cli)
    })
  }, [clientes, pedidos])

  const fetchPedidoIdsAsignados = async () => {
    if (!usuario?.id_usu) return []

    const { data, error } = await supabase
      .from('trabajo')
      .select('detalle:id_detalle ( id_pedido )')
      .eq('id_usu', usuario.id_usu)

    if (error) {
      setLoadError(error.message)
      return []
    }

    const ids = new Set()
    data?.forEach((t) => {
      if (t.detalle?.id_pedido) ids.add(t.detalle.id_pedido)
    })
    return [...ids]
  }

  const fetchPedidos = async () => {
    let query = supabase
      .from('pedido')
      .select(
        'id_pedido, fec_ini, fec_ter, estado_pedido, tipo_servicio, abono, created_at, cliente:id_cli ( id_cli, nom_cli, num_cli, correo_cli ), detalle_pedido ( id_detalle, tipo_prenda, talla, precio, cant_prendas, obs_detalle, ficha_prenda ( id_ficha, codigo, unidad, estado, ficha_extra ( coste ) ) )',
      )
      .order('created_at', { ascending: false })

    if (soloPropios) {
      const idsAsignados = await fetchPedidoIdsAsignados()
      if (idsAsignados.length === 0) {
        setLoadError(null)
        setPedidos([])
        return
      }
      query = query.in('id_pedido', idsAsignados)
    }

    const { data, error } = await query

    if (error) {
      setLoadError(error.message)
    } else {
      setLoadError(null)
      setPedidos(data)
    }
  }

  const fetchClientes = async () => {
    const { data, error } = await supabase
      .from('cliente')
      .select('id_cli, nom_cli, num_cli, correo_cli')
      .order('nom_cli')

    if (!error) setClientes(data)
  }

  const fetchCategoriasPrecio = async () => {
    const { data, error } = await supabase
      .from('precio_prenda')
      .select('talla, precio, categoria_prenda ( nombre )')
      .order('id_precio', { ascending: true })

    if (error) return

    const grupos = []
    data?.forEach((fila) => {
      const nombre = fila.categoria_prenda?.nombre
      if (!nombre) return
      const grupo = grupos.find((g) => g.nombre === nombre)
      const talla = { talla: fila.talla, precio: fila.precio }
      if (grupo) {
        if (!grupo.tallas.some((t) => t.talla === fila.talla)) grupo.tallas.push(talla)
      } else {
        grupos.push({ nombre, tallas: [talla] })
      }
    })
    setCategoriasPrecio(grupos)
  }

  const getTallasDisponibles = (tipoPrenda) =>
    categoriasPrecio.find((c) => c.nombre === tipoPrenda)?.tallas.map((t) => t.talla) ?? []

  const getPrecioBase = (tipoPrenda, talla) => {
    const categoria = categoriasPrecio.find((c) => c.nombre === tipoPrenda)
    return categoria?.tallas.find((t) => t.talla === talla)?.precio ?? null
  }

  useEffect(() => {
    // Carga inicial de datos: el setState ocurre dentro de fetchPedidos/fetchClientes/fetchUsuarios
    // después del await a Supabase, no de forma síncrona.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    Promise.all([fetchPedidos(), fetchClientes(), fetchCategoriasPrecio()]).then(() =>
      setLoading(false),
    )
  }, [])

  const handleDetalleChange = (index, field, value) => {
    tocar(`detalles.${index}.${field}`)
    setForm((prev) => {
      const detalles = [...prev.detalles]
      detalles[index] = { ...detalles[index], [field]: value }
      return { ...prev, detalles }
    })
  }

  const handleTipoPrendaChange = (index, tipoPrenda) => {
    tocar(`detalles.${index}.tipo_prenda`)
    setForm((prev) => {
      const detalles = [...prev.detalles]
      const anterior = detalles[index]
      // Solo autocompletamos talla/precio cuando el texto coincide exactamente con
      // una categoría existente (elegida de la lista); si es un tipo nuevo escrito a
      // mano (ej: "Mochila"), dejamos que la persona ingrese talla y precio libremente.
      const coincideCategoria = categoriasPrecio.some((c) => c.nombre === tipoPrenda)
      const talla = coincideCategoria ? (getTallasDisponibles(tipoPrenda)[0] ?? '') : anterior.talla
      const precioBase = coincideCategoria ? getPrecioBase(tipoPrenda, talla) : null
      detalles[index] = {
        ...anterior,
        tipo_prenda: tipoPrenda,
        talla,
        precio: precioBase !== null ? String(precioBase) : anterior.precio,
      }
      return { ...prev, detalles }
    })
  }

  const handleTipoServicioChange = (tipoServicio) => {
    setForm((prev) => ({
      ...prev,
      tipo_servicio: tipoServicio,
      detalles: tipoServicio === 'otro'
        ? prev.detalles.map((detalle) => ({ ...detalle, talla: '' }))
        : prev.detalles,
    }))
  }

  const handleTallaChange = (index, talla) => {
    tocar(`detalles.${index}.talla`)
    setForm((prev) => {
      const detalles = [...prev.detalles]
      const precioBase = getPrecioBase(detalles[index].tipo_prenda, talla)
      detalles[index] = {
        ...detalles[index],
        talla,
        precio: precioBase !== null ? String(precioBase) : detalles[index].precio,
      }
      return { ...prev, detalles }
    })
  }

  const addDetalle = () => {
    setForm((prev) => ({ ...prev, detalles: [...prev.detalles, emptyDetalle()] }))
  }

  const removeDetalle = (index) => {
    setForm((prev) => ({
      ...prev,
      detalles: prev.detalles.filter((_, i) => i !== index),
    }))
  }

  const abrirCrear = () => {
    if (soloPropios) return
    setFichasCreadas(null)
    setForm(emptyForm())
    setFormError(null)
    reiniciar()
    setPedidoActivo(null)
    setModo('crear')
  }

  const abrirVer = (pedido) => {
    setPedidoActivo(pedido)
    setModo('ver')
  }

  const abrirEditar = (pedido) => {
    if (soloPropios) return
    setForm({
      clienteMode: 'existing',
      id_cli: pedido.cliente?.id_cli ? String(pedido.cliente.id_cli) : '',
      nuevoCliente: { nom_cli: '', num_cli: '', correo_cli: '' },
      fec_ini: pedido.fec_ini ?? '',
      fec_ter: pedido.fec_ter ?? '',
      estado_pedido: ESTADOS_PEDIDO.includes(pedido.estado_pedido) ? pedido.estado_pedido : ESTADOS_PEDIDO[0],
      tipo_servicio: TIPOS_SERVICIO.some((tipo) => tipo.value === pedido.tipo_servicio)
        ? pedido.tipo_servicio
        : TIPOS_SERVICIO[0].value,
      abono: pedido.abono != null ? String(pedido.abono) : '',
      detalles: pedido.detalle_pedido?.length
        ? pedido.detalle_pedido.map((d) => ({
              id_detalle: d.id_detalle,
              tipo_prenda: d.tipo_prenda,
              talla: d.talla ?? '',
              precio: d.precio != null ? String(d.precio) : '',
              cant_prendas: d.cant_prendas,
              obs_detalle: d.obs_detalle ?? '',
            }))
        : [emptyDetalle()],
    })
    setFormError(null)
    reiniciar()
    setPedidoActivo(pedido)
    setModo('editar')
  }

  const abrirEliminar = (pedido) => {
    if (soloPropios) return
    setPedidoActivo(pedido)
    setDeleteError(null)
    setModo('eliminar')
  }

  const cerrarModal = () => {
    setModo(null)
    setPedidoActivo(null)
    setForm(emptyForm())
    setFormError(null)
    setDeleteError(null)
  }

  const cerrarResultadoFichas = () => setFichasCreadas(null)

  const validarPedido = (valores) => {
    const errores = {}

    if (valores.clienteMode === 'existing') {
      if (!valores.id_cli) errores.id_cli = 'Selecciona un cliente.'
    } else {
      const { nom_cli, num_cli, correo_cli } = valores.nuevoCliente
      errores.nom_cli = validarTexto(nom_cli, 'el nombre del cliente')
      errores.num_cli = validarCelular(num_cli)
      errores.correo_cli = validarCorreo(correo_cli, { obligatorio: false })
    }

    if (!valores.fec_ini) errores.fec_ini = 'Falta la fecha de inicio.'
    if (!valores.fec_ter) {
      errores.fec_ter = 'Falta la fecha de término.'
    } else if (valores.fec_ini && valores.fec_ter < valores.fec_ini) {
      errores.fec_ter = 'La fecha de término no puede ser anterior a la fecha de inicio.'
    }

    if (valores.abono !== '' && (!Number.isFinite(Number(valores.abono)) || Number(valores.abono) < 0)) {
      errores.abono = 'Ingresa un abono válido.'
    }

    if (!ESTADOS_PEDIDO.includes(valores.estado_pedido)) {
      errores.estado_pedido = 'Selecciona un estado válido de la lista.'
    }
    if (!TIPOS_SERVICIO.some((tipo) => tipo.value === valores.tipo_servicio)) {
      errores.tipo_servicio = 'Selecciona un tipo de servicio válido.'
    }

    valores.detalles.forEach((detalle, index) => {
      const campo = (nombre) => `detalles.${index}.${nombre}`
      if (!detalle.tipo_prenda.trim()) errores[campo('tipo_prenda')] = 'Indica la prenda o actividad.'
      // La talla es obligatoria solo cuando el tipo de prenda es uno existente (elegido
      // de la lista); si la prenda fue escrita a mano (no existe en Precios), la talla
      // queda opcional porque esa prenda no tiene tallas predefinidas.
      const coincideCategoria = categoriasPrecio.some((c) => c.nombre === detalle.tipo_prenda)
      if (valores.tipo_servicio !== 'otro' && coincideCategoria && !detalle.talla.trim()) {
        errores[campo('talla')] = 'Indica la talla.'
      }
      errores[campo('cant_prendas')] = validarCantidad(detalle.cant_prendas)
      errores[campo('precio')] = validarPrecio(detalle.precio)
    })

    return soloErrores(errores)
  }

  const { errorDe, tocar, validarEnvio, reiniciar } = useValidacion(validarPedido, form)

  const cambiarNuevoCliente = (campo, valor) => {
    setForm((prev) => ({ ...prev, nuevoCliente: { ...prev.nuevoCliente, [campo]: valor } }))
    tocar(campo)
  }

  const guardarDetallesEdicion = async (id_pedido) => {
    const originalIds = pedidoActivo.detalle_pedido?.map((d) => d.id_detalle) ?? []
    const currentIds = form.detalles.filter((d) => d.id_detalle).map((d) => d.id_detalle)
    const idsToDelete = originalIds.filter((id) => !currentIds.includes(id))

    if (idsToDelete.length > 0) {
      const { error } = await supabase.from('detalle_pedido').delete().in('id_detalle', idsToDelete)
      if (error) throw error
    }

    const toUpdate = form.detalles.filter((d) => d.id_detalle)
    for (const detalle of toUpdate) {
      const { error } = await supabase
        .from('detalle_pedido')
        .update({
          tipo_prenda: detalle.tipo_prenda,
          talla: detalle.talla || null,
          precio: detalle.precio !== '' ? Number(detalle.precio) : null,
          cant_prendas: Number(detalle.cant_prendas) || 0,
          obs_detalle: detalle.obs_detalle || null,
        })
        .eq('id_detalle', detalle.id_detalle)
      if (error) throw error

    }

    const toInsert = form.detalles.filter((d) => !d.id_detalle)
    if (toInsert.length > 0) {
      const { data: nuevosDetalles, error } = await supabase
        .from('detalle_pedido')
        .insert(
          toInsert.map((detalle) => ({
            id_pedido,
            tipo_prenda: detalle.tipo_prenda,
            talla: detalle.talla || null,
            precio: detalle.precio !== '' ? Number(detalle.precio) : null,
            cant_prendas: Number(detalle.cant_prendas) || 0,
            obs_detalle: detalle.obs_detalle || null,
          })),
        )
        .select('id_detalle')
      if (error) throw error

      const { error: fichasError } = await supabase.rpc('crear_fichas_detalles', {
        p_configuracion: nuevosDetalles.map((nuevo) => ({
          id_detalle: nuevo.id_detalle,
          pasos: [],
        })),
      })
      if (fichasError) throw fichasError
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError(null)

    if (!validarEnvio()) {
      setFormError('Revisa los campos marcados en rojo.')
      return
    }

    setSubmitting(true)
    try {
      if (modo === 'editar' && pedidoActivo) {
        const pedidoPayload = {
          id_cli: Number(form.id_cli),
          fec_ini: form.fec_ini || null,
          fec_ter: form.fec_ter || null,
          estado_pedido: form.estado_pedido,
          tipo_servicio: form.tipo_servicio,
          abono: form.abono !== '' ? Number(form.abono) : null,
        }
        const { error: pedidoError } = await supabase
          .from('pedido')
          .update(pedidoPayload)
          .eq('id_pedido', pedidoActivo.id_pedido)
        if (pedidoError) throw pedidoError

        await guardarDetallesEdicion(pedidoActivo.id_pedido)
      } else {
        const { data: idPedidoCreado, error: pedidoError } = await supabase.rpc('crear_pedido_con_fichas', {
          p_id_cli: form.clienteMode === 'existing' ? Number(form.id_cli) : null,
          p_nuevo_cliente:
            form.clienteMode === 'new'
              ? {
                  nom_cli: form.nuevoCliente.nom_cli.trim(),
                  num_cli: construirCelular(form.nuevoCliente.num_cli),
                  correo_cli: form.nuevoCliente.correo_cli.trim() || null,
                }
              : null,
          p_fec_ini: form.fec_ini || null,
          p_fec_ter: form.fec_ter || null,
          p_estado_pedido: form.estado_pedido,
          p_abono: form.abono !== '' ? Number(form.abono) : null,
          p_tipo_servicio: form.tipo_servicio,
          p_detalles: form.detalles.map((detalle) => ({
            tipo_prenda: detalle.tipo_prenda.trim(),
            talla: form.tipo_servicio === 'otro' ? null : detalle.talla || null,
            precio: detalle.precio !== '' ? Number(detalle.precio) : null,
            cant_prendas: Number(detalle.cant_prendas),
            obs_detalle: detalle.obs_detalle || null,
          })),
        })
        if (pedidoError) throw pedidoError

        const { data: fichas, error: fichasError } = await supabase
          .from('ficha_prenda')
          .select('codigo, unidad, id_detalle, tipo_prenda, talla, estado')
          .eq('id_pedido', idPedidoCreado)
          .order('id_detalle')
          .order('unidad')
        if (fichasError) {
          setFichasCreadas({ idPedido: idPedidoCreado, error: fichasError.message, items: [] })
        } else {
          setFichasCreadas({ idPedido: idPedidoCreado, error: null, items: fichas ?? [] })
        }
      }

      cerrarModal()
      await Promise.all([fetchPedidos(), fetchClientes()])
    } catch (err) {
      setFormError(err.message ?? 'No se pudo guardar el pedido.')
    } finally {
      setSubmitting(false)
    }
  }

  const confirmarEliminar = async () => {
    if (!pedidoActivo || soloPropios) return

    setDeleting(true)
    setDeleteError(null)

    const { error: detalleError } = await supabase
      .from('detalle_pedido')
      .delete()
      .eq('id_pedido', pedidoActivo.id_pedido)

    if (detalleError) {
      setDeleteError(detalleError.message)
      setDeleting(false)
      return
    }

    const { error } = await supabase.from('pedido').delete().eq('id_pedido', pedidoActivo.id_pedido)
    setDeleting(false)

    if (error) {
      setDeleteError(error.message)
      return
    }
    setPedidos((prev) => prev.filter((p) => p.id_pedido !== pedidoActivo.id_pedido))
    cerrarModal()
  }

  const handleEstadoChange = async (id_pedido, estado_pedido) => {
    const { error } = await supabase.from('pedido').update({ estado_pedido }).eq('id_pedido', id_pedido)
    if (error) {
      setLoadError(error.message)
      return
    }
    setPedidos((prev) => prev.map((p) => (p.id_pedido === id_pedido ? { ...p, estado_pedido } : p)))
  }

  const exportarPedido = async (pedido) => {
    setExportError(null)
    setExportandoId(pedido.id_pedido)
    try {
      const { descargarFichaPedidoPdf } = await import('../lib/pedidoExport')
      await descargarFichaPedidoPdf(pedido)
    } catch (err) {
      setExportError(err.message ?? 'No se pudo exportar la ficha del pedido.')
    } finally {
      setExportandoId(null)
    }
  }

  return (
    <div className="pedidos-page">
      <div className="pedidos-header">
        <h1 className="page-title">
          Ingreso y Control de Pedidos
          <img src={iconoTaller} alt="" className="page-title-icon" />
        </h1>
        {!soloPropios && (
          <button type="button" onClick={abrirCrear}>
            Nuevo pedido
          </button>
        )}
      </div>

      {loading && <p>Cargando pedidos...</p>}
      {loadError && <p className="form-error">{loadError}</p>}
      {exportError && <p className="form-error" role="alert">{exportError}</p>}

      {!loading && !loadError && (
        <table className="pedidos-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Cliente</th>
              <th>Inicio</th>
              <th>Término</th>
              <th>Prendas</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {pedidos.map((pedido) => (
              <tr key={pedido.id_pedido}>
                <td data-label="#">{pedido.id_pedido}</td>
                <td data-label="Cliente">{pedido.cliente?.nom_cli ?? '—'}</td>
                <td data-label="Inicio">{pedido.fec_ini ?? '—'}</td>
                <td data-label="Término">{pedido.fec_ter ?? '—'}</td>
                <td data-label="Prendas">
                  {(pedido.detalle_pedido ?? []).reduce((total, detalle) => total + Number(detalle.cant_prendas || 0), 0)}
                </td>
                <td data-label="Estado">
                  <select
                    className="estado-select"
                    value={pedido.estado_pedido ?? ''}
                    onChange={(e) => handleEstadoChange(pedido.id_pedido, e.target.value)}
                  >
                    {!ESTADOS_PEDIDO.includes(pedido.estado_pedido) && (
                      <option value={pedido.estado_pedido ?? ''} disabled>
                        {pedido.estado_pedido || 'Sin estado'}
                      </option>
                    )}
                    {ESTADOS_PEDIDO.map((estado) => (
                      <option key={estado} value={estado}>
                        {estado}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="usuarios-actions" data-label="Acciones">
                  <button
                    type="button"
                    className="icon-btn icon-btn-export"
                    title="Exportar ficha técnica"
                    aria-label={`Exportar ficha técnica del pedido ${pedido.id_pedido}`}
                    disabled={exportandoId === pedido.id_pedido}
                    onClick={() => exportarPedido(pedido)}
                  >
                    <IconTicket />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Ver"
                    aria-label="Ver pedido"
                    onClick={() => abrirVer(pedido)}
                  >
                    <IconEye />
                  </button>
                  {!soloPropios && (
                    <>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Editar"
                        aria-label="Editar pedido"
                        onClick={() => abrirEditar(pedido)}
                      >
                        <IconPencil />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        title="Eliminar"
                        aria-label="Eliminar pedido"
                        onClick={() => abrirEliminar(pedido)}
                      >
                        <IconTrash />
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {pedidos.length === 0 && (
              <tr>
                <td colSpan={7} className="table-empty">Todavía no hay pedidos registrados.</td>
              </tr>
            )}
          </tbody>
        </table>
      )}

      {(modo === 'crear' || modo === 'editar') && (
        <div className="modal-overlay" onClick={cerrarModal}>
          <div className="modal-card modal-card-lg" onClick={(e) => e.stopPropagation()}>
            <h2>{modo === 'crear' ? 'Nuevo pedido' : 'Editar pedido'}</h2>
            <form className="pedido-form" onSubmit={handleSubmit} noValidate>
              <fieldset>
                <legend>Cliente</legend>
                <div className="cliente-mode-toggle">
                  <label className="radio-label">
                    <input
                      type="radio"
                      name="clienteMode"
                      checked={form.clienteMode === 'existing'}
                      onChange={() => setForm((prev) => ({ ...prev, clienteMode: 'existing' }))}
                    />
                    Cliente existente
                  </label>
                  <label className="radio-label">
                    <input
                      type="radio"
                      name="clienteMode"
                      checked={form.clienteMode === 'new'}
                      onChange={() => setForm((prev) => ({ ...prev, clienteMode: 'new' }))}
                    />
                    Cliente nuevo
                  </label>
                </div>

                {form.clienteMode === 'existing' ? (
                  <>
                    <select
                      value={form.id_cli}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, id_cli: e.target.value }))
                        tocar('id_cli')
                      }}
                      aria-invalid={Boolean(errorDe('id_cli'))}
                    >
                      <option value="">Selecciona un cliente</option>
                      {clientesOrdenados.map((c) => (
                        <option key={c.id_cli} value={c.id_cli}>
                          {c.nom_cli}
                        </option>
                      ))}
                    </select>
                    <FieldError mensaje={errorDe('id_cli')} />
                  </>
                ) : (
                  <div className="cliente-nuevo-fields">
                    <div>
                      <input
                        placeholder="Nombre"
                        value={form.nuevoCliente.nom_cli}
                        onChange={(e) => cambiarNuevoCliente('nom_cli', e.target.value)}
                        aria-invalid={Boolean(errorDe('nom_cli'))}
                      />
                      <FieldError mensaje={errorDe('nom_cli')} />
                    </div>
                    <div>
                      <TelefonoInput
                        value={form.nuevoCliente.num_cli}
                        onChange={(valor) => cambiarNuevoCliente('num_cli', valor)}
                        invalid={Boolean(errorDe('num_cli'))}
                      />
                      <FieldError mensaje={errorDe('num_cli')} />
                    </div>
                    <div>
                      <input
                        placeholder="Correo"
                        type="email"
                        value={form.nuevoCliente.correo_cli}
                        onChange={(e) => cambiarNuevoCliente('correo_cli', e.target.value)}
                        aria-invalid={Boolean(errorDe('correo_cli'))}
                      />
                      <FieldError mensaje={errorDe('correo_cli')} />
                    </div>
                  </div>
                )}
              </fieldset>

              <fieldset>
                <legend>Pedido</legend>
                <label>
                  Fecha inicio
                  <div className="date-field">
                    <input
                      type="date"
                      value={form.fec_ini}
                      max={form.fec_ter || undefined}
                      onChange={(e) => {
                        const fec_ini = e.target.value
                        setForm((prev) => ({
                          ...prev,
                          fec_ini,
                          fec_ter: prev.fec_ter && prev.fec_ter < fec_ini ? '' : prev.fec_ter,
                        }))
                        tocar('fec_ini')
                      }}
                      aria-invalid={Boolean(errorDe('fec_ini'))}
                    />
                    {form.fec_ini && (
                      <button
                        type="button"
                        className="date-clear-btn"
                        aria-label="Borrar fecha de inicio"
                        onClick={() => setForm((prev) => ({ ...prev, fec_ini: '' }))}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <FieldError mensaje={errorDe('fec_ini')} />
                </label>
                <label>
                  Fecha término
                  <div className="date-field">
                    <input
                      type="date"
                      value={form.fec_ter}
                      min={form.fec_ini || undefined}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, fec_ter: e.target.value }))
                        tocar('fec_ter')
                      }}
                      aria-invalid={Boolean(errorDe('fec_ter'))}
                    />
                    {form.fec_ter && (
                      <button
                        type="button"
                        className="date-clear-btn"
                        aria-label="Borrar fecha de término"
                        onClick={() => setForm((prev) => ({ ...prev, fec_ter: '' }))}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <FieldError mensaje={errorDe('fec_ter')} />
                </label>
                <label>
                  Estado
                  <select
                    className="estado-select"
                    value={form.estado_pedido}
                    onChange={(e) => setForm((prev) => ({ ...prev, estado_pedido: e.target.value }))}
                  >
                    {ESTADOS_PEDIDO.map((estado) => (
                      <option key={estado} value={estado}>
                        {estado}
                      </option>
                    ))}
                  </select>
                  <FieldError mensaje={errorDe('estado_pedido')} />
                </label>
                <label>
                  Tipo de servicio
                  <select
                    value={form.tipo_servicio}
                    onChange={(e) => handleTipoServicioChange(e.target.value)}
                    aria-invalid={Boolean(errorDe('tipo_servicio'))}
                  >
                    {TIPOS_SERVICIO.map((tipo) => (
                      <option key={tipo.value} value={tipo.value}>{tipo.label}</option>
                    ))}
                  </select>
                  <FieldError mensaje={errorDe('tipo_servicio')} />
                </label>
                <label>
                  Abono (CLP) <span className="campo-opcional">(opcional)</span>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    placeholder="Abono"
                    value={form.abono}
                    onChange={(e) => setForm((prev) => ({ ...prev, abono: e.target.value }))}
                    aria-invalid={Boolean(errorDe('abono'))}
                  />
                  <FieldError mensaje={errorDe('abono')} />
                </label>
                <label>
                  Coste total (CLP)
                  <input
                    type="text"
                    readOnly
                    value={formatPrecio(Math.max(0, totalDetalles(form.detalles) + totalExtrasPedido(pedidoActivo) - Number(form.abono || 0)))}
                    aria-label="Coste total de referencia, calculado descontando el abono"
                  />
                </label>
              </fieldset>

              <fieldset>
                <legend>{form.tipo_servicio === 'otro' ? 'Detalle de actividades' : 'Detalle de prendas'}</legend>
                <datalist id="datalist-tipos-prenda">
                  {categoriasPrecio.map((c) => (
                    <option key={c.nombre} value={c.nombre} />
                  ))}
                </datalist>
                {form.detalles.map((detalle, index) => (
                  <div className="detalle-item" key={detalle.id_detalle ?? index}>
                    <div className="detalle-row">
                      <div>
                        <input
                          list="datalist-tipos-prenda"
                          value={detalle.tipo_prenda}
                          onChange={(e) => handleTipoPrendaChange(index, e.target.value)}
                          placeholder={form.tipo_servicio === 'otro' ? 'Actividad o arreglo' : 'Tipo de prenda'}
                          aria-label={form.tipo_servicio === 'otro' ? 'Actividad o arreglo' : 'Tipo de prenda'}
                          aria-invalid={Boolean(errorDe(`detalles.${index}.tipo_prenda`))}
                        />
                        <FieldError mensaje={errorDe(`detalles.${index}.tipo_prenda`)} />
                      </div>
                      {form.tipo_servicio !== 'otro' && (
                        <div>
                          <input
                            list={`datalist-tallas-${index}`}
                            value={detalle.talla}
                            onChange={(e) => handleTallaChange(index, e.target.value)}
                            placeholder={categoriasPrecio.some((c) => c.nombre === detalle.tipo_prenda) ? 'Talla' : 'Talla (opcional)'}
                            aria-label="Talla"
                            aria-invalid={Boolean(errorDe(`detalles.${index}.talla`))}
                          />
                          <datalist id={`datalist-tallas-${index}`}>
                            {getTallasDisponibles(detalle.tipo_prenda).map((talla) => (
                              <option key={talla} value={talla} />
                            ))}
                          </datalist>
                          <FieldError mensaje={errorDe(`detalles.${index}.talla`)} />
                        </div>
                      )}
                      <div>
                        <input
                          inputMode="numeric"
                          placeholder="Cantidad de prendas (copias)"
                          aria-label="Cantidad de prendas (copias)"
                          value={detalle.cant_prendas}
                          onChange={(e) => handleDetalleChange(index, 'cant_prendas', e.target.value.replace(/\D/g, ''))}
                          aria-invalid={Boolean(errorDe(`detalles.${index}.cant_prendas`))}
                        />
                        <FieldError mensaje={errorDe(`detalles.${index}.cant_prendas`)} />
                        <small className="ficha-id-hint">Cada copia recibe su código individual</small>
                      </div>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => removeDetalle(index)}
                        disabled={form.detalles.length === 1}
                      >
                        Quitar
                      </button>
                    </div>
                    <label className="detalle-precio-label">
                      Coste individual (CLP)
                      <input
                        inputMode="numeric"
                        maxLength={MAX_DIGITOS_PRECIO}
                        placeholder="Coste por prenda"
                        value={detalle.precio}
                        onChange={(e) => handleDetalleChange(index, 'precio', limpiarPrecio(e.target.value))}
                        aria-invalid={Boolean(errorDe(`detalles.${index}.precio`))}
                      />
                      <FieldError mensaje={errorDe(`detalles.${index}.precio`)} />
                    </label>
                    <textarea
                      className="detalle-observaciones"
                      placeholder="Observaciones"
                      rows={2}
                      value={detalle.obs_detalle}
                      onChange={(e) => {
                        handleDetalleChange(index, 'obs_detalle', e.target.value)
                        e.target.style.height = 'auto'
                        e.target.style.height = `${e.target.scrollHeight}px`
                      }}
                    />
                  </div>
                ))}
                <button type="button" className="link-btn" onClick={addDetalle}>
                  + Agregar prenda
                </button>
              </fieldset>

              {formError && <p className="form-error">{formError}</p>}

              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={cerrarModal}>
                  Cancelar
                </button>
                <button type="submit" disabled={submitting}>
                  {submitting ? 'Guardando...' : 'Guardar pedido'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modo === 'ver' && pedidoActivo && (
        <div className="modal-overlay" onClick={cerrarModal}>
          <div className="modal-card modal-card-lg" onClick={(e) => e.stopPropagation()}>
            <h2>Detalle del pedido</h2>
            <div className="usuario-detalle">
              <div className="detalle-field">
                <span className="detalle-label">ID</span>
                <span className="detalle-value">{pedidoActivo.id_pedido}</span>
              </div>
              <div className="detalle-field">
                <span className="detalle-label">Cliente</span>
                <span className="detalle-value">
                  {pedidoActivo.cliente
                    ? `${pedidoActivo.cliente.nom_cli} (${pedidoActivo.cliente.num_cli})`
                    : '—'}
                </span>
              </div>
              <div className="detalle-field">
                <span className="detalle-label">Fecha inicio</span>
                <span className="detalle-value">{pedidoActivo.fec_ini ?? '—'}</span>
              </div>
              <div className="detalle-field">
                <span className="detalle-label">Fecha término</span>
                <span className="detalle-value">{pedidoActivo.fec_ter ?? '—'}</span>
              </div>
              <div className="detalle-field">
                <span className="detalle-label">Estado</span>
                <span className="detalle-value">{pedidoActivo.estado_pedido ?? '—'}</span>
              </div>
              <div className="detalle-field">
                <span className="detalle-label">Abono</span>
                <span className="detalle-value">
                  {pedidoActivo.abono != null ? formatPrecio(pedidoActivo.abono) : '—'}
                </span>
              </div>
              <div className="detalle-field">
                <span className="detalle-label">Tipo de servicio</span>
                <span className="detalle-value">
                  {TIPOS_SERVICIO.find((tipo) => tipo.value === pedidoActivo.tipo_servicio)?.label ?? 'Confección completa'}
                </span>
              </div>
              <div className="detalle-field">
                <span className="detalle-label">Coste total de referencia</span>
                <span className="detalle-value">{formatPrecio(totalPedido(pedidoActivo))}</span>
              </div>
              <div className="detalle-field">
                <span className="detalle-label">Prendas</span>
                <span className="detalle-value">
                  {pedidoActivo.detalle_pedido?.length ? (
                    <ul className="detalle-prendas-list">
                      {pedidoActivo.detalle_pedido.map((d) => {
                        const fichas = [...(d.ficha_prenda ?? [])].sort((a, b) => a.unidad - b.unidad)
                        return (
                          <li key={d.id_detalle}>
                            {d.cant_prendas}x {d.tipo_prenda}
                            {d.talla ? ` (Talla ${d.talla})` : ''}
                            {d.precio != null ? ` — ${formatPrecio(d.precio)}` : ''}
                            {d.obs_detalle ? ` — ${d.obs_detalle}` : ''}
                            <br />
                            <div className="pedido-fichas-list">
                              {fichas.map((ficha) => (
                                <span className="pedido-ficha-id" key={ficha.id_ficha}>
                                  <code>{ficha.codigo}</code>
                                  <small>Unidad {ficha.unidad} · {ficha.estado}</small>
                                </span>
                              ))}
                              {fichas.length === 0 && (
                                <small>Sin ID de prenda. Ejecuta la migración de fichas para generarla.</small>
                              )}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
            </div>
            {exportError && <p className="form-error" role="alert">{exportError}</p>}
            <div className="modal-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={exportandoId === pedidoActivo.id_pedido}
                onClick={() => exportarPedido(pedidoActivo)}
              >
                {exportandoId === pedidoActivo.id_pedido ? 'Exportando...' : 'Exportar ficha técnica'}
              </button>
              <button type="button" className="btn-secondary" onClick={cerrarModal}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {modo === 'eliminar' && pedidoActivo && (
        <div className="modal-overlay" onClick={cerrarModal}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Eliminar pedido</h2>
            <p>
              ¿Seguro que deseas eliminar el pedido #{pedidoActivo.id_pedido}
              {pedidoActivo.cliente ? ` de ` : ''}
              {pedidoActivo.cliente && <strong>{pedidoActivo.cliente.nom_cli}</strong>}?
            </p>
            <p className="modal-hint">Esta acción no se puede deshacer y eliminará también su detalle de prendas.</p>

            {deleteError && <p className="form-error">{deleteError}</p>}

            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={cerrarModal}>
                Cancelar
              </button>
              <button type="button" className="btn-danger" disabled={deleting} onClick={confirmarEliminar}>
                {deleting ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {fichasCreadas && (
        <div className="modal-overlay" onClick={cerrarResultadoFichas}>
          <div className="modal-card modal-card-lg ficha-codigos-modal" onClick={(event) => event.stopPropagation()}>
            <h2>Pedido #{fichasCreadas.idPedido} creado</h2>
            <p className="modal-hint">Códigos de prenda asignados por la base de datos.</p>
            {fichasCreadas.error ? (
              <p className="form-error">
                El pedido se guardó, pero no se pudieron cargar los códigos: {fichasCreadas.error}
              </p>
            ) : (
              <ul className="ficha-codigos-list">
                {fichasCreadas.items.map((ficha) => (
                  <li key={ficha.codigo}>
                    <span>{ficha.tipo_prenda}{ficha.talla ? ` · Talla ${ficha.talla}` : ''} · Unidad {ficha.unidad}</span>
                    <code>{ficha.codigo}</code>
                  </li>
                ))}
              </ul>
            )}
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={cerrarResultadoFichas}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
