import CoreGraphics
import Foundation
import ImageIO
import ModelIO
import simd

enum AssetReader {
    private struct ImportError: LocalizedError {
        let errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    static func readUSDZ(_ url: URL) throws -> Data {
        guard MDLAsset.canImportFileExtension("usdz") else {
            throw ImportError("This macOS Model I/O installation cannot open USDZ.")
        }
        let asset = MDLAsset(url: url)
        let meshes = asset.childObjects(of: MDLMesh.self).compactMap { $0 as? MDLMesh }
        var parts: [[String: Any]] = [], materials: [[String: Any]] = []
        var triangles = 0
        var lo = SIMD3<Float>(repeating: .infinity), hi = -lo
        let zUp = abs(asset.upAxis.z) > abs(asset.upAxis.y)
        func orient(_ p: SIMD3<Float>) -> SIMD3<Float> { zUp ? SIMD3(p.x, p.z, -p.y) : p }

        for mesh in meshes {
            guard mesh.vertexCount <= 40_000,
                  let position = mesh.vertexAttributeData(forAttributeNamed: MDLVertexAttributePosition, as: .float3)
            else { throw ImportError("USDZ mesh has too many vertices or no readable position data.") }
            let transform = MDLTransform.globalTransform(with: mesh, atTime: asset.startTime)
            let basis = simd_float3x3(SIMD3(transform.columns.0.x, transform.columns.0.y, transform.columns.0.z),
                                     SIMD3(transform.columns.1.x, transform.columns.1.y, transform.columns.1.z),
                                     SIMD3(transform.columns.2.x, transform.columns.2.y, transform.columns.2.z))
            let determinant = simd_determinant(basis)
            let normalMatrix = abs(determinant) > 0.000001 ? simd_transpose(simd_inverse(basis)) : nil
            let normal = mesh.vertexAttributeData(forAttributeNamed: MDLVertexAttributeNormal, as: .float3)
            let uv = mesh.vertexAttributeData(forAttributeNamed: MDLVertexAttributeTextureCoordinate, as: .float2)
            func vector(_ attribute: MDLVertexAttributeData, _ index: Int, _ count: Int) -> [Float] {
                let start = UnsafeRawPointer(attribute.dataStart.advanced(by: index * attribute.stride))
                return (0..<count).map { start.load(fromByteOffset: $0 * 4, as: Float.self) }
            }
            for submesh in (mesh.submeshes as? [MDLSubmesh] ?? []) where submesh.indexCount > 0 {
                guard submesh.geometryType == .triangles, submesh.indexCount % 3 == 0 else {
                    throw ImportError("Triangulate USDZ geometry before importing into Studio.")
                }
                triangles += submesh.indexCount / 3
                guard triangles <= 12_000, parts.count < 64 else {
                    throw ImportError("The USDZ exceeds the Studio limits of 12,000 triangles and 64 material parts.")
                }
                let stride: Int
                switch submesh.indexType {
                case .uInt8: stride = 1
                case .uInt16: stride = 2
                case .uInt32: stride = 4
                default: throw ImportError("The USDZ uses an unsupported index buffer.")
                }
                guard submesh.indexCount * stride <= submesh.indexBuffer.length else {
                    throw ImportError("The USDZ has an incomplete triangle buffer.")
                }
                let mapped = submesh.indexBuffer.map()
                let bytes = UnsafeRawPointer(mapped.bytes)
                var points: [[Float]] = [], normals: [[Float]] = [], coordinates: [[Float]] = [], indices: [Int] = []
                var mappedIndexes: [Int: Int] = [:]
                for i in 0..<submesh.indexCount {
                    let index: Int
                    switch stride {
                    case 1: index = Int(bytes.load(fromByteOffset: i, as: UInt8.self))
                    case 2: index = Int(bytes.load(fromByteOffset: i * 2, as: UInt16.self))
                    default: index = Int(bytes.load(fromByteOffset: i * 4, as: UInt32.self))
                    }
                    guard index < mesh.vertexCount else { throw ImportError("A USDZ triangle references a missing vertex.") }
                    if let known = mappedIndexes[index] {
                        indices.append(known)
                        continue
                    }
                    let p = vector(position, index, 3)
                    let w = transform * SIMD4(p[0], p[1], p[2], 1)
                    let world = orient(SIMD3(w.x,w.y,w.z))
                    guard [world.x,world.y,world.z].allSatisfy({ $0.isFinite && abs($0) <= 1_000_000 })
                    else { throw ImportError("The USDZ contains unsupported world coordinates.") }
                    lo = simd_min(lo, world)
                    hi = simd_max(hi, world)
                    mappedIndexes[index] = points.count
                    indices.append(points.count)
                    points.append([world.x,world.y,world.z])
                    if let normal = normal, let matrix = normalMatrix {
                        let n = vector(normal, index, 3)
                        let v = orient(matrix * SIMD3(n[0], n[1], n[2]))
                        let direction = simd_length(v) > 0.000001 ? simd_normalize(v) : SIMD3<Float>(0, 1, 0)
                        normals.append([direction.x,direction.y,direction.z])
                    }
                    if let uv = uv {
                        let tex = vector(uv, index, 2)
                        coordinates.append([tex[0],1 - tex[1]])
                    }
                }
                if determinant < 0 {
                    for i in Swift.stride(from: 0, to: indices.count, by: 3) { indices.swapAt(i + 1, i + 2) }
                }
                parts.append(["node": 0, "points": points, "indices": indices, "material": materials.count,
                              "normals": normals.isEmpty ? NSNull() as Any : normals,
                              "uv": coordinates.isEmpty ? NSNull() as Any : coordinates])
                materials.append(material(submesh.material))
            }
        }
        guard !parts.isEmpty else { throw ImportError("This USDZ contains no supported polygon meshes.") }
        let span = hi - lo, center = (hi + lo) / 2, size = max(span.x, span.y, span.z)
        guard size > 0.000001 else { throw ImportError("The USDZ mesh has no measurable extent.") }
        let rig: [String: Any] = ["nodes": [["name": "USDZ asset", "parent": -1]], "skins": [],
                                  "parts": parts, "materials": materials, "clips": [],
                                  "fit": ["center": [center.x,center.y,center.z], "size": size, "bottom": (lo.y-center.y)/size]]
        return try JSONSerialization.data(withJSONObject: ["rig":rig, "sizeMeters":size])
    }

