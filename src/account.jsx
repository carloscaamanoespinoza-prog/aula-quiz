import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { Modal } from './components.jsx'

// Ingreso docente con dos pestañas: entrar o pedir acceso
export function Login({ appName }) {
  const [tab, setTab] = useState('in')
  return (
    <div className="panel">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'in'} onClick={() => setTab('in')}>Ingresar</button>
        <button role="tab" aria-selected={tab === 'req'} onClick={() => setTab('req')}>Solicitar acceso</button>
      </div>
      {tab === 'in' ? <SignIn /> : <SignUp appName={appName} onDone={() => setTab('in')} />}
    </div>
  )
}

function SignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setMsg(/confirm/i.test(error.message) ? 'Tu correo aún no está confirmado. Revisa tu bandeja de entrada.' : 'Correo o contraseña incorrectos.')
  }
  return (
    <form className="dl-form" onSubmit={submit}>
      <h2>Ingreso docente</h2>
      <label>Correo<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></label>
      <label>Contraseña<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
      {msg && <p className="err" role="alert">{msg}</p>}
      <div className="acts"><button className="pri" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button></div>
      <p className="note">¿Olvidaste tu contraseña? Pídele al administrador que te asigne una nueva.</p>
    </form>
  )
}

function SignUp({ appName, onDone }) {
  const [f, setF] = useState({ name: '', institution: '', email: '', password: '', password2: '' })
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setMsg('')
    if (f.password.length < 8) return setMsg('La contraseña debe tener al menos 8 caracteres.')
    if (f.password !== f.password2) return setMsg('Las contraseñas no coinciden.')
    setBusy(true)
    const { data, error } = await supabase.auth.signUp({ email: f.email.trim(), password: f.password, options: { data: { name: f.name.trim() } } })
    if (error) {
      setBusy(false)
      return setMsg(/registered|exists/i.test(error.message) ? 'Ese correo ya tiene una cuenta. Usa la pestaña «Ingresar».' : 'No se pudo crear la cuenta. Revisa el correo e intenta de nuevo.')
    }
    if (!data.session) {
      setBusy(false)
      setOk('Te enviamos un correo para confirmar tu cuenta. Después de confirmarlo, ingresa y tu solicitud quedará registrada.')
      return
    }
    const { error: e2 } = await supabase.from('teacher_requests').insert({ name: f.name.trim(), institution: f.institution.trim() || null })
    setBusy(false)
    if (e2) setMsg('Tu cuenta se creó, pero la solicitud no se pudo registrar. Ingresa y vuelve a enviarla.')
  }

  if (ok) return <div className="dl-form"><h2>Revisa tu correo</h2><p>{ok}</p><div className="acts"><button className="pri" onClick={onDone}>Ir a ingresar</button></div></div>

  return (
    <form className="dl-form" onSubmit={submit}>
      <h2>Solicitar acceso a {appName}</h2>
      <p className="note">Crea tu cuenta de docente. El administrador revisará tu solicitud y te dará acceso.</p>
      <label>Nombre y apellido<input value={f.name} onChange={set('name')} required maxLength={80} autoComplete="name" /></label>
      <label>Institución (opcional)<input value={f.institution} onChange={set('institution')} maxLength={120} placeholder="Ej.: Colegio San Pedro" /></label>
      <label>Correo<input type="email" value={f.email} onChange={set('email')} required autoComplete="email" /></label>
      <label>Contraseña (mínimo 8 caracteres)<input type="password" value={f.password} onChange={set('password')} required minLength={8} autoComplete="new-password" /></label>
      <label>Repite la contraseña<input type="password" value={f.password2} onChange={set('password2')} required minLength={8} autoComplete="new-password" /></label>
      {msg && <p className="err" role="alert">{msg}</p>}
      <div className="acts"><button className="pri" disabled={busy}>{busy ? 'Enviando…' : 'Enviar solicitud'}</button></div>
    </form>
  )
}

// Cuenta con correo pero todavía sin acceso de docente
export function NotTeacher({ session }) {
  const [req, setReq] = useState(undefined)
  const [name, setName] = useState(session?.user?.user_metadata?.name || '')
  const [inst, setInst] = useState('')
  const [msg, setMsg] = useState('')
  const load = () => supabase.from('teacher_requests').select('status').eq('user_id', session.user.id).maybeSingle().then(({ data }) => setReq(data))
  useEffect(() => { load() }, [session.user.id])

  const send = async (e) => {
    e.preventDefault()
    const { error } = await supabase.from('teacher_requests').insert({ name: name.trim(), institution: inst.trim() || null })
    if (error) setMsg('No se pudo enviar la solicitud.')
    else load()
  }

  let body
  if (req === undefined) body = <p>Cargando…</p>
  else if (req?.status === 'pending') body = <><h2>Solicitud en revisión</h2><p>Tu solicitud de acceso está pendiente. Cuando el administrador la apruebe, vuelve a ingresar y verás tu panel de docente.</p></>
  else if (req?.status === 'rejected') body = <><h2>Solicitud no aprobada</h2><p>El administrador no aprobó tu solicitud. Si crees que es un error, contáctalo directamente.</p></>
  else body = (
    <form className="dl-form" onSubmit={send}>
      <h2>Solicitar acceso de docente</h2>
      <p className="note">Tu cuenta ({session.user.email}) aún no tiene acceso de docente.</p>
      <label>Nombre y apellido<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></label>
      <label>Institución (opcional)<input value={inst} onChange={(e) => setInst(e.target.value)} maxLength={120} /></label>
      {msg && <p className="err">{msg}</p>}
      <div className="acts"><button className="pri">Enviar solicitud</button></div>
    </form>
  )
  return (
    <div className="panel">
      {body}
      <div className="acts" style={{ marginTop: 12 }}><button onClick={() => supabase.auth.signOut()}>Cerrar sesión</button></div>
    </div>
  )
}

// «Mi cuenta»: cambiar la contraseña
export function AccountDialog({ email, onClose }) {
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setMsg('')
    if (p1.length < 8) return setMsg('La contraseña debe tener al menos 8 caracteres.')
    if (p1 !== p2) return setMsg('Las contraseñas no coinciden.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: p1 })
    setBusy(false)
    if (error) setMsg(/different|same/i.test(error.message) ? 'La nueva contraseña debe ser distinta de la actual.' : 'No se pudo cambiar la contraseña. Cierra sesión, vuelve a entrar e intenta de nuevo.')
    else setOk(true)
  }
  return (
    <Modal onClose={onClose} label="Mi cuenta">
      <form className="dl-form" onSubmit={submit}>
        <h3>Mi cuenta</h3>
        <p className="note">{email}</p>
        {ok ? <p role="status">Listo: tu contraseña quedó cambiada. Úsala la próxima vez que ingreses, en cualquiera de las apps.</p> : (
          <>
            <label>Nueva contraseña (mínimo 8 caracteres)<input type="password" value={p1} onChange={(e) => setP1(e.target.value)} required minLength={8} autoComplete="new-password" autoFocus /></label>
            <label>Repite la nueva contraseña<input type="password" value={p2} onChange={(e) => setP2(e.target.value)} required minLength={8} autoComplete="new-password" /></label>
            {msg && <p className="err" role="alert">{msg}</p>}
          </>
        )}
        <div className="acts">
          <button type="button" onClick={onClose}>{ok ? 'Cerrar' : 'Cancelar'}</button>
          {!ok && <button className="pri" disabled={busy}>{busy ? 'Guardando…' : 'Cambiar contraseña'}</button>}
        </div>
      </form>
    </Modal>
  )
}
