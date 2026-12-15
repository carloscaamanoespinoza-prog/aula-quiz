import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { go, makeCode, problems, parseQuizFile } from './lib'
import { TopBar, Modal, ConfirmDialog, Center } from './components.jsx'

// Crea una partida nueva del cuestionario y abre la sala de espera
export async function startGame(quizId, setStatus) {
  const { data: qs } = await supabase.from('quiz_questions').select('*').eq('quiz_id', quizId)
  if (!qs?.length) { setStatus('Este cuestionario no tiene preguntas.'); return }
  const bad = qs.map((q, i) => ({ i, p: problems(q) })).filter((x) => x.p.length)
  if (bad.length) { setStatus(`Revisa antes de jugar: pregunta ${bad[0].i + 1} (${bad[0].p.join(', ')}).`); return }
  for (let t = 0; t < 4; t++) {
    const { data, error } = await supabase.from('games').insert({ quiz_id: quizId, code: makeCode() }).select().single()
    if (!error) { go('#/live/' + data.id); return }
    if (error.code !== '23505') break
  }
  setStatus('No se pudo crear la partida.')
}

export default function Teacher({ session, big, setBig }) {
  const user = session?.user
  const isAnon = !user || user.is_anonymous
  const [teacher, setTeacher] = useState(null)
  const [list, setList] = useState([])
  const [status, setStatus] = useState('')
  const [dialog, setDialog] = useState(null)
  const fileRef = useRef(null)

  useEffect(() => {
    if (isAnon) { setTeacher(false); return }
    supabase.rpc('is_teacher').then(({ data, error }) => setTeacher(!error && data === true))
  }, [isAnon, user?.id])

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('quizzes').select('id,title,created_at,quiz_questions(count)')
      .eq('owner_id', user.id).order('created_at', { ascending: false })
    if (error) setStatus('No se pudieron cargar tus cuestionarios.')
    else setList(data)
  }, [user?.id])

  useEffect(() => { if (teacher) load() }, [teacher, load])

  const create = async (title) => {
    const { data, error } = await supabase.from('quizzes').insert({ title }).select().single()
    if (error) setStatus('No se pudo crear el cuestionario.')
    else go('#/e/' + data.id)
  }

  const importFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 2_000_000) { setStatus('El archivo es demasiado grande.'); return }
    let parsed
    try { parsed = parseQuizFile(await file.text()) } catch (err) { setStatus(err.message); return }
    setStatus('Importando…')
    const { data: quiz, error } = await supabase.from('quizzes').insert({ title: parsed.title }).select().single()
    if (error) { setStatus('No se pudo crear el cuestionario.'); return }
    const rows = parsed.questions.map((q, i) => ({ ...q, quiz_id: quiz.id, position: i }))
    const { error: e2 } = await supabase.from('quiz_questions').insert(rows)
    if (e2) { await supabase.from('quizzes').delete().eq('id', quiz.id); setStatus('No se pudieron importar las preguntas.'); return }
    setStatus(`Se importó «${parsed.title}» con ${rows.length} pregunta${rows.length === 1 ? '' : 's'}` + (parsed.skipped ? ` (se omitieron ${parsed.skipped} incompletas).` : '.'))
    load()
  }

  const remove = async (q) => {
    setDialog(null)
    const { error } = await supabase.from('quizzes').delete().eq('id', q.id)
    if (error) setStatus('No se pudo eliminar.')
    else { setStatus(`Se eliminó «${q.title}».`); load() }
  }

  if (isAnon || teacher === false) {
    return (
      <>
        <TopBar title="Aula Quiz" sub="Panel del docente" big={big} setBig={setBig} />
        <main className="narrow">
          {isAnon ? <Login /> : (
            <div className="panel">
              <h2>Esta cuenta no es docente</h2>
              <p>Tu cuenta inició sesión, pero no está registrada como docente.</p>
              <button onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
            </div>
          )}
          <a className="small-link" href="#/">¿Eres estudiante? Entra con un código</a>
        </main>
      </>
    )
  }
  if (teacher === null) return <Center><p>Cargando…</p></Center>

  return (
    <>
      <TopBar title="Mis cuestionarios" sub={user.email} status={status} big={big} setBig={setBig}>
        <button className="pri" onClick={() => setDialog({ type: 'new' })}>+ Nuevo cuestionario</button>
        <button onClick={() => fileRef.current?.click()}>Importar</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importFile} />
        <button onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
      </TopBar>
      <main className="narrow">
        {list.length === 0 ? (
          <div className="panel empty"><p>Aún no tienes cuestionarios. Crea el primero con «+ Nuevo cuestionario».</p></div>
        ) : (
          <ul className="list">
            {list.map((q) => {
              const n = q.quiz_questions?.[0]?.count ?? 0
              return (
                <li key={q.id}>
                  <a href={'#/e/' + q.id} className="bt"><b>{q.title}</b><span>{n} pregunta{n === 1 ? '' : 's'}</span></a>
                  <div className="acts">
                    <button className="pri" disabled={!n} onClick={() => startGame(q.id, setStatus)}>▶ Jugar</button>
                    <button onClick={() => go('#/e/' + q.id)}>Editar</button>
                    <button className="del" onClick={() => setDialog({ type: 'del', q })}>Eliminar</button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </main>
      {dialog?.type === 'new' && <NewDialog onCreate={create} onClose={() => setDialog(null)} />}
      {dialog?.type === 'del' && (
        <ConfirmDialog title="¿Eliminar este cuestionario?" okLabel="Eliminar"
          text={`Se borrará «${dialog.q.title}» con sus preguntas, partidas e informes. No se puede deshacer.`}
          onOk={() => remove(dialog.q)} onClose={() => setDialog(null)} />
      )}
    </>
  )
}

function NewDialog({ onCreate, onClose }) {
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal onClose={onClose} label="Nuevo cuestionario">
      <form className="dl-form" onSubmit={async (e) => { e.preventDefault(); if (!title.trim()) return; setBusy(true); await onCreate(title.trim()); setBusy(false) }}>
        <h3>Nuevo cuestionario</h3>
        <label>Título<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required autoFocus placeholder="Ej.: Vocabulario griego · Unidad 1" /></label>
        <div className="acts">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button className="pri" disabled={busy}>{busy ? 'Creando…' : 'Crear'}</button>
        </div>
      </form>
    </Modal>
  )
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setMsg('Correo o contraseña incorrectos.')
  }
  return (
    <form className="panel dl-form" onSubmit={submit}>
      <h2>Ingreso docente</h2>
      <p className="note">Usa el mismo correo y contraseña del Muro y de Aula Viva.</p>
      <label>Correo<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></label>
      <label>Contraseña<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
      {msg && <p className="err">{msg}</p>}
      <div className="acts"><button className="pri" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button></div>
    </form>
  )
}
