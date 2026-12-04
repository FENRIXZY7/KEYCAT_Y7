// Nivel de micrófono (RMS 0..1) cada ~50 ms. Devuelve { stop }.
// - Sin cancelación de eco, supresión de ruido ni control automático de ganancia: el nivel real, igual en cualquier navegador,
//   para que el umbral y la calibración sean consistentes.
// - El temporizador vive en un Worker: una pestaña en segundo plano frena setInterval (~1 s) pero no los Workers.
window.startMic = async function (onLevel) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
  });
  const ctx = new AudioContext();
  if (ctx.state === "suspended") await ctx.resume().catch(() => {});   // política de autoplay: puede arrancar suspendido
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Uint8Array(an.fftSize);
  const tick = () => {
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    an.getByteTimeDomainData(buf);
    let s = 0;
    for (const v of buf) { const d = (v - 128) / 128; s += d * d; }
    onLevel(Math.sqrt(s / buf.length));
  };
  let worker = null, timer = null;
  try {
    worker = new Worker(URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),50)"], { type: "text/javascript" })));
    worker.onmessage = tick;
  } catch { timer = setInterval(tick, 50); }
  return {
    stop() {
      if (worker) worker.terminate();
      if (timer) clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {});
    }
  };
};
