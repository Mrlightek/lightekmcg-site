import Foundation
import MetalKit

struct MeshFrame: Decodable {
    struct Draw: Decodable {
        let start: Int
        let count: Int
        let maps: [String]
        let values: [Float]
    }

    let vertices: String
    let values: [Float]
    let clear: [Double]
    let draws: [Draw]
    let gobo: String
    let textures: [String: String]
    let overlay: String
}

final class MetalMeshRenderer {
    private let device: MTLDevice
    var deviceName: String { device.name }
    private let surface: MTLRenderPipelineState
    private let shadow: MTLRenderPipelineState
    private let finish: MTLRenderPipelineState
    private let depthTest: MTLDepthStencilState
    private let width: Int
    private let height: Int
    private var targets: (quality: ViewportPerformance.Quality, color: MTLTexture, depth: MTLTexture, shadow: MTLTexture)?
    private let loader: MTKTextureLoader
    private let empty: MTLTexture
    private var textures: [String: MTLTexture] = [:]

    init(device: MTLDevice, width: Int, height: Int) throws {
        self.device = device
        guard let url = Bundle.main.url(forResource: "Stage3D", withExtension: "metal") else {
            throw NSError(domain: "LightekMetal", code: 9)
        }
        let source = try String(contentsOf: url, encoding: .utf8)
        let library = try device.makeLibrary(source: source, options: nil)
        func pipeline(_ vertex: String, _ fragment: String, _ color: MTLPixelFormat, _ depth: MTLPixelFormat) throws -> MTLRenderPipelineState {
            let descriptor = MTLRenderPipelineDescriptor()
            descriptor.vertexFunction = library.makeFunction(name: vertex)
            descriptor.fragmentFunction = library.makeFunction(name: fragment)
            descriptor.colorAttachments[0].pixelFormat = color
            descriptor.depthAttachmentPixelFormat = depth
            return try device.makeRenderPipelineState(descriptor: descriptor)
        }
        surface = try pipeline("stageVertex", "stageSurface", .rgba16Float, .depth32Float)
        shadow = try pipeline("stageVertex", "stageShadow", .invalid, .depth32Float)
        finish = try pipeline("stageScreen", "stageFinish", .bgra8Unorm, .invalid)
        let test = MTLDepthStencilDescriptor()
        test.depthCompareFunction = .less
        test.isDepthWriteEnabled = true
        guard let depthTest = device.makeDepthStencilState(descriptor: test),
              let empty = Self.texture(device, .rgba8Unorm, 1, 1, [.shaderRead])
        else { throw NSError(domain: "LightekMetal", code: 1) }
        self.depthTest = depthTest
        self.width = width
        self.height = height
        self.empty = empty
        loader = MTKTextureLoader(device: device)
    }

