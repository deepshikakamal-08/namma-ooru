// Beep -> wait 0.5 s -> record with MediaRecorder (keeps recorder.mimeType).

export interface Recorded { blob: Blob; mimeType: string }
export interface Recording { stop: () => Promise<Recorded> }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function beep(ctx: AudioContext) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = 880
  gain.gain.value = 0.2
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start()
  await sleep(150)
  osc.stop()
  await ctx.close()
}

// Call this straight from a tap handler.
export async function startRecording(): Promise<Recording> {
  // Create the audio context first, inside the tap, so the phone allows the beep.
  const ctx = new AudioContext()
  await ctx.resume()
  // Asks for microphone permission the first time.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })

  await beep(ctx)
  await sleep(500)

  const chunks: BlobPart[] = []
  const rec = new MediaRecorder(stream)
  rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }

  const done = new Promise<Recorded>((resolve, reject) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      const mimeType = rec.mimeType || 'audio/webm'
      resolve({ blob: new Blob(chunks, { type: mimeType }), mimeType })
    }
    rec.onerror = (e) => reject(e)
  })

  rec.start()
  return {
    stop: () => {
      if (rec.state !== 'inactive') rec.stop()
      return done
    },
  }
}
