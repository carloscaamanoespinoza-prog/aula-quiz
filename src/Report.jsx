import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ranking, answerText, downloadCsv, TYPES } from './lib'
import { TopBar, Center } from './components.jsx'

export default function Report({ id, session, big, setBig }) {
  const uid = session?.user?.id
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!uid) return
    ;(async () => {
      const { data: game } = await supabase.from('games').select('*').eq('id', id).maybeSingle()
      if (!game || game.owner_id !== uid) { setError('Solo el docente dueño puede ver este informe.'); return }
      const [{ data: quiz }, { data: qs }, { data: players }, { data: attempts }] = await Promise.all([
        supabase.from('quizzes').select('title').eq('id', game.quiz_id).maybeSingle(),
        supabase.from('quiz_questions').select('*').eq('quiz_id', game.quiz_id),
        supabase.from('players').select('*').eq('game_id', id),
        supabase.from('attempts').select('*').eq('game_id', id),
      ])
      const questions = (qs || []).sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
      setData({ game, title: quiz?.title || 'Cuestionario', questions, players: ranking(players || []), attempts: (attempts || []).filter((a) => a.answered_at) })
    })()
  }, [id, uid])

  if (error) return <Center><p>{error}</p><a href="#/docente">Volver</a></Center>
  if (!data) return <Center><p>Preparando el informe…</p></Center>

  const { game, title, questions, players, attempts } = data
  const at = (p, q) => attempts.find((a) => a.player_id === p.id && a.question_id === q.id)
  const byQ = questions.map((q) => {
    const rows = attempts.filter((a) => a.question_id === q.id)
    const ok = rows.filter((a) => a.is_correct).length
    const wrong = {}
    rows.filter((a) => !a.is_correct).forEach((a) => {
      const label = a.answer === null ? '(sin responder a tiempo)' : q.type === 'short' ? String(a.answer) : answerText(q, a.answer)
      wrong[label] = (wrong[label] || 0) + 1
    })
    const topWrong = Object.entries(wrong).sort((a, b) => b[1] - a[1])[0]
    const secs = rows.map((a) => (new Date(a.answered_at) - new Date(a.opened_at)) / 1000)
    return { q, n: rows.length, ok, pct: rows.length ? Math.round((ok / rows.length) * 100) : null, topWrong, avg: secs.length ? secs.reduce((x, y) => x + y, 0) / secs.length : null }
  })
  const answeredTotal = attempts.length
  const avgPct = answeredTotal ? Math.round((attempts.filter((a) => a.is_correct).length / answeredTotal) * 100) : 0
  const hardest = byQ.filter((x) => x.pct !== null).sort((a, b) => a.pct - b.pct)[0]
  const date = new Date(game.created_at).toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' })

  const exportCsv = () => {
    const head = ['Lugar', 'Nombre', 'Puntaje', 'Correctas', 'Respondidas', '% de aciertos', ...questions.map((q, i) => `P${i + 1}`)]
    const rows = players.map((p, i) => [
      i + 1, p.name, p.score, p.correct_count, p.answered,
      p.answered ? Math.round((p.correct_count / questions.length) * 100) : 0,
      ...questions.map((q) => { const a = at(p, q); return !a ? '' : a.is_correct ? 'Correcta' : 'Incorrecta' }),
    ])
    const legend = [[], ['Pregunta', 'Texto', 'Respuesta correcta', '% de aciertos'], ...byQ.map((x, i) => [`P${i + 1}`, x.q.prompt, answerText(x.q, x.q.correct), x.pct ?? ''])]
    const safe = title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'informe'
    downloadCsv(`${safe} - informe.csv`, [head, ...rows, ...legend])
  }

  return (
    <>
      <TopBar title={`Informe · ${title}`} sub={date} big={big} setBig={setBig}>
        <button className="pri" onClick={exportCsv}>Descargar Excel (CSV)</button>
        <a className="btn" href={'#/e/' + game.quiz_id}>Volver al cuestionario</a>
      </TopBar>
      <main className="report">
        <section className="kpis">
          <div><b>{players.length}</b><span>participantes</span></div>
          <div><b>{avgPct} %</b><span>de respuestas correctas</span></div>
          <div><b>{questions.length}</b><span>preguntas</span></div>
          {hardest && <div className="wide"><b>P{questions.indexOf(hardest.q) + 1} · {hardest.pct} %</b><span>la más difícil: {hardest.q.prompt}</span></div>}
        </section>

        <h2>Por pregunta</h2>
        <div className="qrep">
          {byQ.map((x, i) => (
            <article key={x.q.id} className="panel">
              <div className="qrhead">
                <span className="badge">P{i + 1} · {TYPES[x.q.type].name}</span>
                <b className={'pct ' + (x.pct === null ? '' : x.pct >= 70 ? 'good' : x.pct >= 40 ? 'mid' : 'low')}>{x.pct === null ? 'Sin respuestas' : `${x.pct} % correctas`}</b>
              </div>
              <p className="qrprompt">{x.q.prompt}</p>
              <div className="pbar"><span style={{ width: `${x.pct || 0}%` }} /></div>
              <p className="note">
                Correcta: <b>{answerText(x.q, x.q.correct)}</b> · {x.ok} de {x.n} acertaron
                {x.avg !== null && ` · ${x.avg.toLocaleString('es-CL', { maximumFractionDigits: 1 })} s en promedio`}
                {x.topWrong && <><br />Error más común: «{x.topWrong[0]}» ({x.topWrong[1]})</>}
              </p>
            </article>
          ))}
        </div>

        <h2>Por estudiante</h2>
        <div className="scroll">
          <table className="matrix">
            <thead>
              <tr><th>#</th><th>Nombre</th><th>Puntaje</th><th>Correctas</th>{questions.map((q, i) => <th key={q.id} title={q.prompt}>P{i + 1}</th>)}</tr>
            </thead>
            <tbody>
              {players.map((p, i) => (
                <tr key={p.id}>
                  <td>{i + 1}</td>
                  <td className="nm">{p.name}</td>
                  <td>{p.score.toLocaleString('es-CL')}</td>
                  <td>{p.correct_count}/{questions.length}</td>
                  {questions.map((q) => {
                    const a = at(p, q)
                    return <td key={q.id} className={!a ? 'na' : a.is_correct ? 'yes' : 'no'} aria-label={!a ? 'sin responder' : a.is_correct ? 'correcta' : 'incorrecta'}>{!a ? '–' : a.is_correct ? '✓' : '✗'}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">El archivo se abre en Excel o Google Sheets, con una fila por estudiante y una columna por pregunta.</p>
      </main>
    </>
  )
}
