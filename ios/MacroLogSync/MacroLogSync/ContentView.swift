import SwiftUI

struct ContentView: View {
    @StateObject private var healthKit = HealthKitManager()
    @StateObject private var client = MacroLogClient()

    @State private var daysBack = 7
    @State private var showSettings = false

    private var unsyncedWorkouts: [WorkoutSyncPayload] {
        healthKit.workouts.filter { !client.syncedIds.contains($0.externalId) }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("Sync Apple Watch workouts")
                                .font(.headline)
                            Spacer()
                            Picker("Range", selection: $daysBack) {
                                Text("3d").tag(3)
                                Text("7d").tag(7)
                                Text("30d").tag(30)
                                Text("90d").tag(90)
                            }
                            .pickerStyle(.segmented)
                            .frame(width: 180)
                        }

                        HStack(spacing: 10) {
                            Button {
                                Task {
                                    await healthKit.fetchRecentWorkouts(daysBack: daysBack)
                                }
                            } label: {
                                Label("Load", systemImage: "arrow.clockwise")
                                    .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.bordered)
                            .disabled(healthKit.isLoading || client.isSyncing)

                            Button {
                                Task {
                                    if healthKit.workouts.isEmpty {
                                        await healthKit.fetchRecentWorkouts(daysBack: daysBack)
                                    }
                                    let batch = unsyncedWorkouts.isEmpty ? healthKit.workouts : unsyncedWorkouts
                                    await client.syncWorkouts(batch)
                                }
                            } label: {
                                if client.isSyncing {
                                    ProgressView()
                                        .frame(maxWidth: .infinity)
                                } else {
                                    Label(
                                        unsyncedWorkouts.isEmpty ? "Sync All" : "Sync New (\(unsyncedWorkouts.count))",
                                        systemImage: "icloud.and.arrow.up"
                                    )
                                    .frame(maxWidth: .infinity)
                                }
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(healthKit.isLoading || client.isSyncing)
                        }

                        if let msg = client.statusMessage {
                            Text(msg)
                                .font(.footnote)
                                .foregroundStyle(.green)
                        }
                        if let err = client.errorMessage ?? healthKit.errorMessage {
                            Text(err)
                                .font(.footnote)
                                .foregroundStyle(.red)
                        }
                    }
                    .padding(.vertical, 4)
                }

                Section {
                    DisclosureGroup("Server Settings", isExpanded: $showSettings) {
                        TextField("Server URL", text: $client.serverURL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                        SecureField("HEALTH_WEBHOOK_SECRET", text: $client.webhookSecret)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Button("Test Connection") {
                            Task { await client.testConnection() }
                        }
                    }
                }

                Section("Recent Workouts (\(healthKit.workouts.count))") {
                    if healthKit.isLoading {
                        HStack {
                            ProgressView()
                            Text("Reading Apple Health...")
                                .foregroundStyle(.secondary)
                        }
                    } else if healthKit.workouts.isEmpty {
                        Text("Tap Load above to read workouts from Apple Health.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(healthKit.workouts) { workout in
                            WorkoutRow(
                                workout: workout,
                                isSynced: client.syncedIds.contains(workout.externalId),
                                isSyncing: client.isSyncing
                            ) {
                                Task { await client.syncWorkouts([workout]) }
                            }
                        }
                    }
                }
            }
            .navigationTitle("MacroLog Sync")
            .task {
                if healthKit.workouts.isEmpty {
                    await healthKit.fetchRecentWorkouts(daysBack: daysBack)
                }
            }
            .onChange(of: daysBack) { _ in
                Task { await healthKit.fetchRecentWorkouts(daysBack: daysBack) }
            }
        }
    }
}

private struct WorkoutRow: View {
    let workout: WorkoutSyncPayload
    let isSynced: Bool
    let isSyncing: Bool
    let onSync: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(workout.workoutType)
                        .font(.subheadline.weight(.semibold))
                    if isSynced {
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                            .font(.caption)
                    }
                }

                Text("\(workout.date) • \(workout.durationMinutes) min • \(workout.activeCalories) kcal\(workout.avgHeartRate.map { " • \($0) bpm" } ?? "")")
                    .font(.caption)
                    .foregroundStyle(.secondary)

                if !workout.laps.isEmpty {
                    Text("\(workout.laps.count) swim laps extracted (strokes & rest included)")
                        .font(.caption2)
                        .foregroundStyle(.blue)
                } else if !workout.splits.isEmpty {
                    Text("\(workout.splits.count) run splits extracted")
                        .font(.caption2)
                        .foregroundStyle(.orange)
                }
            }

            Spacer()

            Button(isSynced ? "Resync" : "Sync") {
                onSync()
            }
            .buttonStyle(.bordered)
            .controlSize(.small)
            .disabled(isSyncing)
        }
        .padding(.vertical, 2)
    }
}

#Preview {
    ContentView()
}
