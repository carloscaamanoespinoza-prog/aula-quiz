import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useAnonSession, useGame, ranking, shuffled, answerText, go } from './lib'
import { Center } from './components.jsx'

export default function Play({ id, session, big, setBig }) {
  const fail = useAnonSession(session)
  const uid = session?.user?.id
  const { game, players, error } = useGame(id, uid)
  const me = players.find((p) => p.user_id === uid)
  const [questions, setQuestions] = useState(null)
  const [answered, setAnswered] = useState(null) // Set de preguntas ya respondidas
  const [feedback, setFeedback] = useState(null)
  const [msg, setMsg] = useState('')

  // Cuando la partida comienza: preguntas (sin respuestas correctas) y mis intentos anteriores
  useEffect(() => {
    if (!game || game.status === 'lobby' || !me || questions) return
    ;(async () => {
      const [{ data: qs, error: e1 }, { data: at }] = await Promise.all([
        supabase.rpc('get_game_questions', { p_game: id }),
        supabase.from('attempts').select('question_id,answered_at').eq('player_id', me.id),
      ])
      if (e1) { setMsg('No se pudieron cargar las preguntas.'); return }
      setQuestions(qs || [])
      setAnswered(new Set((at || []).filter((a) => a.answered_at).map((a) => a.question_id)))
    })()
  }, [game?.status, me?.id])

  if (fail) return <Center><h1>Aula Quiz</h1><p>No se pudo conectar. Revisa tu conexión.</p></Center>
  if (error) return <Center><h1>Aula Quiz</h1><p>{error}</p><a href="#/">Volver</a></Center>
  if (!game) return <Center><p>Conectando…</p></Center>
  if (players.length && !me) {
    return <Center><h1>Aula Quiz</h1><p>No estás inscrito en esta partida.</p><button className="pri" onClick={() => go('#/j/' + game.code)}>Entrar con mi nombre</button></Center>
  }
  if (!me) return <Center><p>Conectando…</p></Center>

  const total = questions?.length || 0
  const current = questions && answered ? questions.find((q) => !answered.has(q.id)) : null
  const finished = questions && answered && !current
  const rank = ranking(players).findIndex((p) => p.id === me.id) + 1

  let body
  if (game.status === 'lobby') {
    body = (
      <div className="wait">
        <h2>¡Estás dentro, {me.name.split(' ')[0]}!</h2>
        <p>Espera a que tu docente comience el juego.</p>
        <p className="note">{players.length} {players.length === 1 ? 'participante' : 'participantes'} en la sala</p>
      </div>
    )
  } else if (feedback) {
    body = <Feedback fb={feedback} me={me} last={!current} onNext={() => setFeedback(null)} />
  } else if (game.status === 'ended' || finished) {
    body = <Final me={me} rank={rank} count={players.length} total={total} ended={game.status === 'ended' && !finished} />
  } else if (!questions) {
    body = <Center><p>Cargando preguntas…</p></Center>
  } else {
    body = (
      <Question key={current.id} q={current} n={questions.indexOf(current) + 1} total={total} gameId={id} me={me}
        onDone={(fb) => { setAnswered((s) => new Set(s).add(current.id)); setFeedback({ ...fb, q: current }) }}
        onSkip={() => setAnswered((s) => new Set(s).add(current.id))}
        onError={setMsg} />
    )
  }

  return (
    <div className="part">
      <header className="ptop">
        <span>{me.name}</span>
        <span className="pscore">{me.score.toLocaleString('es-CL')} pts</span>
        <button className="ghost" aria-pressed={big} onClick={() => setBig(!big)}>A+</button>
      </header>
      <main className="pmain">
        {body}
        {msg && <p className="err" role="alert">{msg}</p>}
      </main>
    </div>
  )
}

