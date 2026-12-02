declare module 'threejs-components/build/backgrounds/liquid1.min.js' {
  const LiquidBackground: (canvas: HTMLCanvasElement) => {
    liquidPlane: {
      material: { metalness: number; roughness: number }
      uniforms: { displacementScale: { value: number } }
    }
    loadImage: (src: string) => void
    setRain: (enabled: boolean) => void
    dispose?: () => void
  }
  export default LiquidBackground
}