    private static func texture(_ device: MTLDevice, _ format: MTLPixelFormat, _ w: Int, _ h: Int,
                                _ usage: MTLTextureUsage) -> MTLTexture? {
        let config = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: w, height: h, mipmapped: false)
        config.storageMode = .private
        config.usage = usage
        return device.makeTexture(descriptor: config)
    }

    private func renderTargets(_ quality: ViewportPerformance.Quality) throws
        -> (ViewportPerformance.Quality, MTLTexture, MTLTexture, MTLTexture) {
        if let targets = targets, targets.quality == quality { return targets }
        let w = max(1, Int(Double(width) * quality.scale)), h = max(1, Int(Double(height) * quality.scale))
        guard let color = Self.texture(device, .rgba16Float, w, h, [.renderTarget, .shaderRead]),
              let depth = Self.texture(device, .depth32Float, w, h, [.renderTarget]),
              let shadow = Self.texture(device, .depth32Float, quality.shadowSize, quality.shadowSize,
                                        [.renderTarget, .shaderRead])
        else { throw NSError(domain: "LightekMetal", code: 1) }
        let updated = (quality, color, depth, shadow)
        targets = updated
        return updated
    }

    private func load(_ png: String) throws -> MTLTexture {
        guard let bytes = Data(base64Encoded: png) else { throw NSError(domain: "LightekMetal", code: 2) }
        return try loader.newTexture(data: bytes, options: [.SRGB: false, .origin: MTKTextureLoader.Origin.topLeft])
    }

    func encode(_ frame: MeshFrame, to destination: MTLTexture, on buffer: MTLCommandBuffer,
                quality: ViewportPerformance.Quality = .full) throws -> [String] {
        guard frame.vertices.utf8.count <= 6_850_000,
              let data = Data(base64Encoded: frame.vertices),
              data.count > 0, data.count % 32 == 0, data.count / 32 <= 160_000,
              frame.values.count == 36, frame.values.allSatisfy({ $0.isFinite }),
              frame.clear.count == 3, frame.clear.allSatisfy({ $0.isFinite && (0...1).contains($0) }),
              frame.draws.count <= 512, frame.textures.count <= 80,
              frame.textures.values.reduce(0, { $0 + $1.utf8.count }) <= 16_000_000,
              frame.overlay.utf8.count <= 4_000_000,
              frame.draws.allSatisfy({ item in
                  item.start >= 0 && item.start < data.count / 32 &&
                  item.count > 0 && item.count % 3 == 0 && item.count <= data.count / 32 - item.start &&
                  item.maps.count == 4 && item.values.count == 20 && item.values.allSatisfy({ $0.isFinite })
              })
        else { throw NSError(domain: "LightekMetal", code: 3) }

        guard let vertices = data.withUnsafeBytes({ bytes -> MTLBuffer? in
            guard let start = bytes.baseAddress else { return nil }
            return device.makeBuffer(bytes: start, length: bytes.count, options: .storageModeShared)
        }) else { throw NSError(domain: "LightekMetal", code: 4) }

        let keys = Set(frame.draws.flatMap { $0.maps } + [frame.gobo]).subtracting([""])
        guard keys.count <= 80 else { throw NSError(domain: "LightekMetal", code: 5) }
        var current: [String: MTLTexture] = [:]
        for key in keys {
            if let png = frame.textures[key] {
                current[key] = try load(png)
            } else if let previous = textures[key] {
                current[key] = previous
            } else {
                throw NSError(domain: "LightekMetal", code: 6)
            }
        }
        let (_, color, depth, shadowDepth) = try renderTargets(quality)
        var stage = frame.values
        if !quality.postEffects {
            stage[30] = 0 // Bloom
            stage[31] = 0 // Lens streaks
        }
        let overlay = try load(frame.overlay)
        let byte = MemoryLayout<Float>.stride
        func pass(to depthTexture: MTLTexture, colorTexture: MTLTexture?, shadowPass: Bool) throws {
            let descriptor = MTLRenderPassDescriptor()
            descriptor.depthAttachment.texture = depthTexture
            descriptor.depthAttachment.loadAction = .clear
            descriptor.depthAttachment.storeAction = shadowPass ? .store : .dontCare
            descriptor.depthAttachment.clearDepth = 1
            if let target = colorTexture {
                descriptor.colorAttachments[0].texture = target
                descriptor.colorAttachments[0].loadAction = .clear
                descriptor.colorAttachments[0].storeAction = .store
                descriptor.colorAttachments[0].clearColor = MTLClearColorMake(frame.clear[0], frame.clear[1], frame.clear[2], 1)
            }
            guard let encoder = buffer.makeRenderCommandEncoder(descriptor: descriptor) else {
                throw NSError(domain: "LightekMetal", code: 7)
            }
            encoder.setRenderPipelineState(shadowPass ? shadow : surface)
            encoder.setDepthStencilState(depthTest)
            encoder.setFrontFacing(.counterClockwise)
            encoder.setVertexBuffer(vertices, offset: 0, index: 0)
            stage.withUnsafeBufferPointer { bytes in
                encoder.setVertexBytes(bytes.baseAddress!, length: byte * bytes.count, index: 1)
                if !shadowPass { encoder.setFragmentBytes(bytes.baseAddress!, length: byte * bytes.count, index: 1) }
            }
            var shadowFlag: UInt32 = shadowPass ? 1 : 0
            encoder.setVertexBytes(&shadowFlag, length: 4, index: 3)
            if !shadowPass {
                encoder.setFragmentTexture(current[frame.gobo] ?? empty, index: 4)
                encoder.setFragmentTexture(shadowDepth, index: 5)
            }
            for draw in frame.draws {
                if shadowPass && (draw.values[7] > 0 || draw.values[14] > 0 || draw.values[15] > 0 || draw.values[16] > 0) { continue }
                draw.values.withUnsafeBufferPointer { bytes in
                    encoder.setVertexBytes(bytes.baseAddress!, length: byte * bytes.count, index: 2)
                    if !shadowPass { encoder.setFragmentBytes(bytes.baseAddress!, length: byte * bytes.count, index: 2) }
                }
                var flags: UInt32 = 0
                for (index, key) in draw.maps.enumerated() where index == 0 || !shadowPass {
                    let texture = current[key]
                    if texture != nil { flags |= UInt32(1) << index }
                    encoder.setFragmentTexture(texture ?? empty, index: index)
                }
                encoder.setFragmentBytes(&flags, length: 4, index: 4)
                encoder.drawPrimitives(type: .triangle, vertexStart: draw.start, vertexCount: draw.count)
            }
            encoder.endEncoding()
        }
        if frame.values[22] > 0 {
            try pass(to: shadowDepth, colorTexture: nil, shadowPass: true)
        }
        try pass(to: depth, colorTexture: color, shadowPass: false)
        let descriptor = MTLRenderPassDescriptor()
        descriptor.colorAttachments[0].texture = destination
        descriptor.colorAttachments[0].loadAction = .dontCare
        descriptor.colorAttachments[0].storeAction = .store
        guard let encoder = buffer.makeRenderCommandEncoder(descriptor: descriptor) else {
            throw NSError(domain: "LightekMetal", code: 8)
        }
        encoder.setRenderPipelineState(finish)
        stage.withUnsafeBufferPointer {
            encoder.setFragmentBytes($0.baseAddress!, length: $0.count * byte, index: 1)
        }
        encoder.setFragmentTexture(color, index: 0)
        encoder.setFragmentTexture(overlay, index: 1)
        encoder.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
        encoder.endEncoding()
        textures = current
        return Array(keys)
    }
}