    private static func material(_ material: MDLMaterial?) -> [String: Any] {
        func scalar(_ semantic: MDLMaterialSemantic, fallback: Float) -> Float {
            guard let p = material?.property(with: semantic), p.type == .float, p.floatValue.isFinite else { return fallback }
            return min(1, max(0, p.floatValue))
        }
        let base = material?.property(with: .baseColor)
        var color: [Float] = [1,1,1,1]
        if let base = base {
            switch base.type {
            case .float3:
                let rgb = base.float3Value
                color = [rgb.x,rgb.y,rgb.z,1]
            case .float4:
                let rgba = base.float4Value
                color = [rgba.x,rgba.y,rgba.z,rgba.w]
            case .color:
                if let rgba = base.color?.converted(to: CGColorSpace(name: CGColorSpace.sRGB)!,
                                                     intent: .relativeColorimetric, options: nil)?.components, rgba.count == 4 {
                    color = rgba.map(Float.init)
                }
            default: break
            }
        }
        var values: [String: Any] = ["name": String((material?.name ?? "USDZ material").prefix(100)),
            "base": color.map { $0.isFinite ? min(1, max(0, $0)) : 1 },
            "roughness": scalar(.roughness, fallback: 0.5), "metallic": scalar(.metallic, fallback: 0)]
        if let png = texture(base) { values["baseMap"] = png }
        if let png = texture(material?.property(with: .tangentSpaceNormal)) { values["normalMap"] = png }
        return values
    }

    private static func texture(_ property: MDLMaterialProperty?) -> String? {
        guard let p = property, p.type == .texture,
              let image = p.textureSamplerValue?.texture?.imageFromTexture()?.takeUnretainedValue(),
              image.width <= 8192, image.height <= 8192,
              let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        let scale = min(1, 1024.0 / Double(max(image.width, image.height)))
        let w = max(1, Int(Double(image.width) * scale)), h = max(1, Int(Double(image.height) * scale))
        guard let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                                      space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        context.draw(image, in: CGRect(x: 0, y: 0, width: CGFloat(w), height: CGFloat(h)))
        let data = NSMutableData()
        guard let output = context.makeImage(), let destination = CGImageDestinationCreateWithData(data, "public.png" as CFString, 1, nil)
        else { return nil }
        CGImageDestinationAddImage(destination, output, nil)
        guard CGImageDestinationFinalize(destination), data.length < 2_000_000 else { return nil }
        return "data:image/png;base64," + data.base64EncodedString()
    }
}
