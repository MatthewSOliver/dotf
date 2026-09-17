import QRCode from 'qrcode'
import { BrowserQRCodeReader } from '@zxing/browser'
import { useEffect, useRef, useState } from 'react'
import { decodeFrame, encodeFrame, FountainEncoder, PeelingDecoder } from './lib/fountain'
import { encrypt, maybeCompress } from './lib/crypto'
import './App.css'

type Mode = 'send' | 'receive'

export default function App() {
  const [mode, setMode] = useState<Mode>('send')
  return <main className="app">
    <RisoCursor />
    <header className="header">
      <button className="wordmark" onClick={() => setMode('send')}>decimen</button>
      <nav aria-label="Transfer mode">
        <button className={mode === 'send' ? 'active' : ''} onClick={() => setMode('send')}>Send</button>
        <button className={mode === 'receive' ? 'active' : ''} onClick={() => setMode('receive')}>Receive</button>
      </nav>
    </header>
    {mode === 'send' ? <Sender /> : <Receiver />}
  </main>
}

function RisoCursor() {
  const cursor = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const interactive = 'button,input,select,label,summary,output,progress,video,[role="button"]'
    const move = (event: PointerEvent) => {
      const element = event.target as Element | null
      const active = Boolean(element?.closest(interactive))
      const textEntry = Boolean(element?.closest('input[type="text"],input[type="password"],textarea'))
      cursor.current?.classList.toggle('interactive', active)
      cursor.current?.classList.toggle('text-entry', textEntry)
      if (cursor.current) cursor.current.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`
    }
    const down = () => cursor.current?.classList.add('pressed')
    const up = () => cursor.current?.classList.remove('pressed')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up) }
  }, [])
  return <span ref={cursor} className="riso-cursor-layer" aria-hidden="true"><img className="cursor-arrow" src="/riso-cursor.svg?v=2" /><img className="cursor-hand" src="/riso-cursor-pointer.svg?v=2" /><img className="cursor-text" src="/riso-cursor-text.svg?v=1" /></span>
}

function Sender() {
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState<'idle' | 'preparing' | 'live'>('idle')
  const [qr, setQr] = useState('')
  const [fps, setFps] = useState(24)
  const [metrics, setMetrics] = useState({ seed: 0, count: 0, blocks: 0, compressed: false })
  const clock = useRef<number | undefined>(undefined)
  const encoder = useRef<FountainEncoder | undefined>(undefined)
  const session = useRef(0)

  useEffect(() => () => window.clearInterval(clock.current), [])
  const stop = () => { window.clearInterval(clock.current); setQr(''); setStatus('idle') }
  const begin = async () => {
    if (!file || (password.length > 0 && password.length < 8)) return
    setStatus('preparing')
    const source = new Uint8Array(await file.arrayBuffer())
    const packed = maybeCompress(source)
    encoder.current = new FountainEncoder(password ? await encrypt(packed.data, password) : packed.data, 512)
    session.current = crypto.getRandomValues(new Uint32Array(1))[0]
    let seed = crypto.getRandomValues(new Uint32Array(1))[0]
    let count = 0
    const next = async () => {
      seed = (seed + 0x9e3779b9) >>> 0
      const pair = count % 30 === 0
      const payload = pair ? new TextEncoder().encode(JSON.stringify({ name: file.name.slice(0, 36), v: 1 })) : encoder.current!.droplet(seed)
      const frame = encodeFrame({ pair, sessionId: session.current, seed, blocks: encoder.current!.blocks, blockSize: 512, payload })
      setQr(await QRCode.toDataURL(frame, { errorCorrectionLevel: 'M', margin: 4, scale: 8, color: { dark: '#4c3b83', light: '#ffffff' } }))
      count++
      setMetrics({ seed, count, blocks: encoder.current!.blocks, compressed: packed.compressed })
    }
    await next()
    clock.current = window.setInterval(() => void next(), 1000 / fps)
    setStatus('live')
  }

  return <section className={'workspace sender-state-' + status}>
    <h1>Send a file</h1>
    <div className="send-layout">
      <section className="panel form-panel">
        <div className="section-label"><span>File</span><span className={status === 'live' ? 'status sending' : 'status'}>{status === 'live' ? 'Sending' : 'Ready'}</span></div>
        <label className={'file-picker ' + (file ? 'selected' : '')}>
          <input type="file" onChange={event => setFile(event.target.files?.[0] ?? null)} />
          <strong>{file ? file.name : 'Choose a file'}</strong>
          <small>{file ? `${(file.size / 1024).toFixed(1)} KB` : 'Select a file from this device'}</small>
        </label>
        <div className="fields">
          <label>Passphrase (optional)<input type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="8 characters minimum to encrypt" /></label>
          <label>QR size<select defaultValue="512"><option value="256">Small</option><option value="512">Medium</option><option value="768">Large</option></select></label>
        </div>
        <section className="options" aria-label="Transmission options">
          <div className="options-heading"><span>Transmission speed</span><output>{fps} fps</output></div>
          <label className="range"><span>Frame rate</span><input type="range" min="12" max="30" value={fps} onChange={event => setFps(+event.target.value)} /><span className="range-scale"><small>Higher stability</small><small>Higher speed</small></span></label>
        </section>
        <button className="primary" disabled={!file || (password.length > 0 && password.length < 8) || status === 'preparing'} onClick={status === 'live' ? stop : begin}>
          {status === 'live' ? 'Stop sending' : status === 'preparing' ? 'Preparing…' : 'Start sending'}
        </button>
      </section>
      <section className="qr-panel">
        {qr ? <img src={qr} alt="Animated encrypted Decimen QR code" /> : <div className="qr-placeholder">QR code appears here</div>}
        <div className="qr-meta"><span>{status === 'live' ? `Seed ${metrics.seed.toString(16)}` : 'Not sending'}</span><span>{status === 'live' ? `${metrics.count} frames · ${metrics.blocks} blocks` : 'Encrypted transfer'}</span></div>
      </section>
    </div>
  </section>
}

function Receiver() {
  const [status, setStatus] = useState<'idle' | 'scanning' | 'complete' | 'error'>('idle')
  const [message, setMessage] = useState('Start the camera, then point it at a Decimen QR code.')
  const [stats, setStats] = useState({ got: 0, solved: 0, total: 0 })
  const video = useRef<HTMLVideoElement>(null)
  const reader = useRef<BrowserQRCodeReader | undefined>(undefined)
  const decoder = useRef<PeelingDecoder | undefined>(undefined)
  const start = async () => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setStatus('error'); setMessage('Camera access requires HTTPS, or localhost on this computer.'); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false })
      if (video.current) { video.current.srcObject = stream; await video.current.play() }
      reader.current = new BrowserQRCodeReader()
      setStatus('scanning'); setMessage('Looking for a QR code.')
      reader.current.decodeFromVideoElement(video.current!, result => {
        const frame = result && decodeFrame(result.getText())
        if (!frame || frame.pair) return
        if (!decoder.current || decoder.current.blocks !== frame.blocks) decoder.current = new PeelingDecoder(frame.blocks, frame.blockSize)
        decoder.current.add(frame.seed, frame.payload)
        setStats({ got: decoder.current.received, solved: Math.round(decoder.current.progress * frame.blocks), total: frame.blocks })
        setMessage(decoder.current.complete ? 'Transfer recovered. Enter the passphrase to unlock.' : `${decoder.current.received} frames received.`)
        if (decoder.current.complete) setStatus('complete')
      })
    } catch { setStatus('error'); setMessage('Camera access was not available. Check browser permissions and try again.') }
  }
  const stop = () => { (video.current?.srcObject as MediaStream | null)?.getTracks().forEach(track => track.stop()); setStatus('idle') }
  const percent = stats.total ? Math.round(stats.solved / stats.total * 100) : 0
  return <section className={'workspace receiver-state-' + status}>
    <h1>Receive a file</h1>
    <div className="receive-layout">
      <section className="camera-panel panel">
        <video ref={video} muted playsInline />
        <div className="camera-status"><span className={status === 'scanning' ? 'status sending' : 'status'}>{status === 'scanning' ? 'Camera on' : status === 'complete' ? 'Complete' : 'Camera off'}</span><span>{message}</span></div>
        <button className="primary camera-button" onClick={status === 'scanning' ? stop : start}>{status === 'scanning' ? 'Stop camera' : 'Start camera'}</button>
      </section>
      <section className="panel progress-panel">
        <div className="section-label"><span>Progress</span><span>{percent}%</span></div>
        <progress value={percent} max="100" />
        <dl><div><dt>Blocks solved</dt><dd>{stats.solved} / {stats.total || '—'}</dd></div><div><dt>Frames received</dt><dd>{stats.got}</dd></div></dl>
        <div className="blocks" aria-label="Recovery progress">{Array.from({ length: 100 }, (_, index) => <i key={index} className={index < percent ? 'done' : ''} />)}</div>
      </section>
    </div>
  </section>
}
