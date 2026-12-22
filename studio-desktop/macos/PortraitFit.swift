import AppKit
import CoreImage
import CoreVideo
import Foundation
import ImageIO
import Vision

enum PortraitFit {
    static func landmarks(from data: Data, forTrace: Bool = false) -> [String: Any] {
        let request = VNDetectFaceLandmarksRequest()
        do {
            try VNImageRequestHandler(data: data, orientation: .up, options: [:]).perform([request])
        } catch {
            return ["error": "Vision could not read this portrait."]
        }
        let faces = request.results ?? []
        if forTrace && faces.count > 1 { return ["multipleFaces": true] }
        guard faces.count == 1, let face = faces.first,
              let lips = face.landmarks?.outerLips else {
            return ["error": "Use a single front-facing portrait or place the mouth guide manually."]
        }
        let points = lips.normalizedPoints
        guard let minX = points.map({ $0.x }).min(), let maxX = points.map({ $0.x }).max(),
              let minY = points.map({ $0.y }).min(), let maxY = points.map({ $0.y }).max() else {
            return ["error": "Vision could not locate the lips."]
        }
        let bounds = face.boundingBox
        let width = (maxX - minX) * bounds.width
        guard width >= 0.03 && width <= 0.35 else {
            return ["error": "Crop the portrait so the face is easier to fit, or use the manual guide."]
        }
        let x = bounds.minX + (minX + maxX) * 0.5 * bounds.width
        let y = 1 - (bounds.minY + (minY + maxY) * 0.5 * bounds.height)
        if !forTrace { return ["mouth": [Double(x), Double(y)], "width": Double(width)] }
        guard let leftEye = face.landmarks?.leftEye, let rightEye = face.landmarks?.rightEye else {
            return ["error": "Vision could not locate both eyes."]
        }
        func sourcePoint(_ x: CGFloat, _ y: CGFloat) -> [Double] {
            [Double(bounds.minX + x * bounds.width), Double(1 - bounds.minY - y * bounds.height)]
        }
        func eyeCenter(_ eye: VNFaceLandmarkRegion2D) -> [Double] {
            let samples = eye.normalizedPoints
            let count = CGFloat(max(1, samples.count))
            return sourcePoint(samples.map { $0.x }.reduce(0, +) / count,
                               samples.map { $0.y }.reduce(0, +) / count)
        }
        let inner = face.landmarks?.innerLips?.normalizedPoints ?? []
        let seam = (0...12).map { index -> [Double] in
            let at = minX + (maxX - minX) * CGFloat(index) / 12
            func crossings(_ contour: [CGPoint]) -> [CGFloat] {
                contour.indices.compactMap { i in
                    let a = contour[i], b = contour[(i + 1) % contour.count]
                    guard a.x != b.x, min(a.x, b.x) <= at, at <= max(a.x, b.x) else { return nil }
                    return a.y + (b.y - a.y) * (at - a.x) / (b.x - a.x)
                }
            }
            let middle = crossings(inner)
            let available = middle.isEmpty ? crossings(points) : middle
            let low = available.min() ?? (minY + maxY) / 2
            let high = available.max() ?? low
            return sourcePoint(at, (low + high) / 2)
        }
        let eyeRegions = [leftEye, rightEye].sorted { eyeCenter($0)[0] < eyeCenter($1)[0] }
        func path(_ region: VNFaceLandmarkRegion2D?) -> [[Double]] {
            return region?.normalizedPoints.map { sourcePoint($0.x, $0.y) } ?? []
        }
        return ["eyes": eyeRegions.map(eyeCenter), "mouth": seam,
                "contour": path(face.landmarks?.faceContour),
                "nose": path(face.landmarks?.nose),
                "outerLips": path(lips),
                "lids": eyeRegions.map { $0.normalizedPoints.map { sourcePoint($0.x, $0.y) } }]
    }
    static func trace(from data: Data, outline: [[Double]]) -> [String: Any] {
        guard (3...300).contains(outline.count),
              outline.allSatisfy({ $0.count == 2 && $0.allSatisfy { $0.isFinite && (0...1).contains($0) } }),
              let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
              (1...4096).contains(image.width), (1...4096).contains(image.height),
              let colors = CGColorSpace(name: CGColorSpace.sRGB),
              let canvas = CGContext(data: nil, width: image.width, height: image.height,
                                     bitsPerComponent: 8, bytesPerRow: 0, space: colors,
                                     bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
            return ["error": "Studio could not read the portrait or its outline."]
        }
        let width = CGFloat(image.width), height = CGFloat(image.height)
        canvas.setAllowsAntialiasing(true)
        canvas.setShouldAntialias(true)
        canvas.beginPath()
        for (index, pair) in outline.enumerated() {
            let point = CGPoint(x: CGFloat(pair[0]) * width, y: CGFloat(1 - pair[1]) * height)
            if index == 0 { canvas.move(to: point) } else { canvas.addLine(to: point) }
        }
        canvas.closePath()
        canvas.clip()
        canvas.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        guard let result = canvas.makeImage(),
              let png = NSBitmapImageRep(cgImage: result).representation(using: .png, properties: [:]) else {
            return ["error": "Studio could not render the traced portrait."]
        }
        return ["art": "data:image/png;base64," + png.base64EncodedString()]
    }

    static var supportsCutout: Bool {
        #if LIGHTEK_PERSON_SEGMENTATION
        if #available(macOS 12.0, *) { return true }
        #endif
        return false
    }

    static func cutout(from data: Data) -> [String: Any] {
        #if LIGHTEK_PERSON_SEGMENTATION
        if #available(macOS 12.0, *) { return segment(from: data) }
        #endif
        return ["error": "Trace the outline on this version of macOS."]
    }

    #if LIGHTEK_PERSON_SEGMENTATION
    @available(macOS 12.0, *)
    private static func segment(from data: Data) -> [String: Any] {
        let request = VNGeneratePersonSegmentationRequest()
        request.qualityLevel = .balanced
        request.outputPixelFormat = kCVPixelFormatType_OneComponent8
        do {
            try VNImageRequestHandler(data: data, orientation: .up, options: [:]).perform([request])
            guard let image = CIImage(data: data), let pixels = request.results?.first?.pixelBuffer else {
                return ["error": "Vision could not isolate a person in this photo."]
            }
            let raw = CIImage(cvPixelBuffer: pixels)
            let bounds = image.extent
            let mask = raw.transformed(by: CGAffineTransform(
                scaleX: bounds.width / raw.extent.width, y: bounds.height / raw.extent.height))
            let composite = image.applyingFilter("CIBlendWithMask", parameters: [
                kCIInputMaskImageKey: mask,
                kCIInputBackgroundImageKey: CIImage(color: .clear).cropped(to: bounds)
            ])
            guard let result = CIContext().createCGImage(composite, from: bounds),
                  let png = NSBitmapImageRep(cgImage: result).representation(using: .png, properties: [:]) else {
                return ["error": "Studio could not render the cutout."]
            }
            return ["art": "data:image/png;base64," + png.base64EncodedString()]
        } catch {
            return ["error": "Vision could not remove this background. Trace the outline instead."]
        }
    }

    #endif
}
