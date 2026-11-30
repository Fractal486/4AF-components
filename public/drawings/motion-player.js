// Each scene exposes a pure window.R(seconds) for both the player and frame export.
(async function mountDrawingPlayer() {
  await window.drawingSceneReady;
  const stage = document.getElementById("stage");
  const video = stage.querySelector("video");
  const duration = window.sceneMetadata?.duration ?? 11;
  const params = new URLSearchParams(location.search);
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const requested = params.has("t") ? Number(params.get("t")) : undefined;
  const clamp = (seconds) => Math.min(duration, Math.max(0, seconds));
  let time = Number.isFinite(requested) ? clamp(requested) : preference.matches ? duration : 0;

  // Pixel Horizon uses its sibling MP4 when opened on disk, where the browser
  // can isolate the source sheet in its iframe. The HTTP scene renders its SVG.
  function seek(seconds) {
    time = clamp(seconds);
    if (!video) window.R(time);
    else if (video.readyState >= 1) video.currentTime = time;
  }
  video?.addEventListener("loadedmetadata", () => seek(time), { once: true });
  seek(time);
  window.__READY__ = true;

  // Preserve the unscaled stage and deterministic seeking for capture tools.
  if (params.has("render") || params.has("capture") || window.__HEADLESS__) return;

  const controls = document.createElement("nav");
  controls.id = "controls";
  controls.setAttribute("aria-label", "Film playback");
  controls.innerHTML = '<button type="button" id="play">Play</button>' +
    '<button type="button" id="replay">Replay</button>' +
    '<input id="seek" type="range" min="0" step="0.01" aria-label="Animation time">' +
    '<output id="time" aria-live="off"></output>';
  document.body.append(controls);
  const play = controls.querySelector("#play");
  const slider = controls.querySelector("#seek");
  const output = controls.querySelector("#time");
  slider.max = String(duration);

  function fit() {
    const height = Math.max(0, controls.getBoundingClientRect().top);
    const scale = Math.min(innerWidth / 1920, height / 1080);
    const x = (innerWidth - 1920 * scale) / 2;
    const y = (height - 1080 * scale) / 2;
    stage.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  }
  new ResizeObserver(fit).observe(controls);
  addEventListener("resize", fit);
  fit();

  let frame = 0;
  let playing = false;
  let startedAt = 0;
  function show() {
    slider.value = String(time);
    output.value = `${time.toFixed(2)} / ${duration} s`;
    play.textContent = playing ? "Pause" : "Play";
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(frame);
    video?.pause();
    show();
  }
  function tick(now) {
    if (!playing) return;
    if (video) time = video.currentTime;
    else seek((now - startedAt) / 1000);
    if (time >= duration || video?.ended) stop();
    else {
      show();
      frame = requestAnimationFrame(tick);
    }
  }
  function start(replay) {
    stop();
    if (replay || time >= duration) seek(0);
    playing = true;
    startedAt = performance.now() - time * 1000;
    video?.play().catch(stop);
    show();
    frame = requestAnimationFrame(tick);
  }
  play.onclick = () => playing ? stop() : start(false);
  controls.querySelector("#replay").onclick = () => start(true);
  slider.oninput = () => {
    const value = Number(slider.value);
    stop();
    seek(value);
    show();
  };
  preference.addEventListener("change", () => {
    if (preference.matches) {
      stop();
      seek(duration);
      show();
    }
  });
  show();
})();
