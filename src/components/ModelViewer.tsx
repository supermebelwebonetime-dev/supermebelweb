import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

function Controls() {
  const { camera, gl } = useThree()
  const controls = useRef<OrbitControls | null>(null)
  useEffect(() => {
    const instance = new OrbitControls(camera, gl.domElement)
    instance.enableDamping = true
    instance.dampingFactor = 0.075
    instance.enablePan = false
    instance.minDistance = 2.2
    instance.maxDistance = 8
    instance.target.set(0, 1.05, 0)
    instance.update()
    controls.current = instance
    return () => instance.dispose()
  }, [camera, gl])
  useFrame(() => controls.current?.update())
  return null
}

function LoadedModel({ src, facadeColor, scale }: { src: string; facadeColor: string; scale: [number, number, number] }) {
  const gltf = useLoader(GLTFLoader, src)
  const scene = useMemo(() => {
    const copy = gltf.scene.clone(true)
    copy.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return
      object.castShadow = true
      object.receiveShadow = true
      const apply = (material: THREE.Material) => {
        const next = material.clone()
        if (next instanceof THREE.MeshStandardMaterial && next.name.toLowerCase().includes('facade')) {
          next.color.set(facadeColor)
        }
        return next
      }
      object.material = Array.isArray(object.material) ? object.material.map(apply) : apply(object.material)
    })
    return copy
  }, [gltf.scene, facadeColor])
  return <primitive object={scene} scale={scale} />
}

interface Props {
  src: string
  facadeColor: string
  scale?: [number, number, number]
  label: string
}

export default function ModelViewer({ src, facadeColor, scale = [1, 1, 1], label }: Props) {
  return (
    <div className="smw-model-stage" role="img" aria-label={label}>
      <Canvas shadows dpr={[1, 1.7]} camera={{ position: [3.6, 2.7, 4.8], fov: 34 }} gl={{ antialias: true, alpha: true }}>
        <hemisphereLight args={['#ffffff', '#8b8580', 1.15]} />
        <ambientLight intensity={0.35} />
        <directionalLight position={[4, 6, 5]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} />
        <directionalLight position={[-4, 3, -2]} intensity={0.55} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, 0]} receiveShadow>
          <planeGeometry args={[14, 14]} />
          <shadowMaterial opacity={0.18} />
        </mesh>
        <Suspense fallback={null}>
          <LoadedModel src={src} facadeColor={facadeColor} scale={scale} />
        </Suspense>
        <Controls />
      </Canvas>
      <span className="smw-model-hint">Перетаскивайте для вращения · колесо для масштаба</span>
    </div>
  )
}
