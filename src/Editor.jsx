import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { TYPES, TIMES, newQuestion, problems, upsert, exportQuiz } from './lib'
import { TopBar, ConfirmDialog, Center, Modal } from './components.jsx'
import { startGame } from './Teacher.jsx'

export default function Editor({ id, session, big, setBig }) {
  const uid = session?.user?.id
  const [quiz, setQuiz] = useState(null)
  const [questions, setQuestions] = useState([])
  const [games, setGames] = useState([])
  const [error, setError] = useState(null)
  const [status, setStatus] = useState('')
  const [adding, setAdding] = useState(null)
  const [confirm, setConfirm] = useState(null)

  useEffect(() => {
    if (!uid) return
    ;(async () => {
      const { data: q } = await supabase.from('quizzes').select('*').eq('id', id).maybeSingle()
      if (!q) { setError('No encontramos este cuestionario, o no eres su dueño.'); return }
      setQuiz(q)
      const [{ data: qs }, { data: gs }] = await Promise.all([
        supabase.from('quiz_questions').select('*').eq('quiz_id', id),
        supabase.from('games').select('id,code,status,created_at,players(count)').eq('quiz_id', id).order('created_at', { ascending: false }),
      ])
      setQuestions(qs || [])
      setGames(gs || [])
    })()
  }, [id, uid])

  if (error) return <Center><p>{error}</p><a href="#/docente">Volver</a></Center>
  if (!quiz) return <Center><p>Cargando…</p></Center>

  const sorted = [...questions].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))

  const saveTitle = async (title) => {
    if (!title.trim() || title === quiz.title) return
    const { data, error } = await supabase.from('quizzes').update({ title: title.trim() }).eq('id', id).select().single()
    if (error) setStatus('No se pudo guardar el título.')
    else { setQuiz(data); setStatus('Título guardado.') }
  }

  const add = async (type, prompt) => {
    const pos = sorted.length ? Math.max(...sorted.map((q) => q.position)) + 1 : 0
    const { data, error } = await supabase.from('quiz_questions').insert({ quiz_id: id, position: pos, ...newQuestion(type, prompt) }).select().single()
    if (error) { setStatus('No se pudo agregar la pregunta.'); return false }
    setQuestions((qs) => upsert(qs, data))
    setStatus(`Se agregó la pregunta ${sorted.length + 1}.` + (type === 'truefalse' ? '' : ' Completa sus respuestas y guarda.'))
    return true
  }

  const move = async (q, dir) => {
    const i = sorted.indexOf(q)
    const other = sorted[i + dir]
    if (!other) return
    const a = { ...q, position: i + dir }
    const b = { ...other, position: i }
    setQuestions((qs) => upsert(upsert(qs, a), b))
    await supabase.from('quiz_questions').update({ position: a.position }).eq('id', a.id)
    await supabase.from('quiz_questions').update({ position: b.position }).eq('id', b.id)
  }

  const remove = async (q) => {
    setConfirm(null)
    const { error } = await supabase.from('quiz_questions').delete().eq('id', q.id)
    if (error) setStatus('No se pudo eliminar la pregunta.')
    else setQuestions((qs) => qs.filter((x) => x.id !== q.id))
  }

  return (
    <>
      <TopBar title="Editar cuestionario" sub={`${sorted.length} pregunta${sorted.length === 1 ? '' : 's'}`} status={status} big={big} setBig={setBig}>
        <button className="pri" disabled={!sorted.length} onClick={() => startGame(id, setStatus)}>▶ Jugar</button>
        <button disabled={!sorted.length} onClick={() => { exportQuiz(quiz.title, sorted); setStatus('Cuestionario exportado. Guarda el archivo como respaldo o compártelo con un colega.') }}>Exportar</button>
        <a className="btn" href="#/docente">Mis cuestionarios</a>
      </TopBar>
      <main className="narrow editor">
        <label className="titlefield">Título del cuestionario
          <input defaultValue={quiz.title} maxLength={120} onBlur={(e) => saveTitle(e.target.value)} />
        </label>

        {sorted.length === 0 && <div className="panel empty"><p>Este cuestionario aún no tiene preguntas. Elige abajo el tipo de tu primera pregunta.</p></div>}

        {sorted.map((q, i) => (
          <QuestionCard key={q.id} q={q} n={i + 1} total={sorted.length}
            onSaved={(data) => { setQuestions((qs) => upsert(qs, data)); setStatus(`Pregunta ${i + 1} guardada.`) }}
            onError={() => setStatus('No se pudo guardar la pregunta.')}
            onMove={(d) => move(q, d)} onDelete={() => setConfirm(q)} />
        ))}

        <section className="panel addq">
          <h2>Agregar pregunta</h2>
          <div className="types">
            {Object.entries(TYPES).map(([k, t]) => (
              <button key={k} className="tpl" onClick={() => setAdding(k)}><b>{t.name}</b><span>{t.desc}</span></button>
            ))}
          </div>
        </section>

        {games.length > 0 && (
          <section className="panel">
            <h2>Partidas jugadas</h2>
            <ul className="games">
              {games.map((g) => {
                const n = g.players?.[0]?.count ?? 0
                return (
                  <li key={g.id}>
                    <span>{new Date(g.created_at).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' })} · {n} participante{n === 1 ? '' : 's'}{g.status !== 'ended' ? ' · en curso' : ''}</span>
                    <span className="acts">
                      {g.status !== 'ended' && <a className="btn" href={'#/live/' + g.id}>Volver a la partida</a>}
                      <a className="btn" href={'#/r/' + g.id}>Ver informe</a>
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </main>
      {adding && <AddDialog type={adding} onAdd={(p) => add(adding, p)} onClose={() => setAdding(null)} />}
      {confirm && (
        <ConfirmDialog title="¿Eliminar esta pregunta?" okLabel="Eliminar"
          text={`Se borrará «${confirm.prompt}». Los informes de partidas anteriores perderán esa pregunta.`}
          onOk={() => remove(confirm)} onClose={() => setConfirm(null)} />
      )}
    </>
  )
}

function QuestionCard({ q, n, total, onSaved, onError, onMove, onDelete }) {
  const init = () => ({ prompt: q.prompt, choices: q.choices || [], correct: q.correct || [], time_limit: q.time_limit ?? 0 })
  const [d, setD] = useState(init)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [accepted, setAccepted] = useState(() => (q.correct || []).join('\n'))
  const set = (patch) => { setD((x) => ({ ...x, ...patch })); setDirty(true) }

  const draft = { ...q, ...d, correct: q.type === 'short' ? accepted.split('\n').map((s) => s.trim()).filter(Boolean) : d.correct }
  const issues = problems(draft)

  const save = async () => {
    setBusy(true)
    const payload = { prompt: draft.prompt.trim(), time_limit: d.time_limit || null, correct: draft.correct }
    if (q.type === 'choice') {
      // quita alternativas vacías y ajusta los índices de las correctas
      const keep = d.choices.map((c, i) => ({ c: c.trim(), i })).filter((x) => x.c)
      payload.choices = keep.map((x) => x.c)
      payload.correct = keep.map((x, j) => (d.correct.includes(x.i) ? j : -1)).filter((j) => j >= 0)
    }
    const { data, error } = await supabase.from('quiz_questions').update(payload).eq('id', q.id).select().single()
    setBusy(false)
    if (error) return onError()
    setDirty(false)
    setD({ prompt: data.prompt, choices: data.choices, correct: data.correct, time_limit: data.time_limit ?? 0 })
    onSaved(data)
  }

  const toggleCorrect = (i) => set({ correct: d.correct.includes(i) ? d.correct.filter((x) => x !== i) : [...d.correct, i].sort() })
  const removeChoice = (i) => set({
    choices: d.choices.filter((_, j) => j !== i),
    correct: d.correct.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)),
  })

  return (
    <section className={'panel qcard' + (issues.length ? ' warn' : '')}>
      <div className="qhead">
        <span className="badge">{n}. {TYPES[q.type].name}</span>
        <div className="acts">
          <button onClick={() => onMove(-1)} disabled={n === 1} aria-label="Subir pregunta">↑</button>
          <button onClick={() => onMove(1)} disabled={n === total} aria-label="Bajar pregunta">↓</button>
          <button className="del" onClick={onDelete}>Eliminar</button>
        </div>
      </div>
      <div className="dl-form">
        <label>Pregunta<textarea rows={2} value={d.prompt} maxLength={400} onChange={(e) => set({ prompt: e.target.value })} /></label>

        {q.type === 'choice' && (
          <div className="optlist">
            <b className="small">Alternativas · marca la o las correctas</b>
            {d.choices.map((c, i) => (
              <div className={'optrow' + (d.correct.includes(i) ? ' right' : '')} key={i}>
                <label className="chk"><input type="checkbox" checked={d.correct.includes(i)} onChange={() => toggleCorrect(i)} /> Correcta</label>
                <input value={c} maxLength={160} aria-label={`Alternativa ${i + 1}`} onChange={(e) => set({ choices: d.choices.map((x, j) => (j === i ? e.target.value : x)) })} />
                <button className="del" disabled={d.choices.length <= 2} onClick={() => removeChoice(i)} aria-label={`Quitar alternativa ${i + 1}`}>Quitar</button>
              </div>
            ))}
            {d.choices.length < 6 && <button onClick={() => set({ choices: [...d.choices, ''] })}>+ Agregar alternativa</button>}
            {d.correct.length > 1 && <p className="note">Marcaste varias: el estudiante deberá elegir todas las correctas para obtener puntos.</p>}
          </div>
        )}

        {q.type === 'truefalse' && (
          <fieldset className="tfset">
            <legend className="small">La afirmación es…</legend>
            <label className="chk"><input type="radio" name={'tf' + q.id} checked={d.correct[0] === 0} onChange={() => set({ correct: [0] })} /> Verdadera</label>
            <label className="chk"><input type="radio" name={'tf' + q.id} checked={d.correct[0] === 1} onChange={() => set({ correct: [1] })} /> Falsa</label>
          </fieldset>
        )}

        {q.type === 'short' && (
          <label>Respuestas aceptadas · una por línea
            <textarea rows={3} value={accepted} onChange={(e) => { setAccepted(e.target.value); setDirty(true) }} placeholder={'λόγος\nlogos'} />
            <span className="note">No importan las mayúsculas ni los espacios extra. Los acentos sí cuentan: agrega las variantes que quieras aceptar.</span>
          </label>
        )}

        <label className="inline">Tiempo para responder
          <select value={d.time_limit} onChange={(e) => set({ time_limit: Number(e.target.value) })}>
            {TIMES.map((t) => <option key={t} value={t}>{t ? `${t} segundos` : 'Sin límite'}</option>)}
          </select>
        </label>

        {issues.length > 0 && <p className="warntext">Falta: {issues.join('; ')}.</p>}
        {dirty && (
          <div className="acts">
            <button onClick={() => { setD(init()); setAccepted((q.correct || []).join('\n')); setDirty(false) }}>Descartar</button>
            <button className="pri" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        )}
      </div>
    </section>
  )
}

function AddDialog({ type, onAdd, onClose }) {
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (!prompt.trim() || busy) return
    setBusy(true)
    const ok = await onAdd(prompt.trim())
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Modal onClose={onClose} label="Nueva pregunta">
      <form className="dl-form" onSubmit={submit}>
        <h3>Nueva pregunta · {TYPES[type].name}</h3>
        <label>{type === 'truefalse' ? 'Escribe la afirmación' : 'Escribe tu pregunta'}
          <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={400} required autoFocus placeholder={TYPES[type].hint} />
        </label>
        <p className="note">{type === 'choice' ? 'Después escribes las alternativas y marcas la correcta.' : type === 'short' ? 'Después escribes las respuestas aceptadas.' : 'Después indicas si es verdadera o falsa.'}</p>
        <div className="acts">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button className="pri" disabled={busy || !prompt.trim()}>{busy ? 'Agregando…' : 'Agregar pregunta'}</button>
        </div>
      </form>
    </Modal>
  )
}