extension MetalMeshRenderer {
    static func verify() throws {
        try ViewportPerformance.verify()
        struct SmokeError: LocalizedError {
            var errorDescription: String? { "Metal did not render the expected depth-tested triangle." }
        }
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else { throw SmokeError() }
        let size = 64
        let renderer = try MetalMeshRenderer(device: device, width: size, height: size)
        let texture = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: size, height: size, mipmapped: false)
        texture.storageMode = .private
        texture.usage = .renderTarget
        let stride = size * 4
        guard let destination = device.makeTexture(descriptor: texture),
              let pixels = device.makeBuffer(length: stride * size, options: .storageModeShared)
        else { throw SmokeError() }
        let triangles: [Float] = [
            -0.9,-0.8,2, 0,0,-1, 0,0, 0.9,-0.8,2, 0,0,-1, 1,0, 0,0.9,2, 0,0,-1, 0.5,1,
            -1.8,-1.6,4, 0,0,-1, 0,0, 1.8,-1.6,4, 0,0,-1, 1,0, 0,1.8,4, 0,0,-1, 0.5,1
        ]
        let draws = [MeshFrame.Draw(start: 0, count: 3, maps: ["","","",""],
            values: [0,0,0,0, 1,1,1,0, 0.9,0.05,0.05,0.7, 0,0,0,0, 1,0,0,0]),
            MeshFrame.Draw(start: 3, count: 3, maps: ["","","",""],
            values: [0,0,0,0, 1,1,1,0, 0.05,0.9,0.05,0.7, 0,0,0,0, 1,0,0,0])]
        let png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII="
        let frame = MeshFrame(vertices: triangles.withUnsafeBufferPointer {
            Data(bytes: $0.baseAddress!, count: $0.count * MemoryLayout<Float>.stride).base64EncodedString()
        }, values: [0,0,0,2, 0,0,1,0.8, 1,0,0,0, 0,1,0,0, 0,0,0,0,
                    4,0,1,0, 0,7,35,36, 0,1,0,0, 0,0,0,0], clear: [0,0,0.75],
            draws: draws, gobo: "", textures: [:], overlay: png)
        for quality in [ViewportPerformance.Quality.full, .balanced, .interactive, .full] {
            guard let command = queue.makeCommandBuffer() else { throw SmokeError() }
            _ = try renderer.encode(frame, to: destination, on: command, quality: quality)
            guard let blit = command.makeBlitCommandEncoder() else { throw SmokeError() }
            blit.copy(from: destination, sourceSlice: 0, sourceLevel: 0, sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                      sourceSize: MTLSize(width: size, height: size, depth: 1), to: pixels,
                      destinationOffset: 0, destinationBytesPerRow: stride, destinationBytesPerImage: stride * size)
            blit.endEncoding()
            command.commit()
            command.waitUntilCompleted()
            guard command.status == .completed else { throw command.error ?? SmokeError() }
            let bytes = pixels.contents().assumingMemoryBound(to: UInt8.self), center = stride * 32 + 32 * 4
            guard bytes[0] > 120, bytes[2] < 30, bytes[center + 2] > 140, bytes[center + 1] < 55 else {
                throw SmokeError()
            }
        }
        print("Metal mesh, shadows, and finishing passed at all adaptive quality levels on \(device.name)")
    }
}
