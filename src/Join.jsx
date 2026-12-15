import { useState } from 'react'
import { supabase } from './supabase'
import { go, store, useAnonSession } from './lib'

export default function Join({ session, initialCode }) {
  const fail = useAnonSession(session)
  const [code, setCode] = useState(initialCode)
  const [name, setName] = useState(() => store.get('aq-name') || '')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const enter = async (e) => {
    e.preventDefault()
    const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    const nm = name.trim().replace(/\s+/g, ' ')
    if (clean.length !== 6) { setMsg('El código tiene 6 letras o números.'); return }
    if (!nm) { setMsg('Escribe tu nombre y apellido.'); return }
    setBusy(true); setMsg('')
    const { data: g } = await supabase.from('games').select('id,status').eq('code', clean).maybeSingle()
    if (!g) { setBusy(false); setMsg('No encontramos ese código. Revísalo con tu docente.'); return }
    const uid = session.user.id
    const { data: mine } = await supabase.from('players').select('id').eq('game_id', g.id).eq('user_id', uid).maybeSingle()
    if (!mine) {
      if (g.status === 'ended') { setBusy(false); setMsg('Esta partida ya terminó.'); return }
      const { error } = await supabase.from('players').insert({ game_id: g.id, name: nm })
      if (error) { setBusy(false); setMsg('No se pudo entrar a la partida. Intenta de nuevo.'); return }
    }
    store.set('aq-name', nm)
    setBusy(false)
    go('#/g/' + g.id)
  }

  return (
    <main className="join">
      <h1>Aula Quiz</h1>
      <p className="lead">Escribe el código de la pantalla y tu nombre.</p>
      <form onSubmit={enter} className="joinform2">
        <label>Código
          <input className="codein" value={code} maxLength={7} autoComplete="off" autoCapitalize="characters"
            placeholder="ABC123" onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </label>
        <label>Tu nombre y apellido
          <input value={name} maxLength={40} autoComplete="name" placeholder="Ej.: Ana Pérez" onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="pri big" disabled={busy || !session}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
      {msg && <p className="err" role="alert">{msg}</p>}
      {fail && <p className="err">No se pudo conectar. Revisa tu conexión a internet.</p>}
      <p className="note">Tu nombre aparecerá en el ranking de la clase. No necesitas crear una cuenta.</p>
      <a className="small-link" href="#/docente">¿Eres docente? Ingresa aquí</a>
    </main>
  )
}
