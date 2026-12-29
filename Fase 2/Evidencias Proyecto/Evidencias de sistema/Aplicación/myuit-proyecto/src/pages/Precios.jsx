import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { ICONOS_CATEGORIA, COLORES_CATEGORIA, getIconoCategoria } from '../lib/preciosCategorias'
import {
  MAX_DIGITOS_PRECIO,
  limpiarPrecio,
  soloErrores,
  validarPrecio,
  validarRequerido,
  validarTexto,
} from '../lib/validators'
import FieldError from '../components/FieldError'
import { IconTrash } from '../components/Icons'
import { useValidacion } from '../hooks/useValidacion'
import iconoTaller from '../assets/icono.png'

const emptyNuevaCategoria = () => ({
  nombre: '',
  icono: Object.keys(ICONOS_CATEGORIA)[0],
  color: Object.keys(COLORES_CATEGORIA)[0],
  talla: '',
  precio: '',
})

const validarNuevaCategoria = (form) =>
  soloErrores({
    nombre: validarTexto(form.nombre, 'el nombre de la categoría'),
    talla: validarRequerido(form.talla, 'la talla'),
    precio: validarPrecio(form.precio),
  })

const formatPrecio = (valor) =>
  new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(valor)

export default function Precios() {
  const [precios, setPrecios] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [modo, setModo] = useState(null) // 'categoria' | 'nuevaCategoria' | 'eliminar' | null

  // Modal de categoría
  const [categoriaActiva, setCategoriaActiva] = useState(null)
  const [nombreCategoriaBorrador, setNombreCategoriaBorrador] = useState('')
  const [tallasBorrador, setTallasBorrador] = useState([])
  const [formError, setFormError] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  // Modal de nueva categoría
  const [nuevaCategoriaForm, setNuevaCategoriaForm] = useState(emptyNuevaCategoria())

  const valNueva = useValidacion(validarNuevaCategoria, nuevaCategoriaForm)

  const cambiarNuevaCategoria = (campo, valor) => {
    setNuevaCategoriaForm((prev) => ({ ...prev, [campo]: valor }))
    valNueva.tocar(campo)
  }

  const fetchPrecios = async () => {
    const { data, error } = await supabase
      .from('precio_prenda')
      .select('id_precio, talla, precio, categoria_prenda(id_categoria, nombre, icono, color)')
      .order('id_precio', { ascending: true })

    if (error) {
      setLoadError(error.message)
    } else {
      setLoadError(null)
      setPrecios(data)
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchPrecios().then(() => setLoading(false))
  }, [])

  const categorias = useMemo(() => {
    const grupos = []
    precios.forEach((fila) => {
      const categoria = fila.categoria_prenda
      if (!categoria) return
      const grupo = grupos.find((g) => g.id_categoria === categoria.id_categoria)
      const talla = { id_precio: fila.id_precio, talla: fila.talla, precio: fila.precio }
      if (grupo) {
        grupo.tallas.push(talla)
      } else {
        grupos.push({ ...categoria, tallas: [talla] })
      }
    })
    return grupos
  }, [precios])

  const cerrarModal = () => {
    setModo(null)
    setCategoriaActiva(null)
    setNombreCategoriaBorrador('')
    setTallasBorrador([])
    setFormError(null)
  }

  const abrirCategoria = (categoria) => {
    setCategoriaActiva(categoria)
    setNombreCategoriaBorrador(categoria.nombre)
    setTallasBorrador(categoria.tallas.map((fila) => ({
      id_precio: fila.id_precio,
      talla: fila.talla,
      precio: String(fila.precio),
    })))
    setFormError(null)
    setModo('categoria')
  }

  const abrirNuevaCategoria = () => {
    setNuevaCategoriaForm(emptyNuevaCategoria())
    setFormError(null)
    valNueva.reiniciar()
    setModo('nuevaCategoria')
  }

  const guardarPrecioCategoria = async (event) => {
    event.preventDefault()
    setFormError(null)

    const tallasNormalizadas = tallasBorrador.map((fila) => ({
      ...fila,
      talla: fila.talla.trim(),
      precio: String(fila.precio).trim(),
    }))
    const nombreNormalizado = nombreCategoriaBorrador.trim()
    if (!nombreNormalizado) {
      setFormError('El nombre de la categoría es obligatorio.')
      return
    }
    const nombres = tallasNormalizadas.map((fila) => fila.talla.toLocaleLowerCase('es-CL'))
    if (tallasNormalizadas.length === 0) {
      setFormError('La categoría debe tener al menos una talla.')
      return
    }
    if (tallasNormalizadas.some((fila) => !fila.talla)) {
      setFormError('Todas las tallas deben tener un nombre.')
      return
    }
    if (new Set(nombres).size !== nombres.length) {
      setFormError('No puede haber tallas repetidas en la categoría.')
      return
    }
    const errorPrecio = tallasNormalizadas.find((fila) => validarPrecio(fila.precio))
    if (errorPrecio) {
      setFormError('Revisa los precios: cada talla debe tener un precio válido.')
      return
    }

    setSubmitting(true)
    try {
      const originales = categoriaActiva.tallas
      if (nombreNormalizado !== categoriaActiva.nombre) {
        const { error } = await supabase
          .from('categoria_prenda')
          .update({ nombre: nombreNormalizado })
          .eq('id_categoria', categoriaActiva.id_categoria)
        if (error) throw error
      }

      const idsConservados = tallasNormalizadas.filter((fila) => fila.id_precio).map((fila) => fila.id_precio)
      const idsEliminados = originales
        .filter((fila) => !idsConservados.includes(fila.id_precio))
        .map((fila) => fila.id_precio)

      if (idsEliminados.length) {
        const { error } = await supabase.from('precio_prenda').delete().in('id_precio', idsEliminados)
        if (error) throw error
      }

      for (const fila of tallasNormalizadas.filter((item) => item.id_precio)) {
        const original = originales.find((item) => item.id_precio === fila.id_precio)
        if (original.talla === fila.talla && String(original.precio) === fila.precio) continue
        const { error } = await supabase
          .from('precio_prenda')
          .update({ talla: fila.talla, precio: Number(fila.precio) })
          .eq('id_precio', fila.id_precio)
        if (error) throw error
      }

      const nuevas = tallasNormalizadas.filter((fila) => !fila.id_precio)
      if (nuevas.length) {
        const { error } = await supabase.from('precio_prenda').insert(
          nuevas.map((fila) => ({
            id_categoria: categoriaActiva.id_categoria,
            talla: fila.talla,
            precio: Number(fila.precio),
          })),
        )
        if (error) throw error
      }

      await fetchPrecios()
      cerrarModal()
    } catch (err) {
      setFormError(err.message ?? 'No se pudo guardar el precio.')
    } finally {
      setSubmitting(false)
    }
  }

  const eliminarCategoria = async () => {
    if (!categoriaActiva) return
    const confirmar = window.confirm(
      `¿Eliminar la categoría "${categoriaActiva.nombre}" y todos sus precios? Esta acción no se puede deshacer.`,
    )
    if (!confirmar) return

    setFormError(null)
    setSubmitting(true)
    try {
      const { error: preciosError } = await supabase
        .from('precio_prenda')
        .delete()
        .eq('id_categoria', categoriaActiva.id_categoria)
      if (preciosError) throw preciosError

      const { error: categoriaError } = await supabase
        .from('categoria_prenda')
        .delete()
        .eq('id_categoria', categoriaActiva.id_categoria)
      if (categoriaError) throw categoriaError

      await fetchPrecios()
      cerrarModal()
    } catch (err) {
      setFormError(err.message ?? 'No se pudo eliminar la categoría.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmitNuevaCategoria = async (event) => {
    event.preventDefault()
    setFormError(null)

    const nombre = nuevaCategoriaForm.nombre.trim()
    const talla = nuevaCategoriaForm.talla.trim()
    const precio = Number(nuevaCategoriaForm.precio)

    if (!valNueva.validarEnvio()) return

    setSubmitting(true)
    try {
      const { data: nuevaCategoria, error: errorCategoria } = await supabase
        .from('categoria_prenda')
        .insert({
          nombre,
          icono: nuevaCategoriaForm.icono,
          color: COLORES_CATEGORIA[nuevaCategoriaForm.color].value,
        })
        .select('id_categoria')
        .single()
      if (errorCategoria) throw errorCategoria

      const { error: errorPrecio } = await supabase
        .from('precio_prenda')
        .insert({ id_categoria: nuevaCategoria.id_categoria, talla, precio })
      if (errorPrecio) throw errorPrecio

      await fetchPrecios()
      cerrarModal()
    } catch (err) {
      setFormError(err.message ?? 'No se pudo crear la categoría.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="precios-page">
      <div className="usuarios-header">
        <h1 className="page-title">
          Lista de precios
          <img src={iconoTaller} alt="" className="page-title-icon" />
        </h1>
        <button type="button" onClick={abrirNuevaCategoria}>
          Nueva categoría
        </button>
      </div>

      {loading && <p>Cargando precios...</p>}
      {loadError && <p className="form-error">{loadError}</p>}

      {!loading && !loadError && (
        <div className="precios-admin-grid">
          {categorias.map((categoria) => {
            const Icono = getIconoCategoria(categoria.icono)
            return (
              <section
                key={categoria.id_categoria}
                className="precio-card precio-card-admin"
                style={{ '--card-color': categoria.color ?? 'var(--accent)' }}
              >
                <div className="precio-card-header">
                  <Icono />
                  <h3>{categoria.nombre}</h3>
                </div>
                <ul className="precio-list precio-admin-list">
                  {categoria.tallas.map((fila) => (
                    <li key={fila.id_precio}>
                      <span>{fila.talla}</span>
                      <span className="precio-monto">{formatPrecio(fila.precio)}</span>
                    </li>
                  ))}
                </ul>
                <button type="button" className="btn-secondary precio-admin-edit" onClick={() => abrirCategoria(categoria)}>
                  Editar precios
                </button>
              </section>
            )
          })}
          {categorias.length === 0 && <p>Todavía no hay precios registrados.</p>}
        </div>
      )}

      {modo === 'categoria' && categoriaActiva && (
        <div className="modal-overlay" onClick={cerrarModal}>
          <div className="modal-card modal-card-lg" onClick={(e) => e.stopPropagation()}>
            <h2>Editar categoría</h2>
            <form className="usuario-form" onSubmit={guardarPrecioCategoria} noValidate>
              <label>
                Nombre de la categoría
                <input
                  value={nombreCategoriaBorrador}
                  onChange={(event) => setNombreCategoriaBorrador(event.target.value)}
                  aria-label="Nombre de la categoría"
                  maxLength={100}
                />
              </label>
              <div className="precios-edit-table-wrap">
                <table className="precios-edit-table">
                  <thead>
                    <tr>
                      <th scope="col">Talla</th>
                      <th scope="col">Precio (CLP)</th>
                      <th scope="col"><span className="visually-hidden">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {tallasBorrador.map((fila, index) => (
                      <tr key={fila.id_precio ?? fila.idBorrador}>
                        <td>
                          <input
                            aria-label={`Nombre de talla ${index + 1}`}
                            value={fila.talla}
                            onChange={(event) => setTallasBorrador((actuales) => actuales.map((item) =>
                              item === fila ? { ...item, talla: event.target.value } : item,
                            ))}
                            placeholder="Nombre de talla"
                            maxLength={60}
                          />
                        </td>
                        <td>
                          <input
                            aria-label={`Precio para ${fila.talla || `nueva talla ${index + 1}`}`}
                            inputMode="numeric"
                            maxLength={MAX_DIGITOS_PRECIO}
                            value={fila.precio}
                            onChange={(event) => setTallasBorrador((actuales) => actuales.map((item) =>
                              item === fila ? { ...item, precio: limpiarPrecio(event.target.value) } : item,
                            ))}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="icon-btn icon-btn-danger"
                            title={`Quitar talla ${fila.talla || 'nueva'}`}
                            aria-label={`Quitar talla ${fila.talla || 'nueva'}`}
                            onClick={() => setTallasBorrador((actuales) => actuales.filter((item) => item !== fila))}
                          >
                            <IconTrash />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {tallasBorrador.length === 0 && <p className="ficha-empty">Agrega al menos una talla.</p>}
              </div>

              <button
                type="button"
                className="btn-secondary precios-add-size"
                onClick={() => setTallasBorrador((actuales) => [
                  ...actuales,
                  { idBorrador: crypto.randomUUID(), talla: '', precio: '' },
                ])}
              >
                + Agregar talla
              </button>

              {formError && <p className="form-error">{formError}</p>}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-danger precios-delete-category"
                  onClick={eliminarCategoria}
                  disabled={submitting}
                >
                  Eliminar categoría
                </button>
                <button type="button" className="btn-secondary" onClick={cerrarModal} disabled={submitting}>
                  Cancelar
                </button>
                <button type="submit" disabled={submitting}>
                  {submitting ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modo === 'nuevaCategoria' && (
        <div className="modal-overlay" onClick={cerrarModal}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Nueva categoría</h2>
            <form className="usuario-form" onSubmit={handleSubmitNuevaCategoria} noValidate>
              <label>
                Nombre de la categoría
                <input
                  value={nuevaCategoriaForm.nombre}
                  onChange={(e) => cambiarNuevaCategoria('nombre', e.target.value)}
                  placeholder="Ej: Buzos Escolares"
                  aria-invalid={Boolean(valNueva.errorDe('nombre'))}
                />
                <FieldError mensaje={valNueva.errorDe('nombre')} />
              </label>
              <label>
                Icono
                <select
                  value={nuevaCategoriaForm.icono}
                  onChange={(e) => setNuevaCategoriaForm((prev) => ({ ...prev, icono: e.target.value }))}
                >
                  {Object.entries(ICONOS_CATEGORIA).map(([key, { label }]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Color
                <select
                  value={nuevaCategoriaForm.color}
                  onChange={(e) => setNuevaCategoriaForm((prev) => ({ ...prev, color: e.target.value }))}
                >
                  {Object.entries(COLORES_CATEGORIA).map(([key, { label }]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Talla
                <input
                  value={nuevaCategoriaForm.talla}
                  onChange={(e) => cambiarNuevaCategoria('talla', e.target.value)}
                  placeholder="Ej: Talla 10 y 12"
                  aria-invalid={Boolean(valNueva.errorDe('talla'))}
                />
                <FieldError mensaje={valNueva.errorDe('talla')} />
              </label>
              <label>
                Precio (CLP)
                <input
                  inputMode="numeric"
                  maxLength={MAX_DIGITOS_PRECIO}
                  value={nuevaCategoriaForm.precio}
                  onChange={(e) => cambiarNuevaCategoria('precio', limpiarPrecio(e.target.value))}
                  aria-invalid={Boolean(valNueva.errorDe('precio'))}
                />
                <FieldError mensaje={valNueva.errorDe('precio')} />
              </label>

              {formError && <p className="form-error">{formError}</p>}

              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={cerrarModal}>
                  Cancelar
                </button>
                <button type="submit" disabled={submitting}>
                  {submitting ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  )
}
