// Read text aloud: Sarvam voice from our backend (natural Tamil); phone's own voice if that fails.
import { api, type Lang } from "../api";

let current: HTMLAudioElement | null = null;
const cache = new Map<string, string>();

export function stopSpeaking() {
  current?.pause();
  current = null;
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
}

export async function speak(text: string, lang: Lang): Promise<void> {
  stopSpeaking();
  const key = lang + "|" + text;
  try {
    let src = cache.get(key);
    if (!src) {
      const r = await api.speak(text.slice(0, 1400), lang);
      src = "data:audio/wav;base64," + r.audio_base64;
      cache.set(key, src);
    }
    const a = new Audio(src);
    current = a;
    await a.play();
  } catch {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === "ta" ? "ta-IN" : "en-IN";
      window.speechSynthesis.speak(u);
    } catch { /* no voice available */ }
  }
}
