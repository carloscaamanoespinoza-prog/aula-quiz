import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'

export function TopBar({ title, sub, status, children, big, setBig }) {
  return (
    <header className="top">
      <div className="row">
        <div>
          <h1>{title}</h1>
          {sub && <p>{sub}</p>}
        </div>
        <div className="tools">
          {children}
          {setBig && <button aria-pressed={big} onClick={() => setBig(!big)}>A+ Letra grande</button>}
        </div>
      </div>
      {status && <div className="status" role="status">{status}</div>}
    </header>
  )
}

export function Modal({ onClose, children, label, wide }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    const onCancel = (e) => { e.preventDefault(); onClose() }
    d.addEventListener('cancel', onCancel)
    return () => d.removeEventListener('cancel', onCancel)
  }, [onClose])
  return (
    <dialog ref={ref} aria-label={label} className={wide ? 'wide' : ''}>
      <div className="dl">{children}</div>
    </dialog>
  )
}

export function ConfirmDialog({ title, text, okLabel, onOk, onClose }) {
  return (
    <Modal onClose={onClose} label={title}>
      <h3>{title}</h3>
      <p style={{ margin: 0 }}>{text}</p>
      <div className="acts">
        <button type="button" onClick={onClose}>Cancelar</button>
        <button type="button" className="pri danger" onClick={onOk}>{okLabel}</button>
      </div>
    </Modal>
  )
}

export function QR({ text, size = 320 }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    QRCode.toDataURL(text, { width: size, margin: 1 }).then(setSrc).catch(() => setSrc(''))
  }, [text, size])
  return src ? <img src={src} width={size} height={size} alt={'Código QR para entrar: ' + text} className="qr" /> : null
}

export function Center({ children }) {
  return <div className="center">{children}</div>
}
