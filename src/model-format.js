// Only self-contained GLB 2.0 files may open in the local asset library.
// Reject external references before GLTFLoader has a chance to make a request.
export function inspectModel(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u = (i) => data.getUint32(i, true)
  if (
    bytes.byteLength < 28 ||
    u(0) !== 0x46546c67 ||
    u(4) !== 2 ||
    u(8) !== bytes.byteLength ||
    u(16) !== 0x4e4f534a ||
    u(12) > bytes.byteLength - 20
  )
    throw new Error('Choose a binary GLB 2.0 model')
  const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + u(12))))
  if (
    !doc.meshes?.length ||
    !doc.nodes?.length ||
    doc.nodes.length > 1000 ||
    doc.buffers?.length !== 1 ||
    doc.buffers[0].uri !== undefined ||
    doc.images?.some((i) => i.uri !== undefined) ||
    doc.extensionsUsed?.some((e) => /draco|meshopt|basisu|gpu_instancing/i.test(e))
  )
    throw new Error('Use one self-contained, uncompressed GLB with embedded textures')
  let vertices = 0
  for (const m of doc.meshes)
    for (const p of m.primitives) {
      vertices += doc.accessors[p.attributes.POSITION].count
      if ((p.mode ?? 4) !== 4) throw new Error('Export the model as a triangle mesh')
    }
  if (!vertices || vertices > 300000) throw new Error('Use a model under 300,000 vertices')
  return doc
}
