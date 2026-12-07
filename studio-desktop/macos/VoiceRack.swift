import AVFoundation
import Foundation

struct VoiceRack: Decodable {
    struct Step: Decodable {
        let pitch: Double
        let rate: Double
    }

    struct BeatPlan: Decodable {
        struct Span: Decodable {
            let frames: Int
            let inputFrames: Int
            let pitch: Double
        }
        let leadFrames: Int
        let spans: [Span]
    }

    let beatPlan: BeatPlan?
    let warmth: Double
    let presence: Double
    let air: Double
    let pitch: Double
    let range: Double
    let rate: Double
    let automation: Bool
    let steps: [Step]

    private struct RackError: LocalizedError {
        let errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    private func validate() throws {
        guard [warmth, presence, air, pitch].allSatisfy({ (-12...12).contains($0) }),
              (0...200).contains(range), (0.65...1.5).contains(rate),
              steps.count == 8, steps.allSatisfy({ (-12...12).contains($0.pitch) && (0.5...1.5).contains($0.rate) }) else {
            throw RackError("The voice rack settings are outside the supported range.")
        }
    }

    func process(_ wav: Data) throws -> Data {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("lightek-voice-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        defer { try? FileManager.default.removeItem(at: directory) }
        let input = directory.appendingPathComponent("input.wav")
        let output = directory.appendingPathComponent("output.wav")
        try wav.write(to: input)
        try render(input: input, output: output)
        return try Data(contentsOf: output)
    }

    func render(input: URL, output: URL) throws {
        try validate()
        let file = try AVAudioFile(forReading: input, commonFormat: .pcmFormatFloat32, interleaved: false)
        let format = file.processingFormat
        let hz = format.sampleRate
        guard hz == 24000, format.channelCount == 1, file.length > 0, file.length <= Int64(120 * hz),
              let source = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(file.length + Int64(hz))) else {
            throw RackError("Choose a mono voice take up to two minutes long.")
        }
        try file.read(into: source)
        let inputLength = Int(source.frameLength)
        guard inputLength > 0, let inputData = source.floatChannelData?[0] else {
            throw RackError("Studio could not read the voice take.")
        }
        source.frameLength = source.frameCapacity
        for i in inputLength..<Int(source.frameLength) { inputData[i] = 0 }
        let pattern = automation ? steps : [Step(pitch: 0, rate: 1)]
        var boundaries = [Int]()
        var speeds = [Double]()
        var pitches = [Double]()
        var outputCount = 0.0
        let lead = beatPlan?.leadFrames ?? 0
        func cents(_ shift: Double) -> Double {
            min(24, max(-24, pitch + shift * range / 100)) * 100
        }
        if let plan = beatPlan {
            guard (0...9000).contains(lead), (1...32).contains(plan.spans.count),
                  plan.spans.allSatisfy({ span in
                      (1800...9000).contains(span.frames) && (1...18000).contains(span.inputFrames)
                      && (-12...12).contains(span.pitch)
                      && span.inputFrames >= span.frames / 2 && span.inputFrames <= 2 * span.frames + 1
                  }), plan.spans.reduce(0, { $0 + $1.inputFrames }) == inputLength else {
                throw RackError("The vocal beat grid does not match the source audio.")
            }
            for span in plan.spans {
                speeds.append(Double(span.inputFrames) / Double(span.frames))
                pitches.append(span.pitch * 100)
                outputCount += Double(span.frames)
                boundaries.append(Int(outputCount))
            }
        } else {
            var start = 0
            for (index, step) in pattern.enumerated() {
                let end = (index + 1) * inputLength / pattern.count
                let speed = min(2, max(0.5, rate * step.rate))
                speeds.append(speed)
                pitches.append(cents(step.pitch))
                outputCount += Double(end - start) / speed
                boundaries.append(Int(outputCount.rounded()))
                start = end
            }
        }
        guard let frames = boundaries.last, frames > 0, Double(frames + lead) <= 120 * hz else {
            throw RackError("The processed take must stay under two minutes.")
        }

        let engine = AVAudioEngine()
        let player = AVAudioPlayerNode()
        let timePitch = AVAudioUnitTimePitch()
        let eq = AVAudioUnitEQ(numberOfBands: 3)
        let filters: [(AVAudioUnitEQFilterType, Float, Double)] = [
            (.lowShelf, 200, warmth), (.parametric, 2500, presence), (.highShelf, 7500, air)
        ]
        for (band, filter) in zip(eq.bands, filters) {
            band.filterType = filter.0
            band.frequency = filter.1
            band.gain = Float(filter.2)
            band.bandwidth = 1.25
            band.bypass = filter.2 == 0
        }
        timePitch.overlap = 12
        timePitch.rate = Float(speeds[0])
        timePitch.pitch = Float(pitches[0])
        if speeds.allSatisfy({ $0 == 1 }) && pitches.allSatisfy({ $0 == 0 }) {
            timePitch.bypass = true
        }
        engine.attach(player)
        engine.attach(timePitch)
        engine.attach(eq)
        engine.connect(player, to: timePitch, format: format)
        engine.connect(timePitch, to: eq, format: format)
        engine.connect(eq, to: engine.mainMixerNode, format: format)
        try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 1024)
        engine.prepare()
        try engine.start()
        defer { player.stop(); engine.stop() }
        // Render continuously through the same units, including the reported processor delay.
        let delay = timePitch.bypass ? 0 : Int((timePitch.auAudioUnit.latency * hz).rounded())
        guard (0...Int(hz / 2)).contains(delay),
              let block = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: engine.manualRenderingMaximumFrameCount),
              let result = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames + lead)),
              let outputData = result.floatChannelData?[0] else {
            throw RackError("Studio could not allocate the offline audio buffers.")
        }
        player.scheduleBuffer(source, at: nil)
        player.play()
        result.frameLength = AVAudioFrameCount(frames + lead)
        for frame in 0..<lead { outputData[frame] = 0 }
        var rendered = 0
        var step = 0
        var stalls = 0
        var peak: Float = 0
        let automated = speeds.count > 1
        let stride = automated ? 128 : 1024
        let ramp = Int(hz * 0.007)
        var appliedRate = Float(speeds[0])
        var appliedPitch = Float(pitches[0])
        while rendered < frames + delay {
            let count = min(stride, frames + delay - rendered)
            let position = max(0, rendered + count / 2 - delay)
            while step + 1 < boundaries.count && position >= boundaries[step] { step += 1 }
            var speed = speeds[step]
            var cents = pitches[step]
            if automated {
                // Smooth both parameters around each step boundary without resetting the player.
                let next = step + 1 < boundaries.count && position >= boundaries[step] - ramp
                let previous = step > 0 && position < boundaries[step - 1] + ramp
                if next || previous {
                    let left = next ? step : step - 1
                    let mix = min(1, max(0, Double(position - boundaries[left] + ramp) / Double(2 * ramp)))
                    speed = speeds[left] + (speeds[left + 1] - speeds[left]) * mix
                    cents = pitches[left] + (pitches[left + 1] - pitches[left]) * mix
                }
                if Float(speed) != appliedRate {
                    appliedRate = Float(speed)
                    timePitch.rate = appliedRate
                }
                if Float(cents) != appliedPitch {
                    appliedPitch = Float(cents)
                    timePitch.pitch = appliedPitch
                }
            }
            let state = try engine.renderOffline(AVAudioFrameCount(count), to: block)
            if state == .cannotDoInCurrentContext {
                stalls += 1
                if stalls < 12 { continue }
            }
            guard state == .success, block.frameLength > 0, let samples = block.floatChannelData?[0] else {
                throw RackError("The native voice processor could not finish this take.")
            }
            stalls = 0
            for i in 0..<Int(block.frameLength) where rendered + i >= delay && rendered + i - delay < frames {
                let sample = samples[i]
                guard sample.isFinite else { throw RackError("The voice processor produced an invalid sample.") }
                outputData[lead + rendered + i - delay] = sample
                peak = max(peak, abs(sample))
            }
            rendered += Int(block.frameLength)
        }
        if peak > 0.98 {
            let gain: Float = 0.98 / peak
            for i in lead..<(frames + lead) { outputData[i] *= gain }
        }
        let outputFile = try AVAudioFile(forWriting: output, settings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: hz, AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false
        ], commonFormat: .pcmFormatFloat32, interleaved: false)
        try outputFile.write(from: result)
    }
}
