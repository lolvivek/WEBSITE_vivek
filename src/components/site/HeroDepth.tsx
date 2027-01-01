'use client'

import { useEffect, useRef } from 'react'

/* Three.js depth behind the badges (designer method 5): faint dust
   at two depths so cursor parallax separates badges from the wall.
   No rings or starfield; dust is the only thing a lit room shows.
   Lazy-loaded, DPR-capped, paused off-screen, static frame when
   reduced motion is set. */

export function HeroDepth() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const stage = canvas?.parentElement
    if (!canvas || !stage) return
    let disposed = false
    let cleanup: (() => void) | undefined

    ;(async () => {
      let THREE: typeof import('three')
      try {
        THREE = await import('three')
      } catch {
        return // CSS gradient fallback stays
      }
      if (disposed) return

      let renderer: InstanceType<typeof THREE.WebGLRenderer>
      try {
        renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
      } catch {
        return
      }
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const mobile = window.innerWidth < 720
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100)
      camera.position.set(0, 0, 14)

      const night = new THREE.Color('#0a0a0b')
      const dawn = new THREE.Color('#2a1408')
      scene.fog = new THREE.Fog(night.clone(), 12, 30)

      // Particle field: positions in a wide slab, two depths so cursor
      // parallax separates near dust from far stars.
      const makeField = (count: number, zMin: number, zMax: number, size: number) => {
        const geo = new THREE.BufferGeometry()
        const pos = new Float32Array(count * 3)
        const col = new Float32Array(count * 3)
        const paper = new THREE.Color('#f4f2ed')
        const grey = new THREE.Color('#8a8a91')
        const orange = new THREE.Color('#ff6a00')
        for (let i = 0; i < count; i++) {
          pos[i * 3] = (Math.random() - 0.5) * 30
          pos[i * 3 + 1] = (Math.random() - 0.5) * 16
          pos[i * 3 + 2] = zMin + Math.random() * (zMax - zMin)
          const r = Math.random()
          const c = r < 0.04 ? orange : r < 0.5 ? paper : grey
          col[i * 3] = c.r
          col[i * 3 + 1] = c.g
          col[i * 3 + 2] = c.b
        }
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
        const mat = new THREE.PointsMaterial({
          size,
          vertexColors: true,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        })
        return new THREE.Points(geo, mat)
      }
      const far = makeField(mobile ? 60 : 130, -9, -4, 0.06)
      const near = makeField(mobile ? 28 : 55, -3, 1.5, 0.09)
      scene.add(far, near)

      const resize = () => {
        const w = stage.clientWidth
        const h = stage.clientHeight
        if (w === 0 || h === 0) return
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
      }
      resize()
      const ro = new ResizeObserver(resize)
      ro.observe(stage)

      // Cursor target in -1..1, eased every frame (micro-interaction:
      // the space answers the pointer without snapping).
      let tx = 0
      let ty = 0
      let cx = 0
      let cy = 0
      const onPointer = (e: PointerEvent) => {
        const r = stage.getBoundingClientRect()
        tx = ((e.clientX - r.left) / r.width - 0.5) * 2
        ty = ((e.clientY - r.top) / r.height - 0.5) * 2
      }
      if (!reduced) stage.addEventListener('pointermove', onPointer)

      let raf = 0
      let running = false
      let visible = true
      const t0 = performance.now()
      const render = () => {
        const t = (performance.now() - t0) / 1000
        cx += (tx - cx) * 0.045
        cy += (ty - cy) * 0.045
        camera.position.x = cx * 1.15
        camera.position.y = -cy * 0.7
        camera.lookAt(0, 0, -4)
        far.rotation.z = t * 0.004
        near.rotation.z = -t * 0.006
        near.position.x = cx * -0.5
        far.position.x = cx * 0.35
        // Fog warms with scroll, matching the CSS dawn overlay.
        const r = stage.getBoundingClientRect()
        const dawnT = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)))
        ;(scene.fog as InstanceType<typeof THREE.Fog>).color.copy(night).lerp(dawn, dawnT)
        renderer.render(scene, camera)
      }
      const loop = () => {
        if (!running) return
        render()
        raf = requestAnimationFrame(loop)
      }
      const start = () => {
        if (running || reduced) return
        running = true
        loop()
      }
      const stop = () => {
        running = false
        cancelAnimationFrame(raf)
      }
      const io = new IntersectionObserver(
        (entries) => {
          visible = entries[0]?.isIntersecting ?? true
          if (visible && !document.hidden) start()
          else stop()
        },
        { threshold: 0.02 },
      )
      io.observe(stage)
      const onVis = () => {
        if (document.hidden) stop()
        else if (visible) start()
      }
      document.addEventListener('visibilitychange', onVis)

      if (reduced) render() // one static frame, no motion
      else start()
      canvas.dataset.ready = 'true'

      cleanup = () => {
        stop()
        ro.disconnect()
        io.disconnect()
        document.removeEventListener('visibilitychange', onVis)
        stage.removeEventListener('pointermove', onPointer)
        scene.traverse((obj) => {
          const mesh = obj as { geometry?: { dispose: () => void }; material?: { dispose: () => void } }
          mesh.geometry?.dispose()
          mesh.material?.dispose()
        })
        renderer.dispose()
      }
    })()

    return () => {
      disposed = true
      cleanup?.()
    }
  }, [])

  return <canvas ref={canvasRef} className="crew-depth" aria-hidden="true" />
}
