import Foundation
import HealthKit

@MainActor
final class HealthKitManager: ObservableObject {
    private let store = HKHealthStore()

    @Published var isAuthorized = false
    @Published var isLoading = false
    @Published var workouts: [WorkoutSyncPayload] = []
    @Published var errorMessage: String?

    private static let dayFormatter: DateFormatter = {
        let df = DateFormatter()
        df.calendar = Calendar(identifier: .gregorian)
        df.locale = Locale(identifier: "en_US_POSIX")
        df.timeZone = .current
        df.dateFormat = "yyyy-MM-dd"
        return df
    }()

    private static let isoFormatter: ISO8601DateFormatter = {
        let fmt = ISO8601DateFormatter()
        fmt.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fmt
    }()

    func requestAuthorization() async -> Bool {
        guard HKHealthStore.isHealthDataAvailable() else {
            errorMessage = "Apple Health is not available on this device."
            return false
        }

        let readTypes: Set<HKObjectType> = [
            HKObjectType.workoutType(),
            HKQuantityType(.activeEnergyBurned),
            HKQuantityType(.basalEnergyBurned),
            HKQuantityType(.heartRate),
            HKQuantityType(.distanceSwimming),
            HKQuantityType(.swimmingStrokeCount),
            HKQuantityType(.distanceWalkingRunning),
            HKQuantityType(.distanceCycling),
        ]

        do {
            try await store.requestAuthorization(toShare: [], read: readTypes)
            isAuthorized = true
            errorMessage = nil
            return true
        } catch {
            errorMessage = "Health authorization failed: \(error.localizedDescription)"
            return false
        }
    }

    func fetchRecentWorkouts(daysBack: Int = 7) async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        if !isAuthorized {
            let ok = await requestAuthorization()
            if !ok { return }
        }

        let startDate = Calendar.current.date(byAdding: .day, value: -daysBack, to: Date()) ?? Date().addingTimeInterval(-Double(daysBack) * 86400)
        let predicate = HKQuery.predicateForSamples(withStart: startDate, end: Date(), options: .strictStartDate)

