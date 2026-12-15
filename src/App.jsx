import { useEffect, useState } from 'react'
import { supabase, configured } from './supabase'
import { store } from './lib'
import { Center } from './components.jsx'
import Join from './Join.jsx'
import Play from './Play.jsx'
import Teacher from './Teacher.jsx'
import Editor from './Editor.jsx'
import Live from './Live.jsx'
import Report from './Report.jsx'

function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const f = () => setHash(location.hash)
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return hash
}

const ID = '([0-9a-f-]{36})'

export default function App() {
  const hash = useHash()
  const [session, setSession] = useState(undefined)
  const [big, setBig] = useState(() => store.get('aq-big') === '1')

  useEffect(() => {
    document.documentElement.classList.toggle('big', big)
    store.set('aq-big', big ? '1' : '')
  }, [big])

  useEffect(() => {
    if (!configured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => subscription.unsubscribe()
  }, [])

  if (!configured) return <Center><h1>Aula Quiz</h1><p>Falta conectar Supabase. Revisa las variables <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_KEY</code>.</p></Center>
  if (session === undefined) return <Center><p>Cargando…</p></Center>

  const ui = { session, big, setBig }
  const route = (prefix) => hash.match(new RegExp(`^#/${prefix}/${ID}$`, 'i'))?.[1]
  let id
  if ((id = route('g'))) return <Play key={id} id={id} {...ui} />
  if ((id = route('e'))) return <Editor key={id} id={id} {...ui} />
  if ((id = route('live'))) return <Live key={id} id={id} {...ui} />
  if ((id = route('r'))) return <Report key={id} id={id} {...ui} />
  if (hash === '#/docente') return <Teacher {...ui} />
  const m = hash.match(/^#\/j\/([A-Za-z0-9]{6})$/)
  return <Join key={m ? m[1] : 'home'} initialCode={m ? m[1].toUpperCase() : ''} {...ui} />
}
