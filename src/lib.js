import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export const TYPES = {
  choice: { name: 'Opción múltiple', desc: 'Una o más alternativas correctas.', hint: 'Ej.: ¿Qué significa λόγος?' },
  truefalse: { name: 'Verdadero o falso', desc: 'Una afirmación para evaluar.', hint: 'Ej.: El Nuevo Testamento se escribió en griego koiné.' },
  short: { name: 'Respuesta corta', desc: 'El estudiante escribe la respuesta.', hint: 'Ej.: Escribe en griego la palabra «palabra».' },
}

export const TIMES = [10, 20, 30, 45, 60, 90, 120, 0] // 0 = sin límite

export function newQuestion(type, prompt) {
  if (type === 'choice') return { type, prompt, choices: ['Opción A', 'Opción B', 'Opción C', 'Opción D'], correct: [0], time_limit: 20 }
  if (type === 'truefalse') return { type, prompt, choices: ['Verdadero', 'Falso'], correct: [0], time_limit: 20 }
  return { type, prompt, choices: [], correct: [], time_limit: 30 }
}

// Revisa que la pregunta se pueda jugar
export function problems(q) {
  const p = []
  if (!q.prompt?.trim()) p.push('falta el texto de la pregunta')
  if (q.type === 'choice') {
    if ((q.choices || []).filter((c) => c.trim()).length < 2) p.push('necesita al menos 2 alternativas')
    if (!(q.correct || []).length) p.push('marca al menos una alternativa correcta')
  }
  if (q.type === 'short' && !(q.correct || []).some((c) => c.trim())) p.push('escribe al menos una respuesta aceptada')
  return p
}

export function answerText(q, correct) {
  if (q.type === 'short') return (correct || []).join(' / ')
  return (correct || []).map((i) => q.choices[i]).join(' + ')
}

export const ranking = (players) => [...players].sort((a, b) =>
  b.score - a.score || b.correct_count - a.correct_count ||
  (a.finished_at || '9').localeCompare(b.finished_at || '9') || a.name.localeCompare(b.name, 'es'))

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => ALPHABET[n % ALPHABET.length]).join('')

export const joinUrl = () => `${location.origin}${location.pathname}`
export const codeUrl = (code) => `${joinUrl()}#/j/${code}`
export const shortHost = () => joinUrl().replace(/^https?:\/\//, '').replace(/\/$/, '')
export const go = (hash) => { location.hash = hash }

export const store = {
  get: (k) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } },
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}

export const upsert = (list, row) => {
  const i = list.findIndex((x) => x.id === row.id)
  if (i < 0) return [...list, row]
  const next = list.slice(); next[i] = row; return next
}

// Orden aleatorio estable por estudiante y pregunta (cada uno ve las alternativas en otro orden)
export function shuffled(items, seedText) {
  let h = 2166136261
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const rand = () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

export function useAnonSession(session) {
  const [fail, setFail] = useState(false)
  useEffect(() => {
    if (session) return
    supabase.auth.signInAnonymously().then(({ error }) => { if (error) setFail(true) })
  }, [session])
  return fail
}

// Partida y jugadores en tiempo real
export function useGame(gameId, uid) {
  const [game, setGame] = useState(null)
  const [players, setPlayers] = useState([])
  const [error, setError] = useState(null)
  useEffect(() => {
    if (!uid || !gameId) return
    let alive = true
    ;(async () => {
      const { data: g, error: e } = await supabase.from('games').select('*').eq('id', gameId).maybeSingle()
      if (!alive) return
      if (e || !g) { setError('Esta partida no existe o fue eliminada.'); return }
      setGame(g)
      const { data: p } = await supabase.from('players').select('*').eq('game_id', gameId)
      if (alive) setPlayers(p || [])
    })()
    const ch = supabase.channel('quiz-' + gameId)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` }, (p) => setGame(p.new))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'players', filter: `game_id=eq.${gameId}` }, (p) => setPlayers((ps) => upsert(ps, p.new)))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'players', filter: `game_id=eq.${gameId}` }, (p) => setPlayers((ps) => upsert(ps, p.new)))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'players' }, (p) => setPlayers((ps) => ps.filter((x) => x.id !== p.old.id)))
      .subscribe()
    return () => { alive = false; supabase.removeChannel(ch) }
  }, [gameId, uid])
  return { game, setGame, players, setPlayers, error }
}

export function downloadCsv(filename, rows) {
  const esc = (v) => {
    const s = String(v ?? '')
    return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  const text = '﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ===== Exportar e importar cuestionarios =====
export function exportQuiz(title, questions) {
  const data = {
    app: 'aula-quiz', version: 1, exported_at: new Date().toISOString(), title,
    questions: questions.map((q) => ({ type: q.type, prompt: q.prompt, choices: q.choices, correct: q.correct, time_limit: q.time_limit })),
  }
  const safe = title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'cuestionario'
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url; a.download = `${safe}.aulaquiz.json`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Revisa un archivo importado y devuelve solo las preguntas válidas
export function parseQuizFile(text) {
  let d
  try { d = JSON.parse(text) } catch { throw new Error('El archivo no es un cuestionario válido.') }
  if (!d || d.app !== 'aula-quiz' || !Array.isArray(d.questions)) throw new Error('El archivo no es un cuestionario de Aula Quiz.')
  const title = String(d.title || 'Cuestionario importado').trim().slice(0, 120) || 'Cuestionario importado'
  const ok = []
  let skipped = 0
  for (const q of d.questions) {
    const type = q?.type
    const prompt = typeof q?.prompt === 'string' ? q.prompt.trim().slice(0, 400) : ''
    const tl = Number.isInteger(q?.time_limit) && q.time_limit >= 5 && q.time_limit <= 300 ? q.time_limit : null
    if (!['choice', 'truefalse', 'short'].includes(type) || !prompt) { skipped++; continue }
    if (type === 'short') {
      const correct = (Array.isArray(q.correct) ? q.correct : []).filter((c) => typeof c === 'string' && c.trim()).map((c) => c.trim().slice(0, 120))
      if (!correct.length) { skipped++; continue }
      ok.push({ type, prompt, choices: [], correct, time_limit: tl })
    } else {
      const choices = type === 'truefalse' ? ['Verdadero', 'Falso']
        : (Array.isArray(q.choices) ? q.choices : []).filter((c) => typeof c === 'string' && c.trim()).map((c) => c.trim().slice(0, 160)).slice(0, 6)
      const correct = [...new Set((Array.isArray(q.correct) ? q.correct : []).filter((i) => Number.isInteger(i) && i >= 0 && i < choices.length))].sort()
      if (choices.length < 2 || !correct.length || (type === 'truefalse' && correct.length !== 1)) { skipped++; continue }
      ok.push({ type, prompt, choices, correct, time_limit: tl })
    }
  }
  if (!ok.length) throw new Error('El archivo no tiene preguntas válidas.')
  return { title, questions: ok, skipped }
}
