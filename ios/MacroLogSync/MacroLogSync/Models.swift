import Foundation

struct SwimLapPayload: Codable, Hashable {
    let lapNumber: Int
    let strokeType: String
    let durationSec: Double
    let distanceM: Double
    let strokeCount: Int?
    let restSec: Double?
}

struct RunSplitPayload: Codable, Hashable {
    let splitNumber: Int
    let distanceM: Double
    let durationSec: Double
    let avgHeartRate: Int?
    let elevationGainM: Double?
}

struct WorkoutSyncPayload: Codable, Identifiable {
    var id: String { externalId }
    let externalId: String
    let date: String
    let performedAt: String?
    let workoutType: String
    let activeCalories: Int
    let totalCalories: Int
    let durationMinutes: Int
    let avgHeartRate: Int?
    let elevationGainM: Int?
    let rawSummary: String
    let laps: [SwimLapPayload]
    let splits: [RunSplitPayload]
}

struct ImportHealthRequestBody: Codable {
    let workouts: [WorkoutSyncPayload]
}

struct ImportHealthResponse: Codable {
    let importedCount: Int
    let skippedCount: Int?
}
