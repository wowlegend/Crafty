/**
 * Whether a GL renderer string names a software rasteriser (SwiftShader, llvmpipe, softpipe, Microsoft's Basic
 * Render Driver): Chrome falls back to one on a blocklisted or absent GPU, and every e2e spec runs on SwiftShader.
 */
export function isSoftwareRasteriser(renderer: unknown) {
  return typeof renderer === 'string' && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
}
