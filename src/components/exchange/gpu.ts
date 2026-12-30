/** WebGL drawn by the processor instead of a graphics card: virtual machines, remote desktops, blocked drivers, CI. */
export function isSoftwareRenderer(name: string) {
  return /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render/i.test(name);
}

/** Every software-drawn frame blocks the page's own thread, so links and buttons stop answering for seconds.
 * Browsers may ignore `failIfMajorPerformanceCaveat` (Chromium does with SwiftShader), so the name is checked too. */
export function canDrawStage() {
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return !isSoftwareRenderer(name);
}
