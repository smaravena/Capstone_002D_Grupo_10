import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../hooks/useAuth'
import { ROLES } from '../lib/roles'
import iconoTaller from '../assets/icono.png'

const FICHA_SELECT = `
  id_ficha, codigo, id_pedido, unidad, tipo_prenda, talla, observaciones,
  pedido:id_pedido(id_pedido, cliente:id_cli(nom_cli)),
  estado, created_at, terminado_at,
  extras:ficha_extra(
    id_extra, descripcion, coste, estado, created_at,
    tipo:ficha_extra_tipo(nombre),
    autor:usuario!ficha_extra_creado_por_fkey(nom_usuario, ape_usuario)
  )
`

const nombreUsuario = (usuario) =>
  usuario ? `${usuario.nom_usuario} ${usuario.ape_usuario}` : 'Usuario desconocido'

const fechaHora = (valor) =>
  valor
    ? new Intl.DateTimeFormat('es-CL', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Santiago',
      }).format(new Date(valor))
    : '—'

export default function FichasTrabajo({ vista = 'ficha' }) {
  const { role, usuario } = useAuth()
  const esJefa = role === ROLES.JEFA_TALLER
  const muestraHistorial = vista === 'historial'
  const [codigo, setCodigo] = useState('')
  const [ficha, setFicha] = useState(null)
  const [historial, setHistorial] = useState([])
  const [trabajadores, setTrabajadores] = useState([])
  const [filtroTrabajador, setFiltroTrabajador] = useState('')
  const [cargandoHistorial, setCargandoHistorial] = useState(false)
  const [errorHistorial, setErrorHistorial] = useState(null)
  const [tipoExtra, setTipoExtra] = useState('')
  const [descripcionExtra, setDescripcionExtra] = useState('')
  const [costeExtra, setCosteExtra] = useState('')
  const [loadingCatalogos, setLoadingCatalogos] = useState(true)
  const [buscando, setBuscando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)
  const [mensaje, setMensaje] = useState(null)

  const cargarCatalogos = async () => {
    const { data, error: catalogoError } = await supabase
      .from('ficha_extra_tipo')
      .select('id_tipo, clave')
      .eq('activo', true)
      .order('id_tipo')

    if (catalogoError) {
      setError(catalogoError.message)
    } else {
      const tipo = data?.find((item) => item.clave === 'extra') ?? data?.[0]
      setTipoExtra(String(tipo?.id_tipo ?? ''))
    }
    setLoadingCatalogos(false)
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarCatalogos()
  }, [])

  useEffect(() => {
    if (!muestraHistorial || !usuario?.id_usu) return

    const cargarHistorial = async () => {
      setCargandoHistorial(true)
      setErrorHistorial(null)
      let consulta = supabase
        .from('ficha_historial')
        .select('id_historial, id_usu, accion, created_at, trabajador:id_usu ( nom_usuario, ape_usuario ), ficha:id_ficha ( id_ficha, codigo, id_pedido, unidad, tipo_prenda, talla, estado )')
        .order('created_at', { ascending: false })
        .limit(200)

      if (!esJefa) consulta = consulta.eq('id_usu', usuario.id_usu)
      if (esJefa && filtroTrabajador) consulta = consulta.eq('id_usu', Number(filtroTrabajador))

      const [historialResult, trabajadoresResult] = await Promise.all([
        consulta,
        esJefa
          ? supabase.from('usuario').select('id_usu, nom_usuario, ape_usuario').in('rol_usu', [ROLES.CORTADORA, ROLES.OPERARIA, ROLES.TRABAJADOR, 'trabajador']).order('nom_usuario')
          : Promise.resolve({ data: [], error: null }),
      ])

      if (historialResult.error) setErrorHistorial(historialResult.error.message)
      else {
        const ultimosPorFicha = new Map()
        historialResult.data?.forEach((registro) => {
          const clave = `${registro.id_usu}:${registro.ficha?.id_ficha}`
          if (!ultimosPorFicha.has(clave)) ultimosPorFicha.set(clave, registro)
        })
        setHistorial([...ultimosPorFicha.values()])
      }
      if (trabajadoresResult.error) setErrorHistorial(trabajadoresResult.error.message)
      else setTrabajadores(trabajadoresResult.data ?? [])
      setCargandoHistorial(false)
    }

    cargarHistorial()
  }, [muestraHistorial, usuario?.id_usu, esJefa, filtroTrabajador])

  const buscarFicha = async (event) => {
    event?.preventDefault()
    const codigoBuscado = codigo.trim().toUpperCase()
    if (!codigoBuscado) {
      setError('Ingresa el código de la prenda.')
      return
    }

    setBuscando(true)
    setError(null)
    setMensaje(null)

    const { data, error: consultaError } = await supabase
      .from('ficha_prenda')
      .select(FICHA_SELECT)
      .eq('codigo', codigoBuscado)
      .maybeSingle()

    setBuscando(false)
    if (consultaError) {
      setFicha(null)
      setError(consultaError.message)
      return
    }
    if (!data) {
      setFicha(null)
      setError('No se encontró una prenda con ese código.')
      return
    }

    data.extras = [...(data.extras ?? [])].sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at),
    )
    setFicha(data)
    setCodigo(data.codigo)
  }

  const cerrarPrenda = async () => {
    setError(null)
    setMensaje(null)
    if (!descripcionExtra.trim() && costeExtra !== '') {
      setError('Describe el extra para registrar su coste.')
      return
    }
    if (costeExtra !== '' && (!Number.isFinite(Number(costeExtra)) || Number(costeExtra) < 0)) {
      setError('Ingresa un coste extra válido.')
      return
    }
    if (descripcionExtra.trim() && !tipoExtra) {
      setError('No se encontró un tipo de extra disponible en el catálogo.')
      return
    }

    setGuardando(true)
    const { error: rpcError } = await supabase.rpc('cerrar_ficha_con_extra', {
      p_codigo: ficha.codigo,
      p_id_tipo: tipoExtra ? Number(tipoExtra) : null,
      p_descripcion: descripcionExtra.trim() || null,
      p_coste: costeExtra === '' ? 0 : Number(costeExtra),
    })
    setGuardando(false)
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    setDescripcionExtra('')
    setCosteExtra('')
    await buscarFicha()
    setMensaje('Prenda cerrada como terminada.')
  }

  return (
    <div className="pedidos-page ficha-page">
      <div className="pedidos-header">
        <h1 className="page-title">
          {muestraHistorial ? 'Trabajos hechos' : 'Ficha de prenda'}
          <img src={iconoTaller} alt="" className="page-title-icon" />
        </h1>
      </div>

      {!muestraHistorial && (
        <>
      <form className="ficha-busqueda" onSubmit={buscarFicha}>
        <label htmlFor="codigo-ficha">Código de prenda</label>
        <input
          id="codigo-ficha"
          autoComplete="off"
          maxLength={12}
          value={codigo}
          onChange={(event) => setCodigo(event.target.value.toUpperCase())}
          placeholder="Ej. 4F82C1A9D3B7"
        />
        <button className="ficha-primary-button" type="submit" disabled={buscando || loadingCatalogos}>
          {buscando ? 'Buscando...' : 'Abrir ficha'}
        </button>
      </form>

      {loadingCatalogos && <p>Cargando ficha...</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {mensaje && <p className="ficha-success" role="status">{mensaje}</p>}

      {ficha && (
        <section className="ficha-record" aria-label={`Ficha de prenda ${ficha.codigo}`}>
          <header className="ficha-record-header">
            <h2>Ficha de prenda</h2>
          </header>

          <dl className="ficha-datos">
            <div><dt>N° pedido</dt><dd>#{ficha.id_pedido}</dd></div>
            <div><dt>Unidad</dt><dd>{ficha.unidad}</dd></div>
            <div><dt>Cliente</dt><dd>{ficha.pedido?.cliente?.nom_cli ?? '—'}</dd></div>
            <div><dt>Prenda</dt><dd>{ficha.tipo_prenda || '—'}</dd></div>
            <div><dt>Talla</dt><dd>{ficha.talla || '—'}</dd></div>
            <div><dt>Código</dt><dd className="ficha-code">{ficha.codigo}</dd></div>
            <div className="ficha-datos-observaciones"><dt>Observaciones</dt><dd>{ficha.observaciones || '—'}</dd></div>
          </dl>

          <section className="ficha-section">
            <h3>Extras y arreglos menores</h3>
            <div className="ficha-extra-form">
              <label>
                Nota
                <input
                  maxLength={500}
                  value={descripcionExtra}
                  onChange={(event) => setDescripcionExtra(event.target.value)}
                  placeholder="Describe el extra o arreglo"
                />
              </label>
              <label>
                Coste extra (CLP)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={costeExtra}
                  onChange={(event) => setCosteExtra(event.target.value)}
                  placeholder="0"
                />
              </label>
            </div>

            <ul className="ficha-extra-list">
              {ficha.extras.map((extra) => (
                <li key={extra.id_extra}>
                  <div>
                    <strong>{extra.tipo?.nombre ?? 'Extra'}</strong>
                    <p>{extra.descripcion}</p>
                  </div>
                  <small>{new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(extra.coste ?? 0)} · {nombreUsuario(extra.autor)} · {fechaHora(extra.created_at)}</small>
                </li>
              ))}
              {ficha.extras.length === 0 && <li className="ficha-empty">Sin extras registrados.</li>}
            </ul>
          </section>
          <div className="ficha-actions ficha-cierre-actions">
            <button
              className="ficha-primary-button"
              type="button"
              disabled={guardando || loadingCatalogos || ficha.estado === 'terminado'}
              onClick={cerrarPrenda}
            >
              {guardando ? 'Guardando...' : ficha.estado === 'terminado' ? 'Prenda terminada' : 'Cerrar prenda como hecha'}
            </button>
          </div>
        </section>
      )}
        </>
      )}

      {muestraHistorial && (
        <section className="ficha-record ficha-history" aria-label="Trabajos hechos">
          <div className="ficha-section-heading">
            <h2>Trabajos hechos</h2>
            {esJefa && (
              <label>
                Filtrar por trabajador
                <select value={filtroTrabajador} onChange={(event) => setFiltroTrabajador(event.target.value)}>
                  <option value="">Todos los trabajadores</option>
                  {trabajadores.map((trabajador) => (
                    <option key={trabajador.id_usu} value={trabajador.id_usu}>
                      {nombreUsuario(trabajador)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {cargandoHistorial && <p>Cargando historial...</p>}
          {errorHistorial && <p className="form-error" role="alert">{errorHistorial}</p>}
          {!cargandoHistorial && !errorHistorial && historial.length === 0 && (
            <p className="ficha-empty">Todavía no hay trabajos confirmados.</p>
          )}
          {historial.length > 0 && (
            <ul className="ficha-extra-list">
              {historial.map((registro) => (
                <li key={registro.id_historial}>
                  <div>
                    <strong>{registro.ficha?.tipo_prenda ?? 'Ficha'}</strong>
                    <p>
                      Código {registro.ficha?.codigo ?? '—'} · Pedido #{registro.ficha?.id_pedido ?? '—'} ·{' '}
                      Unidad {registro.ficha?.unidad ?? '—'}
                      {registro.ficha?.talla ? ` · Talla ${registro.ficha.talla}` : ''}
                    </p>
                    <small>{registro.accion}</small>
                  </div>
                  <small>{nombreUsuario(registro.trabajador)} · {fechaHora(registro.created_at)}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
