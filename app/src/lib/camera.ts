import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

export type CameraResult =
  | { kind: "photo"; dataUrl: string }
  | { kind: "cancelled" }
  | { kind: "denied" }
  | { kind: "use-file-input" }; // web only: caller should open its <input capture="environment">

/**
 * Native (APK): opens the device camera only. There is no gallery option
 * (CameraSource.Camera, saveToGallery: false).
 * Web: returns "use-file-input". A browser cannot fully block the gallery,
 * only the APK can, so the web path stays a best-effort fallback.
 */
export async function takePhoto(): Promise<CameraResult> {
  if (!Capacitor.isNativePlatform()) return { kind: "use-file-input" };

  try {
    const photo = await Camera.getPhoto({
      source: CameraSource.Camera,
      resultType: CameraResultType.DataUrl,
      quality: 85,
      width: 1600,
      correctOrientation: true,
      saveToGallery: false,
    });
    return photo.dataUrl ? { kind: "photo", dataUrl: photo.dataUrl } : { kind: "cancelled" };
  } catch (err) {
    const msg = String((err as { message?: string })?.message ?? err).toLowerCase();
    if (msg.includes("cancel")) return { kind: "cancelled" };
    if (msg.includes("permission") || msg.includes("denied")) return { kind: "denied" };
    throw err;
  }
}

/** Turn the camera's data URL into a File so the existing quality check + upload code can reuse it. */
export async function dataUrlToFile(dataUrl: string, name = "photo.jpg"): Promise<File> {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], name, { type: blob.type || "image/jpeg" });
}
