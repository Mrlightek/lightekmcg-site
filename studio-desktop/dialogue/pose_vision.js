// JavaScript for Automation. Calls the on-device macOS Vision framework.
ObjC.import("Foundation");
ObjC.import("Vision");

function run(args) {
    const directory = args[0];
    const manifestText = $.NSString.stringWithContentsOfFileEncodingError(
        directory + "/frames.json", $.NSUTF8StringEncoding, null);
    const manifest = JSON.parse(ObjC.unwrap(manifestText));
    const names = [
        "Nose", "LeftShoulder", "RightShoulder", "LeftElbow", "RightElbow",
        "LeftWrist", "RightWrist", "LeftHip", "RightHip", "LeftKnee",
        "RightKnee", "LeftAnkle", "RightAnkle"
    ];
    const photo = args[1] === "photo";
    const request = photo ? $.VNDetectFaceRectanglesRequest.alloc.init : $.VNDetectHumanBodyPoseRequest.alloc.init;
    request.usesCPUOnly = true;
    const options = $.NSDictionary.dictionary;
    const requests = $.NSArray.arrayWithObject(request);

    const frames = manifest.frames.map(function (frame) {
        const url = $.NSURL.fileURLWithPath(directory + "/" + frame.file);
        const handler = $.VNImageRequestHandler.alloc.initWithURLOptions(url, options);
        if (!handler.performRequestsError(requests, null)) {
            throw new Error("macOS Vision could not analyze " + frame.file);
        }
        const observations = request.results;
        if (photo) {
            let face = null;
            let maxArea = 0;
            for (let i = 0; i < Number(observations.count); i++) {
                const box = observations.objectAtIndex(i).boundingBox;
                const w = Number(box.size.width);
                const h = Number(box.size.height);
                if (w * h > maxArea) {
                    maxArea = w * h;
                    face = [Number(box.origin.x), Number(box.origin.y), w, h];
                }
            }
            return {time: frame.time, face: face};
        }
        const data = {};
        if (Number(observations.count) > 0) {
            const person = observations.objectAtIndex(0);
            const available = person.availableJointNames;
            const aliases = {};
            for (let i = 0; i < Number(available.count); i++) {
                const key = available.objectAtIndex(i);
                const normalized = ObjC.unwrap(key).toLowerCase().replace(/[^a-z]/g, "");
                aliases[normalized.replace(/joint$/, "")] = key;
            }
            names.forEach(function (name) {
                const joint = aliases[name.toLowerCase()] || $["VNHumanBodyPoseObservationJointName" + name];
                if (!joint) return;
                const point = person.recognizedPointForJointNameError(joint, null);
                if (point && Number(point.confidence) > 0) {
                    const key = name.charAt(0).toLowerCase() + name.slice(1);
                    data[key] = [Number(point.x), Number(point.y), Number(point.confidence)];
                }
            });
        }
        return {time: frame.time, joints: data};
    });
    return JSON.stringify({aspect: manifest.aspect, frames: frames});
}