function Question({ q, n, total, gameId, me, onDone, onSkip, onError }) {
  const [left, setLeft] = useState(null)
  const [ready, setReady] = useState(false)
  const [picked, setPicked] = useState([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const sent = useRef(false)
  const deadline = useRef(null)

  const order = useMemo(() => {
    const idx = q.choices.map((_, i) => i)
    return q.type === 'choice' ? shuffled(idx, me.id + q.id) : idx
  }, [q.id])

  const submit = async (answer) => {
    if (sent.current) return
    sent.current = true
    setBusy(true)
    const { data, error } = await supabase.rpc('submit_answer', { p_game: gameId, p_question: q.id, p_answer: answer })
    setBusy(false)
    if (error) {
      if (/already_answered/.test(error.message)) return onSkip()
      if (/not_running/.test(error.message)) return onError('El docente terminó el juego.')
      sent.current = false
      return onError('No se pudo enviar tu respuesta. Intenta de nuevo.')
    }
    onDone({ ...data, timeout: answer === null })
  }

  // Abrir la pregunta en el servidor (ahí empieza a contar el tiempo)
  useEffect(() => {
    let alive = true
    supabase.rpc('open_question', { p_game: gameId, p_question: q.id }).then(({ data, error }) => {
      if (!alive) return
      if (error) return onError(/not_running/.test(error.message) ? 'El docente terminó el juego.' : 'No se pudo abrir la pregunta.')
      if (data.answered) return onSkip()
      if (data.seconds_left !== null) {
        deadline.current = Date.now() + data.seconds_left * 1000
        setLeft(Math.ceil(data.seconds_left))
      }
      setReady(true)
    })
    return () => { alive = false }
  }, [q.id])

  useEffect(() => {
    if (!ready || deadline.current === null) return
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))
      setLeft(s)
      if (s <= 0) { clearInterval(t); submit(null) }
    }, 250)
    return () => clearInterval(t)
  }, [ready])

  if (!ready) return <p className="note">Preparando la pregunta…</p>

  const toggle = (i) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))

  return (
    <div className="qplay">
      <div className="qmeta">
        <span>Pregunta {n} de {total}</span>
        {left !== null && <span className={'timer' + (left <= 5 ? ' low' : '')} aria-live="polite">⏱ {left} s</span>}
      </div>
      {left !== null && q.time_limit && <div className="tbar"><div style={{ width: `${(left / q.time_limit) * 100}%` }} /></div>}
      <h2 className="prompt">{q.prompt}</h2>

      {q.type === 'short' ? (
        <form className="answer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) submit(text.trim()) }}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={120} autoFocus placeholder="Escribe tu respuesta" aria-label="Tu respuesta" />
          <button className="pri big" disabled={busy || !text.trim()}>Responder</button>
        </form>
      ) : q.multi ? (
        <>
          <p className="note">Hay más de una respuesta correcta: marca todas las que correspondan.</p>
          <div className="choices">
            {order.map((i, k) => (
              <button key={i} className={'opt k' + (k % 4)} aria-pressed={picked.includes(i)} disabled={busy} onClick={() => toggle(i)}>
                <span className="box">{picked.includes(i) ? '✓' : ''}</span>{q.choices[i]}
              </button>
            ))}
          </div>
          <button className="pri big wide" disabled={busy || !picked.length} onClick={() => submit(picked)}>Responder</button>
        </>
      ) : (
        <div className={q.type === 'truefalse' ? 'choices tf' : 'choices'}>
          {order.map((i, k) => (
            <button key={i} className={'opt k' + (q.type === 'truefalse' ? (i === 0 ? 'v' : 'f') : k % 4)} disabled={busy} onClick={() => submit([i])}>
              {q.choices[i]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Feedback({ fb, me, last, onNext }) {
  const timeout = !fb.is_correct && fb.points === 0 && fb.timeout
  return (
    <div className={'fb ' + (fb.is_correct ? 'ok' : 'bad')} role="status">
      <div className="fbicon" aria-hidden="true">{fb.is_correct ? '✓' : '✗'}</div>
      <h2>{fb.is_correct ? '¡Correcto!' : timeout ? 'Se acabó el tiempo' : 'Incorrecto'}</h2>
      <p className="pts">{fb.is_correct ? `+${fb.points.toLocaleString('es-CL')} puntos` : '0 puntos'}</p>
      {!fb.is_correct && <p>Respuesta correcta: <b>{answerText(fb.q, fb.correct)}</b></p>}
      <p className="note">Llevas {me.score.toLocaleString('es-CL')} puntos</p>
      <button className="pri big wide" onClick={onNext} autoFocus>{last ? 'Ver mi resultado' : 'Siguiente pregunta →'}</button>
    </div>
  )
}

function Final({ me, rank, count, total, ended }) {
  return (
    <div className="final">
      {ended && <p className="banner">Tu docente terminó el juego.</p>}
      <p className="note">Tu resultado</p>
      <div className="bigscore">{me.score.toLocaleString('es-CL')}<span>puntos</span></div>
      <p className="stats">{me.correct_count} de {total} correctas</p>
      {rank > 0 && <p className="rank">Vas en el lugar <b>{rank}</b> de {count}</p>}
      {!ended && <p className="note">El ranking se actualiza mientras tus compañeros terminan.</p>}
    </div>
  )
}
