import Foundation

/// Hysteresis keeps the viewport from switching quality in every other frame.
struct ViewportPerformance {
    enum Quality: Int, CaseIterable {
        case full, balanced, interactive

        var shadowSize: Int { [1024, 512, 256][rawValue] }
        var postEffects: Bool { self == .full }
        var scale: Double { self == .interactive ? 0.75 : 1 }
    }

    private(set) var quality = Quality.full
    private(set) var frameMilliseconds: Double = 0
    private(set) var latestMilliseconds: Double = 0
    private var slowFrames = 0
    private var fastFrames = 0
    private var lastEnd: Double?

    var fps: Double { frameMilliseconds > 0 ? 1000 / frameMilliseconds : 0 }

    mutating func record(start: Double, end: Double, preparationMilliseconds: Double, continuous: Bool) {
        let render = max(0, end - start) * 1000 + preparationMilliseconds
        let recent = lastEnd.map { end - $0 < 0.35 } ?? false
        let interval = recent && continuous ? (end - (lastEnd ?? end)) * 1000 : 0
        lastEnd = end
        // Demand-driven, isolated scrub events use render latency. During
        // playback, also account for time between consecutive completions.
        let sample = max(1, render, interval)
        latestMilliseconds = sample
        if !recent {
            frameMilliseconds = sample
            slowFrames = 0
            fastFrames = 0
        } else {
            frameMilliseconds += (sample - frameMilliseconds) * 0.2
        }
        if frameMilliseconds > 1000 / 24.0 {
            slowFrames += 1
            fastFrames = 0
            if slowFrames >= 5, let lower = Quality(rawValue: quality.rawValue + 1) {
                quality = lower
                slowFrames = 0
            }
        } else if frameMilliseconds <= 1000 / 28.0 {
            fastFrames += 1
            slowFrames = 0
            if fastFrames >= 48, let higher = Quality(rawValue: quality.rawValue - 1) {
                quality = higher
                fastFrames = 0
            }
        } else {
            slowFrames = 0
            fastFrames = 0
        }
    }

    static func verify() throws {
        var monitor = ViewportPerformance()
        func exercise(_ duration: Double, count: Int, startingAt: Double) {
            for i in 0..<count {
                let start = startingAt + Double(i) * duration
                monitor.record(start: start, end: start + duration, preparationMilliseconds: 0, continuous: true)
            }
        }
        exercise(0.055, count: 16, startingAt: 1)
        guard monitor.quality == .interactive, monitor.fps < 24 else { throw VerificationError() }
        monitor.record(start: 15, end: 15.015, preparationMilliseconds: 0, continuous: false)
        guard monitor.quality == .interactive else { throw VerificationError() }
        exercise(0.022, count: 100, startingAt: 15.022)
        guard monitor.quality == .full, monitor.fps > 28 else { throw VerificationError() }
    }

    private struct VerificationError: LocalizedError {
        var errorDescription: String? { "Adaptive viewport quality failed its downgrade or recovery check." }
    }
}
