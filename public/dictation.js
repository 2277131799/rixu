let nextId = 0
const android = window.rixuAndroidVoice
const listeners = { recognition: null, playback: null }

if (android) {
  window.rixuAndroidVoiceEvent = (channel, id, state, text) => {
    const listener = listeners[channel]
    if (listener?.id === id) listener.receive(state, text)
  }
}

const dataURL = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = () => reject(new Error('读取语音失败。'))
  reader.readAsDataURL(blob)
})

export const nativePlayback = android && (async (blob, signal, started) => {
  const encoded = (await dataURL(blob)).split(',')[1]
  if (signal.aborted) return
  const id = ++nextId
  let cancel
  await new Promise((resolve, reject) => {
    cancel = () => { android.stopPlayback(id); resolve() }
    listeners.playback = { id, receive(state, value) {
      if (state === 'started') started()
      else if (state === 'error') reject(new Error(value))
      else if (state === 'ended') resolve()
    } }
    signal.addEventListener('abort', cancel, { once: true })
    android.play(id, encoded)
  }).finally(() => {
    signal.removeEventListener('abort', cancel)
    if (listeners.playback?.id === id) listeners.playback = null
  })
})

export function createDictation({ state, result }) {
  let current
  const update = (mode, message) => state(mode, message)
  function finish(run, text, error) {
    if (current !== run) return
    current = null
    clearTimeout(run.timer)
    if (text) result(text.slice(0, 300))
    update('idle', error || (text ? '已填入指令，可修改后发送。' : ''))
  }

  function cancel() {
    const run = current
    if (!run) return
    finish(run)
    run.controller.abort()
    run.stream?.getTracks().forEach((track) => track.stop())
    if (run.native) {
      listeners.recognition = null
      android.endRecognition(run.id, true)
    }
  }

  async function record(run) {
    const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((type) => window.MediaRecorder?.isTypeSupported(type))
    if (!mime || !navigator.mediaDevices?.getUserMedia) throw new Error('当前设备不支持录音。可用系统或键盘的语音输入。')
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } })
    run.stream = stream
    if (current !== run) { stream.getTracks().forEach((track) => track.stop()); return }
    try {
      const recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 48000 })
      const chunks = []
      run.recorder = recorder
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => { stream.getTracks().forEach((track) => track.stop()); finish(run, '', '录音中断，请重试。') }
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop())
        if (current !== run) return
        const clip = new Blob(chunks, { type: mime.split(';')[0] })
        if (!clip.size) { finish(run, '', '没有录到语音，请重试。'); return }
        update('processing', '正在识别…')
        try {
          const response = await fetch('api/secretary/transcribe', { method: 'POST', body: clip, signal: run.controller.signal })
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || '语音识别失败。')
          finish(run, data.text)
        } catch (error) { finish(run, '', error.message) }
      }
      recorder.start()
      run.timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop() }, 25000)
      update('listening', '正在录音，再点一次开始识别。')
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop())
      throw error
    }
  }

  async function toggle(useBailian) {
    if (current) {
      if (current.native && current.listening) { current.listening = false; android.endRecognition(current.id, false); update('processing', '正在识别…') }
      else if (current.recorder?.state === 'recording') { current.recorder.stop(); update('processing', '正在识别…') }
      return
    }
    if (!useBailian && !android) {
      update('idle', '请等系统开始聆听。也可按 Win + H 打开语音输入。')
      if (!await window.rixuDesktop?.dictate()) update('idle', '光标已放入指令框，按 Win + H 开始系统语音输入。')
      return
    }
    const run = { id: ++nextId, native: !useBailian, controller: new AbortController() }
    current = run
    update('starting', '正在打开麦克风…')
    if (run.native) {
      listeners.recognition = { id: run.id, receive(mode, value) {
        if (current !== run) return
        if (mode === 'ready') { run.listening = true; update('listening', '正在聆听，说完可再点一次。') }
        else if (mode === 'processing') { run.listening = false; update('processing', '正在识别…') }
        else { listeners.recognition = null; finish(run, mode === 'result' ? value : '', mode === 'error' ? value : '') }
      } }
      android.recognize(run.id)
      return
    }
    try { await record(run) }
    catch (error) { finish(run, '', error.name === 'NotAllowedError' ? '请在系统设置中允许日序使用麦克风。' : error.message) }
  }
  return { toggle, cancel }
}
