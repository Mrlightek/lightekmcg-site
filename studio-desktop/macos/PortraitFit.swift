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
}
