import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useGame, ranking, codeUrl, shortHost, go } from './lib'
import { Modal, ConfirmDialog, QR, Center } from './components.jsx'

export default function Live({ id, session }) {
  const uid = session?.user?.id
  const { game, setGame, players, setPlayers, error } = useGame(id, uid)
  const [quiz, setQuiz] = useState(null)
  const [total, setTotal] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!game) return
    supabase.from('quizzes').select('title').eq('id', game.quiz_id).maybeSingle().then(({ data }) => setQuiz(data))
    supabase.from('quiz_questions').select('id', { count: 'exact', head: true }).eq('quiz_id', game.quiz_id).then(({ count }) => setTotal(count || 0))
  }, [game?.quiz_id])

  if (error) return <Center><p>{error}</p><a href="#/docente">Volver</a></Center>
  if (!game) return <Center><p>Cargando…</p></Center>
  if (game.owner_id !== uid) return <Center><p>Solo el docente dueño puede dirigir esta partida.</p><a href="#/docente">Ingresar como docente</a></Center>

  const setStatus = async (status) => {
    const patch = status === 'running' ? { status, started_at: new Date().toISOString() } : { status, ended_at: new Date().toISOString() }
    setGame((g) => ({ ...g, ...patch }))
    const { error } = await supabase.from('games').update(patch).eq('id', id)
    if (error) setMsg('No se pudo actualizar la partida. Revisa tu conexión.')
  }
  const kick = async (p) => {
    setPlayers((ps) => ps.filter((x) => x.id !== p.id))
    await supabase.from('players').delete().eq('id', p.id)
  }

  const ranked = ranking(players)
  const done = players.filter((p) => p.finished_at).length
  const title = quiz?.title || 'Aula Quiz'

  const joinBar = (
    <div className="joinbar">
      <span>Entra a <b>{shortHost()}</b> y escribe el código</span>
      <b className="code">{game.code}</b>
      <button className="ghost light" onClick={() => setDialog('qr')}>Mostrar QR</button>
    </div>
  )

  return (
    <div className="stage">
      {game.status !== 'ended' && joinBar}

      {game.status === 'lobby' && (
        <main className="lobby">
          <h1>{title}</h1>
          <div className="lobbygrid">
            <div className="qrside">
              <QR text={codeUrl(game.code)} size={260} />
              <b className="code big">{game.code}</b>
            </div>
            <div className="names">
              <h2>{players.length} {players.length === 1 ? 'participante' : 'participantes'}</h2>
              {players.length === 0 && <p className="note">Esperando que se unan…</p>}
              <ul className="chips">
                {[...players].sort((a, b) => a.joined_at.localeCompare(b.joined_at)).map((p) => (
                  <li key={p.id}>{p.name}<button className="x" onClick={() => kick(p)} aria-label={'Quitar a ' + p.name} title="Quitar">×</button></li>
                ))}
              </ul>
            </div>
          </div>
          <div className="lobbyacts">
            <button className="pri huge" disabled={!players.length} onClick={() => setStatus('running')}>Comenzar ({players.length})</button>
          </div>
        </main>
      )}

      {game.status === 'running' && (
        <main className="lbstage">
          <div className="boardhead">
            <h1>{title}</h1>
            <p>{done} de {players.length} terminaron · {total} preguntas</p>
          </div>
          <Leaderboard ranked={ranked} total={total} />
        </main>
      )}

      {game.status === 'ended' && (
        <main className="lbstage">
          <div className="boardhead"><h1>Resultados · {title}</h1></div>
          <Podium ranked={ranked} />
          <Leaderboard ranked={ranked} total={total} />
        </main>
      )}

      <footer className="controls">
        <div className="grp info"><span>{game.status === 'lobby' ? 'Sala de espera' : game.status === 'running' ? '● Juego en curso' : 'Juego terminado'}</span></div>
        <div className="grp">
          {game.status === 'running' && <button className="pri" onClick={() => setDialog('end')}>Terminar juego</button>}
          {game.status === 'ended' && <button className="pri" onClick={() => go('#/r/' + id)}>Ver informe</button>}
          <button onClick={() => go('#/e/' + game.quiz_id)}>Volver al cuestionario</button>
        </div>
      </footer>
      {msg && <div className="toast" role="alert" onClick={() => setMsg('')}>{msg}</div>}

      {dialog === 'qr' && (
        <Modal onClose={() => setDialog(null)} label="Código QR" wide>
          <div className="qrbox">
            <QR text={codeUrl(game.code)} size={360} />
            <p>Escanea con la cámara, o entra a <b>{shortHost()}</b> y escribe</p>
            <b className="code big">{game.code}</b>
          </div>
          <div className="acts"><button className="pri" onClick={() => setDialog(null)}>Cerrar</button></div>
        </Modal>
      )}
      {dialog === 'end' && (
        <ConfirmDialog title="¿Terminar el juego?" okLabel="Terminar"
          text={`${players.length - done} participante(s) aún no terminan. Al terminar, ya no podrán responder.`}
          onOk={() => { setDialog(null); setStatus('ended') }} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}

function Leaderboard({ ranked, total }) {
  if (!ranked.length) return <p className="note center">Sin participantes.</p>
  return (
    <ol className="lb">
      {ranked.map((p, i) => (
        <li key={p.id} className={i < 3 ? "tp t" + i : ""}>
          <span className="pos">{i + 1}</span>
          <span className="nm">{p.name}</span>
          <span className="prog" title={`${p.answered} de ${total} respondidas`}>
            <span className="pt"><span style={{ width: `${total ? (p.answered / total) * 100 : 0}%` }} /></span>
            <small>{p.finished_at ? 'terminó' : `${p.answered}/${total}`}</small>
          </span>
          <span className="sc">{p.score.toLocaleString('es-CL')}</span>
        </li>
      ))}
    </ol>
  )
}

function Podium({ ranked }) {
  const top = ranked.slice(0, 3)
  if (!top.length) return null
  const order = [top[1], top[0], top[2]].filter(Boolean)
  return (
    <div className="podium">
      {order.map((p) => {
        const place = ranked.indexOf(p) + 1
        return (
          <div key={p.id} className={'step s' + place}>
            <span className="pn">{p.name}</span>
            <span className="ps">{p.score.toLocaleString('es-CL')} pts</span>
            <div className="block">{place}°</div>
          </div>
        )
      })}
    </div>
  )
}
