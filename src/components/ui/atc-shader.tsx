import { useEffect, useRef } from 'react'

const vertexShader = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_pos;
void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }`

const fragmentShader = `#version 300 es
precision highp float;
out vec4 fragColor;
uniform vec2 u_res;
uniform float u_time;

float tanh1(float x) {
  float e = exp(-2.0 * abs(x));
  return sign(x) * (1.0 - e) / (1.0 + e);
}

void main() {
  vec3 fc = vec3(gl_FragCoord.xy, 0.0);
  vec3 r = vec3(u_res, max(u_res.x, u_res.y));
  vec3 p = vec3(0.0);
  vec3 v = vec3(1.0, 2.0, 6.0);
  vec3 color = vec3(0.0);
  float z = 1.0, d = 1.0, f = 1.0;

  for (float i = 0.0; i < 36.0; i += 1.0) {
    p = z * normalize(fc * 2.0 - r.xyy);
    vec4 m = cos((p + sin(p)).y * 0.4 + vec4(0.0, 33.0, 11.0, 0.0));
    p.xz = mat2(m) * p.xz;
    p.x += u_time / 0.2;
    color += (cos((p.x + z + v) * 0.1) + 1.0) / d / f / z;
    z += (d = length(cos(p / v) * v + v.zxx / 7.0) / (f = 2.0 + d / exp(p.y * 0.2)));
  }

  float light = pow(clamp(tanh1(0.2 * dot(color, vec3(0.333))) * 2.2, 0.0, 1.0), 0.68);
  vec3 ink = mix(vec3(0.008, 0.018, 0.045), vec3(0.055, 0.31, 0.92), light);
  fragColor = vec4(ink, 1.0);
}`

export function ATCShaderBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' })
    if (!gl) return

    const compile = (kind: number, source: string) => {
      const shader = gl.createShader(kind)
      if (!shader) throw new Error('Unable to create shader')
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader) || 'Shader compilation failed'
        gl.deleteShader(shader)
        throw new Error(message)
      }
      return shader
    }

    let program: WebGLProgram | null = null
    let buffer: WebGLBuffer | null = null
    let vertex: WebGLShader | null = null
    let fragment: WebGLShader | null = null
    try {
      vertex = compile(gl.VERTEX_SHADER, vertexShader)
      fragment = compile(gl.FRAGMENT_SHADER, fragmentShader)
      program = gl.createProgram()
      if (!program) throw new Error('Unable to create shader program')
      gl.attachShader(program, vertex)
      gl.attachShader(program, fragment)
      gl.linkProgram(program)
      gl.deleteShader(vertex)
      gl.deleteShader(fragment)
      vertex = null
      fragment = null
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'Shader link failed')
      buffer = gl.createBuffer()
      if (!buffer) throw new Error('Unable to create shader buffer')
    } catch (error) {
      console.warn('Writing shader could not initialize; showing the CSS background instead.', error)
      if (vertex) gl.deleteShader(vertex)
      if (fragment) gl.deleteShader(fragment)
      if (program) gl.deleteProgram(program)
      return
    }

    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const resolution = gl.getUniformLocation(program, 'u_res')
    const time = gl.getUniformLocation(program, 'u_time')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let visible = false
    let frame = 0
    const start = performance.now()

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 1.25) * 0.72
      const width = Math.max(1, Math.floor(canvas.clientWidth * scale))
      const height = Math.max(1, Math.floor(canvas.clientHeight * scale))
      if (canvas.width === width && canvas.height === height) return
      canvas.width = width
      canvas.height = height
      gl.viewport(0, 0, width, height)
      gl.uniform2f(resolution, width, height)
      draw(0)
    }
    const draw = (now: number) => {
      gl.uniform1f(time, reducedMotion ? 0 : (now - start) / 1000)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    }
    const tick = (now: number) => {
      frame = 0
      draw(now)
      if (visible && !reducedMotion && document.visibilityState === 'visible') frame = requestAnimationFrame(tick)
    }
    const play = () => {
      if (!frame && visible && !reducedMotion && document.visibilityState === 'visible') frame = requestAnimationFrame(tick)
    }
    const observer = 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) { resize(); play() } else if (frame) { cancelAnimationFrame(frame); frame = 0 } })
      : null
    const onVisibility = () => { if (document.visibilityState === 'visible') { resize(); play() } else if (frame) { cancelAnimationFrame(frame); frame = 0 } }
    const onContextLost = (event: Event) => { event.preventDefault(); visible = false; if (frame) cancelAnimationFrame(frame); frame = 0 }
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)
    observer?.observe(canvas)
    if (!observer) { visible = true; resize(); play() }
    document.addEventListener('visibilitychange', onVisibility)
    canvas.addEventListener('webglcontextlost', onContextLost)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      observer?.disconnect()
      resizeObserver.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    }
  }, [])

  return <canvas ref={canvasRef} className="writing-manuscript__shader" aria-hidden="true" />
}
