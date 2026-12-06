import AppKit
import CoreImage
import MetalKit
import SwiftUI

private struct MetalStageSurface: NSViewRepresentable {
    let view: MTKView

    func makeNSView(context: Context) -> MTKView { view }
    func updateNSView(_ nsView: MTKView, context: Context) {}
}

// Mouse and trackpad input still go to the editor behind the viewport.
private final class PassiveViewport: NSView {
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
}

final class MetalStage: NSObject, MTKViewDelegate {
    private let view: MTKView
    private let context: CIContext
    private let queue: MTLCommandQueue
    private let container = PassiveViewport()
    private let colorSpace: CGColorSpace
    private var pending: (CIImage, (Bool) -> Void)?
    private var generation = 0
    private let width: Int
    private let height: Int
    let profile: [String: Any]

    init?(over root: NSView, webView: NSView) {
        guard let device = MTLCreateSystemDefaultDevice(), let commandQueue = device.makeCommandQueue(),
              let previewColorSpace = CGColorSpace(name: CGColorSpace.sRGB)
        else { return nil }
        // On newer systems use a larger working surface only on supported GPUs.
        // The baseline compositor requires no newer Metal SDK symbols.
        var highResolution = false
        if #available(macOS 13, *), device.supportsFamily(.apple7) {
            highResolution = true
        }
        let stageWidth = highResolution ? 960 : 640
        let stageHeight = highResolution ? 540 : 360
        width = stageWidth
        height = stageHeight
        profile = ["width": stageWidth, "height": stageHeight,
                   "title": highResolution ? "Metal preview · High resolution" : "Metal preview · Standard"]
        view = MTKView(frame: .zero, device: device)
        context = CIContext(mtlDevice: device, options: [
            .cacheIntermediates: false, .workingColorSpace: previewColorSpace
        ])
        colorSpace = previewColorSpace
        queue = commandQueue
        super.init()

        view.colorPixelFormat = .bgra8Unorm
        view.framebufferOnly = false
        view.isPaused = true
        view.enableSetNeedsDisplay = false
        view.delegate = self
        let host = NSHostingView(rootView: MetalStageSurface(view: view))
        host.frame = container.bounds
        host.autoresizingMask = [.width, .height]
        container.addSubview(host)
        container.isHidden = true
        root.addSubview(container, positioned: .above, relativeTo: webView)
    }

    func hide() {
        generation += 1
        pending = nil
        container.isHidden = true
    }

    func present(png: String, rect: CGRect, bounds: CGRect, completion: @escaping (Bool) -> Void) {
        guard png.utf8.count <= 8_000_000, rect.width >= 2, rect.height >= 2,
              [rect.minX, rect.minY, rect.width, rect.height].allSatisfy({ $0.isFinite }),
              bounds.insetBy(dx: -1, dy: -1).contains(rect),
              let data = Data(base64Encoded: png), let atlas = CIImage(data: data),
              atlas.extent.size == CGSize(width: CGFloat(width), height: CGFloat(height * 3))
        else {
            hide()
            completion(false)
            return
        }

        // PNG rows are top-to-bottom. Core Image coordinates are bottom-to-top.
        func pass(_ index: Int) -> CIImage {
            let y = CGFloat((2 - index) * height)
            return atlas.cropped(to: CGRect(x: 0, y: y, width: CGFloat(width), height: CGFloat(height)))
                .transformed(by: CGAffineTransform(translationX: 0, y: -y))
        }
        let composed = pass(2).composited(over: pass(1).composited(over: pass(0)))
        container.frame = CGRect(x: rect.minX, y: bounds.height - rect.maxY,
                                 width: rect.width, height: rect.height)
        container.isHidden = false
        container.layoutSubtreeIfNeeded()
        pending = (composed, completion)
        view.draw()
    }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

    func draw(in view: MTKView) {
        guard let (image, completion) = pending else { return }
        pending = nil
        guard let drawable = view.currentDrawable, let buffer = queue.makeCommandBuffer() else {
            hide()
            completion(false)
            return
        }
        let texture = drawable.texture
        let bounds = CGRect(x: 0, y: 0, width: CGFloat(texture.width), height: CGFloat(texture.height))
        let scaled = image.transformed(by: CGAffineTransform(scaleX: bounds.width / image.extent.width,
                                                             y: bounds.height / image.extent.height))
        context.render(scaled, to: texture, commandBuffer: buffer, bounds: bounds, colorSpace: colorSpace)
        let presentedGeneration = generation
        buffer.present(drawable)
        buffer.addCompletedHandler { [weak self] result in
            let success = result.status == .completed
            DispatchQueue.main.async {
                guard let self = self, self.generation == presentedGeneration else { return }
                if !success { self.hide() }
                completion(success)
            }
        }
        buffer.commit()
    }
}