        do {
            let hkWorkouts = try await queryWorkouts(predicate: predicate, limit: HKObjectQueryNoLimit)
            var payloads: [WorkoutSyncPayload] = []
            payloads.reserveCapacity(hkWorkouts.count)

            for w in hkWorkouts {
                let payload = await buildPayload(for: w)
                payloads.append(payload)
            }
            workouts = payloads
        } catch {
            errorMessage = "Failed to load workouts: \(error.localizedDescription)"
        }
    }

    private func queryWorkouts(predicate: NSPredicate, limit: Int) async throws -> [HKWorkout] {
        try await withCheckedThrowingContinuation { continuation in
            let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
            let query = HKSampleQuery(
                sampleType: HKObjectType.workoutType(),
                predicate: predicate,
                limit: limit,
                sortDescriptors: [sort]
            ) { _, samples, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                let workouts = (samples as? [HKWorkout]) ?? []
                continuation.resume(returning: workouts)
            }
            store.execute(query)
        }
    }

    private func queryCumulativeSum(
        typeIdentifier: HKQuantityTypeIdentifier,
        unit: HKUnit,
        start: Date,
        end: Date
    ) async -> Double? {
        await withCheckedContinuation { continuation in
            let qtyType = HKQuantityType(typeIdentifier)
            let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
            let query = HKStatisticsQuery(
                quantityType: qtyType,
                quantitySamplePredicate: predicate,
                options: .cumulativeSum
            ) { _, stats, _ in
                let value = stats?.sumQuantity()?.doubleValue(for: unit)
                continuation.resume(returning: value)
            }
            store.execute(query)
        }
    }

    private func queryDiscreteAverage(
        typeIdentifier: HKQuantityTypeIdentifier,
        unit: HKUnit,
        start: Date,
        end: Date
    ) async -> Double? {
        await withCheckedContinuation { continuation in
            let qtyType = HKQuantityType(typeIdentifier)
            let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
            let query = HKStatisticsQuery(
                quantityType: qtyType,
                quantitySamplePredicate: predicate,
                options: .discreteAverage
            ) { _, stats, _ in
                let value = stats?.averageQuantity()?.doubleValue(for: unit)
                continuation.resume(returning: value)
            }
            store.execute(query)
        }
    }

    private func buildPayload(for workout: HKWorkout) async -> WorkoutSyncPayload {
        let dateStr = Self.dayFormatter.string(from: workout.startDate)
        let durationMinutes = max(1, Int((workout.duration / 60.0).rounded()))

        var activeKcalOpt =
            workout.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie())
        if activeKcalOpt == nil {
            activeKcalOpt = await queryCumulativeSum(
                typeIdentifier: .activeEnergyBurned,
                unit: .kilocalorie(),
                start: workout.startDate,
                end: workout.endDate
            )
        }
        let activeKcalDouble = activeKcalOpt ?? 0
        let activeCalories = max(0, Int(activeKcalDouble.rounded()))

        let basalKcalDouble =
            workout.statistics(for: HKQuantityType(.basalEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie())
            ?? 0
        let totalCalories = max(activeCalories, Int((activeKcalDouble + basalKcalDouble).rounded()))

        let hrUnit = HKUnit.count().unitDivided(by: .minute())
        var avgHrDouble =
            workout.statistics(for: HKQuantityType(.heartRate))?.averageQuantity()?.doubleValue(for: hrUnit)
        if avgHrDouble == nil {
            avgHrDouble = await queryDiscreteAverage(
                typeIdentifier: .heartRate,
                unit: hrUnit,
                start: workout.startDate,
                end: workout.endDate
            )
        }
        let avgHeartRate = avgHrDouble.flatMap { ($0 >= 20 && $0 <= 260) ? Int($0.rounded()) : nil }

        let elevMeters = (workout.metadata?[HKMetadataKeyElevationAscended] as? HKQuantity)?.doubleValue(for: .meter())
        let elevationGainM = elevMeters.flatMap { ($0 >= 0 && $0 <= 20000) ? Int($0.rounded()) : nil }

        let isIndoor = (workout.metadata?[HKMetadataKeyIndoorWorkout] as? Bool) ?? false
        let workoutType = labelForActivity(workout.workoutActivityType, isIndoor: isIndoor)

        var laps: [SwimLapPayload] = []
        var splits: [RunSplitPayload] = []

        if workout.workoutActivityType == .swimming {
            laps = await extractSwimLaps(for: workout)
        } else if workout.workoutActivityType == .running {
            splits = await extractRunSplits(for: workout, totalElevationM: elevationGainM)
        }

        let summaryParts: [String] = [
            "Synced from Apple Health (\(workoutType))",
            "\(durationMinutes) min",
            "\(activeCalories) kcal",
            laps.isEmpty ? nil : "\(laps.count) swim laps",
            splits.isEmpty ? nil : "\(splits.count) splits",
        ].compactMap { $0 }

        return WorkoutSyncPayload(
            externalId: workout.uuid.uuidString,
            date: dateStr,
            performedAt: Self.isoFormatter.string(from: workout.endDate),
            workoutType: workoutType,
            activeCalories: activeCalories,
            totalCalories: totalCalories,
            durationMinutes: durationMinutes,
            avgHeartRate: avgHeartRate,
            elevationGainM: elevationGainM,
            rawSummary: summaryParts.joined(separator: " • "),
            laps: laps,
            splits: splits
        )
    }

    private func extractSwimLaps(for workout: HKWorkout) async -> [SwimLapPayload] {
        let defaultPoolM = (workout.metadata?[HKMetadataKeyLapLength] as? HKQuantity)?.doubleValue(for: .meter()) ?? 25.0
        let events = (workout.workoutEvents ?? []).filter { $0.type == .lap || $0.type == .segment }
        let lapEvents = events.filter { $0.type == .lap }
        let sourceEvents = lapEvents.isEmpty ? events : lapEvents

        var result: [SwimLapPayload] = []
        result.reserveCapacity(sourceEvents.count)

        for (index, event) in sourceEvents.enumerated() {
            let interval = event.dateInterval
            let durationSec = max(1.0, interval.duration)

            let strokeName = strokeNameFor(event.metadata?[HKMetadataKeySwimmingStrokeStyle] as? Int)
            let explicitDist = (event.metadata?[HKMetadataKeyLapLength] as? HKQuantity)?.doubleValue(for: .meter())
            let queriedDist = await queryCumulativeSum(
                typeIdentifier: .distanceSwimming,
                unit: .meter(),
                start: interval.start,
                end: interval.end
            )
            let distanceM = max(1.0, explicitDist ?? (queriedDist != nil && queriedDist! > 0 ? queriedDist! : defaultPoolM))

            let strokesDouble = await queryCumulativeSum(
                typeIdentifier: .swimmingStrokeCount,
                unit: .count(),
                start: interval.start,
                end: interval.end
            )
            let strokeCount = strokesDouble.map { max(0, Int($0.rounded())) }

            var restSec: Double? = nil
            if index + 1 < sourceEvents.count {
                let gap = sourceEvents[index + 1].dateInterval.start.timeIntervalSince(interval.end)
                if gap > 0.5 {
                    restSec = (gap * 10).rounded() / 10
                }
            }

            result.append(
                SwimLapPayload(
                    lapNumber: index + 1,
                    strokeType: strokeName,
                    durationSec: (durationSec * 10).rounded() / 10,
                    distanceM: (distanceM * 10).rounded() / 10,
                    strokeCount: strokeCount,
                    restSec: restSec
                )
            )
        }

        return result
    }

    private func extractRunSplits(for workout: HKWorkout, totalElevationM: Int?) async -> [RunSplitPayload] {
        let events = (workout.workoutEvents ?? []).filter { $0.type == .segment || $0.type == .lap }
        let hrUnit = HKUnit.count().unitDivided(by: .minute())

        if !events.isEmpty {
            var splits: [RunSplitPayload] = []
            for (index, event) in events.enumerated() {
                let interval = event.dateInterval
                let dist = await queryCumulativeSum(
                    typeIdentifier: .distanceWalkingRunning,
                    unit: .meter(),
                    start: interval.start,
                    end: interval.end
                )
                let hr = await queryDiscreteAverage(
                    typeIdentifier: .heartRate,
                    unit: hrUnit,
                    start: interval.start,
                    end: interval.end
                )
                splits.append(
                    RunSplitPayload(
                        splitNumber: index + 1,
                        distanceM: max(1.0, ((dist ?? 1000.0) * 10).rounded() / 10),
                        durationSec: max(1.0, (interval.duration * 10).rounded() / 10),
                        avgHeartRate: hr.flatMap { ($0 >= 20 && $0 <= 260) ? Int($0.rounded()) : nil },
                        elevationGainM: nil
                    )
                )
            }
            return splits
        }

        var totalDistOpt =
            workout.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity()?.doubleValue(for: .meter())
        if totalDistOpt == nil {
            totalDistOpt = await queryCumulativeSum(
                typeIdentifier: .distanceWalkingRunning,
                unit: .meter(),
                start: workout.startDate,
                end: workout.endDate
            )
        }
        let totalDistM = totalDistOpt ?? 0

        guard totalDistM > 0 else { return [] }

        let splitCount = max(1, Int((totalDistM / 1000.0).rounded()))
        let perDist = (totalDistM / Double(splitCount)).rounded()
        let perSec = (workout.duration / Double(splitCount)).rounded()
        let perElev = totalElevationM.map { (($0 > 0 ? Double($0) / Double(splitCount) : 0) * 10).rounded() / 10 }

        return (1...splitCount).map { idx in
            RunSplitPayload(
                splitNumber: idx,
                distanceM: max(1, perDist),
                durationSec: max(1, perSec),
                avgHeartRate: nil,
                elevationGainM: perElev
            )
        }
    }

    private func strokeNameFor(_ raw: Int?) -> String {
        guard let raw, let style = HKSwimmingStrokeStyle(rawValue: raw) else {
            return "unknown"
        }
        switch style {
        case .freestyle: return "freestyle"
        case .backstroke: return "backstroke"
        case .breaststroke: return "breaststroke"
        case .butterfly: return "butterfly"
        case .mixed: return "mixed"
        case .kickboard: return "kickboard"
        case .unknown: return "unknown"
        @unknown default: return "unknown"
        }
    }

    private func labelForActivity(_ type: HKWorkoutActivityType, isIndoor: Bool) -> String {
        switch type {
        case .swimming:
            return isIndoor ? "Pool Swim" : "Swim"
        case .running:
            return isIndoor ? "Treadmill Run" : "Outdoor Run"
        case .traditionalStrengthTraining:
            return "Strength Training"
        case .functionalStrengthTraining:
            return "Functional Strength Training"
        case .soccer:
            return "Soccer"
        case .tennis:
            return "Tennis"
        case .cycling:
            return isIndoor ? "Indoor Cycling" : "Cycling"
        case .walking:
            return "Walk"
        case .highIntensityIntervalTraining:
            return "HIIT"
        case .rowing:
            return "Rowing"
        case .elliptical:
            return "Elliptical"
        default:
            return "Workout"
        }
    }
}
