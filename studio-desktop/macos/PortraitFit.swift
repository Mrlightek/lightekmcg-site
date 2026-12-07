import AppKit
import CoreImage
import CoreVideo
import Foundation
import Vision

enum PortraitFit {
    static func landmarks(from data: Data) -> [String: Any] {
        let request = VNDetectFaceLandmarksRequest()
        do {
            try VNImageRequestHandler(data: data, orientation: .up, options: [:]).perform([request])
        } catch {
            return ["error": "Vision could not read this portrait."]
        }
        let faces = request.results ?? []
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
        return ["mouth": [Double(x), Double(y)], "width": Double(width)]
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
