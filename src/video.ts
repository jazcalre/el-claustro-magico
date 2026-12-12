// Achica un video en el celular antes de subirlo (no importa la resolución: es para el Diario y la tele).
// Reproduce el video sin sonido por parlante, lo dibuja en un canvas más chico y lo vuelve a grabar con MediaRecorder.
// Si el navegador no puede, devuelve el archivo original.

const pickMime = () => {
  const opts = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return opts.find(t => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t));
};

export async function compressVideo(file: File | Blob, maxSide = 720, bitrate = 1_800_000): Promise<Blob> {
  const mime = pickMime();
  const canvas = document.createElement('canvas');
  if (!mime || typeof (canvas as any).captureStream !== 'function') return file;
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.src = url; v.playsInline = true; v.preload = 'auto'; (v as any).disablePictureInPicture = true;
  v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
  // iPhone: el video tiene que estar en la página (aunque sea invisible) para que avance y se pueda dibujar.
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
  document.body.appendChild(v);
  let ac: AudioContext | undefined;
  try {
    await new Promise<void>((ok, bad) => { v.onloadedmetadata = () => ok(); v.onerror = () => bad(new Error('video')); });
    const s = Math.min(1, maxSide / Math.max(v.videoWidth || maxSide, v.videoHeight || maxSide));
    canvas.width = Math.max(2, Math.round((v.videoWidth || 640) * s / 2) * 2);
    canvas.height = Math.max(2, Math.round((v.videoHeight || 360) * s / 2) * 2);
    const g = canvas.getContext('2d')!;
    const stream: MediaStream = (canvas as any).captureStream(30);
    // Sonido: se toma del video sin mandarlo a los parlantes. Solo si el audio del navegador está activo
    // (en Safari, conectar el video a un audio suspendido lo deja trabado); si no, se graba sin sonido.
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      ac = new AC() as AudioContext;
      await Promise.race([ac.resume(), new Promise(r => setTimeout(r, 800))]).catch(() => { });
      if (ac.state !== 'running') throw new Error('audio');
      const src = ac.createMediaElementSource(v);
      const dest = ac.createMediaStreamDestination();
      src.connect(dest);
      dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    } catch { v.muted = true; }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate, audioBitsPerSecond: 96_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = e => e.data.size && parts.push(e.data);
    const done = new Promise<void>(r => { rec.onstop = () => r(); });
    let live = true;
    const draw = () => { if (!live) return; g.drawImage(v, 0, 0, canvas.width, canvas.height); (v as any).requestVideoFrameCallback ? (v as any).requestVideoFrameCallback(draw) : requestAnimationFrame(draw); };
    try { await v.play(); } catch { v.muted = true; await v.play(); }
    rec.start(1000); draw();
    // Termina al final del video; si se traba (no avanza en 4 s), se descarta y se sube el original.
    let stuck = false;
    await new Promise<void>(r => {
      v.onended = () => r();
      setTimeout(r, (v.duration || 20) * 1000 + 4000);
      let last = -1, still = 0;
      const iv = setInterval(() => { if (v.ended) { clearInterval(iv); return; } if (v.currentTime === last) { if (++still >= 4) { stuck = true; clearInterval(iv); r(); } } else { still = 0; last = v.currentTime; } }, 1000);
    });
    live = false; rec.stop(); await done;
    if (stuck) return file;
    const out = new Blob(parts, { type: mime.split(';')[0] });
    return out.size > 0 && out.size < file.size ? out : file;
  } catch {
    return file;
  } finally {
    v.pause(); v.remove(); URL.revokeObjectURL(url); ac?.close().catch(() => { });
  }
}
