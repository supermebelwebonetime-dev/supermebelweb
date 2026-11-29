import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

const W = 1.8
const H = 2.2
const D = 0.58
const T = 0.018
const PLINTH = 0.08
const OPEN_ANGLE = 1.75

function makeGrain(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, c.width, c.height)
  for (let i = 0; i < 240; i++) {
    const shade = 214 + Math.floor(Math.random() * 38)
    g.fillStyle = `rgba(${shade},${shade},${shade},0.55)`
    g.fillRect(Math.random() * c.width, 0, 1 + Math.random() * 1.5, c.height)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

function Controls() {
  const { camera, gl } = useThree()
  const ref = useRef<OrbitControls | null>(null)
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement)
    c.enableZoom = false
    c.enablePan = false
    c.enableDamping = true
    c.dampingFactor = 0.08
    c.target.set(0, 1.05, 0)
    c.minPolarAngle = Math.PI * 0.3
    c.maxPolarAngle = Math.PI * 0.52
    c.minAzimuthAngle = -Math.PI * 0.42
    c.maxAzimuthAngle = Math.PI * 0.42
    c.update()
    ref.current = c
    return () => c.dispose()
  }, [camera, gl])
  useFrame(() => ref.current?.update())
  return null
}

interface SceneProps {
  color: string
  open: boolean
  onToggle: () => void
}

function Wardrobe({ color, open, onToggle }: SceneProps) {
  const grain = useMemo(() => makeGrain(), [])
  const facade = useRef<THREE.MeshStandardMaterial>(null)
  const left = useRef<THREE.Group>(null)
  const right = useRef<THREE.Group>(null)
  const angle = useRef(0)
  const target = useMemo(() => new THREE.Color(), [])
  const [hover, setHover] = useState(false)

  useEffect(() => {
    document.body.style.cursor = hover ? 'pointer' : ''
    return () => {
      document.body.style.cursor = ''
    }
  }, [hover])

  useFrame((_, dt) => {
    target.set(color)
    facade.current?.color.lerp(target, Math.min(1, dt * 8))
    const goal = open ? OPEN_ANGLE : 0
    angle.current += (goal - angle.current) * Math.min(1, dt * 5)
    if (left.current) left.current.rotation.y = -angle.current
    if (right.current) right.current.rotation.y = angle.current
  })

  const dw = W / 2 - 0.003
  const dh = H - PLINTH - 0.012
  const dy = PLINTH + 0.003 + dh / 2
  const zFront = D / 2 + 0.004
  const click = (e: { stopPropagation: () => void; delta: number }) => {
    e.stopPropagation()
    if (e.delta < 6) onToggle()
  }

  const shell = (
    <meshStandardMaterial ref={facade} map={grain} color={color} roughness={0.55} metalness={0.02} />
  )
  const inner = <meshStandardMaterial color="#d6d1c8" roughness={0.8} />

  return (
    <group
      onClick={click}
      onPointerOver={() => setHover(true)}
      onPointerOut={() => setHover(false)}
    >
      <mesh position={[0, PLINTH / 2, -0.03]} castShadow>
        <boxGeometry args={[W - 0.1, PLINTH, D - 0.08]} />
        <meshStandardMaterial color="#1b1d20" roughness={0.9} />
      </mesh>
      <mesh position={[-W / 2 + T / 2, PLINTH + (H - PLINTH) / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H - PLINTH, D]} />
        {shell}
      </mesh>
      <mesh position={[W / 2 - T / 2, PLINTH + (H - PLINTH) / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H - PLINTH, D]} />
        {shell}
      </mesh>
      <mesh position={[0, H - T / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W, T, D]} />
        {shell}
      </mesh>
      <mesh position={[0, PLINTH + T / 2, 0]} receiveShadow>
        <boxGeometry args={[W - 2 * T, T, D - 0.02]} />
        {inner}
      </mesh>
      <mesh position={[0, PLINTH + (H - PLINTH) / 2, -D / 2 + 0.006]} receiveShadow>
        <boxGeometry args={[W - 2 * T, H - PLINTH - T, 0.012]} />
        {inner}
      </mesh>
      <mesh position={[0, PLINTH + (H - PLINTH) / 2, 0]} receiveShadow>
        <boxGeometry args={[T, H - PLINTH - 2 * T, D - 0.03]} />
        {inner}
      </mesh>
      {[0.75, 1.15, 1.55].map(y => (
        <mesh key={y} position={[W / 4, y, 0]} receiveShadow>
          <boxGeometry args={[W / 2 - T * 1.5, 0.016, D - 0.04]} />
          {inner}
        </mesh>
      ))}
      <mesh position={[-W / 4, H - 0.42, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.011, 0.011, W / 2 - 0.05, 16]} />
        <meshStandardMaterial color="#9aa0a6" metalness={0.85} roughness={0.3} />
      </mesh>

      <group ref={left} position={[-W / 2, 0, zFront]}>
        <mesh position={[dw / 2, dy, T / 2]} castShadow>
          <boxGeometry args={[dw, dh, T]} />
          {shell}
        </mesh>
        <mesh position={[dw - 0.06, dy, T + 0.01]}>
          <boxGeometry args={[0.012, 0.55, 0.02]} />
          <meshStandardMaterial color="#14161a" metalness={0.6} roughness={0.35} />
        </mesh>
      </group>
      <group ref={right} position={[W / 2, 0, zFront]}>
        <mesh position={[-dw / 2, dy, T / 2]} castShadow>
          <boxGeometry args={[dw, dh, T]} />
          {shell}
        </mesh>
        <mesh position={[-dw + 0.06, dy, T + 0.01]}>
          <boxGeometry args={[0.012, 0.55, 0.02]} />
          <meshStandardMaterial color="#14161a" metalness={0.6} roughness={0.35} />
        </mesh>
      </group>
    </group>
  )
}

interface Props extends SceneProps {
  label: string
}

export default function Wardrobe3D({ color, open, onToggle, label }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div className="stage-3d" ref={wrap} role="img" aria-label={label}>
      <Canvas
        shadows
        dpr={[1, 2]}
        frameloop={visible ? 'always' : 'never'}
        camera={{ position: [3.3, 1.75, 4.5], fov: 32 }}
        gl={{ antialias: true, alpha: true }}
      >
        <hemisphereLight args={['#ffffff', '#b9b4aa', 0.75]} />
        <directionalLight
          position={[3.5, 5, 4]}
          intensity={2.1}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-3}
          shadow-camera-right={3}
          shadow-camera-top={4}
          shadow-camera-bottom={-1}
          shadow-bias={-0.0004}
        />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[14, 14]} />
          <shadowMaterial opacity={0.22} />
        </mesh>
        <Wardrobe color={color} open={open} onToggle={onToggle} />
        <Controls />
      </Canvas>
    </div>
  )
}
