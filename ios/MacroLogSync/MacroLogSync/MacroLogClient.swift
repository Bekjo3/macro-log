import Foundation
import Security

@MainActor
final class MacroLogClient: ObservableObject {
    private static let urlKey = "macrolog_server_url"
    private static let syncedIdsKey = "macrolog_synced_uuids"
    private static let keychainService = "dev.macrolog.MacroLogSync"
    private static let keychainAccount = "health_webhook_secret"

    @Published var serverURL: String {
        didSet { UserDefaults.standard.set(serverURL, forKey: Self.urlKey) }
    }

    @Published var webhookSecret: String {
        didSet { Self.saveKeychainSecret(webhookSecret) }
    }

    @Published var syncedIds: Set<String> {
        didSet { UserDefaults.standard.set(Array(syncedIds), forKey: Self.syncedIdsKey) }
    }

    @Published var statusMessage: String?
    @Published var errorMessage: String?
    @Published var isSyncing = false

    init() {
        self.serverURL = UserDefaults.standard.string(forKey: Self.urlKey) ?? "https://macrolog.dev"
        self.webhookSecret = Self.loadKeychainSecret()
        let saved = UserDefaults.standard.stringArray(forKey: Self.syncedIdsKey) ?? []
        self.syncedIds = Set(saved)
    }

    private func endpointURL() throws -> URL {
        let trimmed = serverURL.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(trimmed)/api/workouts/import-health"),
              url.scheme == "https" || url.scheme == "http" else {
            throw NSError(domain: "MacroLogClient", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid server URL."])
        }
        return url
    }

    func testConnection() async {
        statusMessage = nil
        errorMessage = nil
        do {
            let url = try endpointURL()
            var req = URLRequest(url: url)
            req.httpMethod = "GET"
            let secret = webhookSecret.trimmingCharacters(in: .whitespacesAndNewlines)
            if !secret.isEmpty {
                req.setValue(secret, forHTTPHeaderField: "x-webhook-secret")
            }

            let (_, response) = try await URLSession.shared.data(for: req)
            guard let http = response as? HTTPURLResponse else {
                errorMessage = "No HTTP response."
                return
            }
            if (200...299).contains(http.statusCode) {
                statusMessage = "Connected to \(url.host ?? "server") cleanly."
            } else if http.statusCode == 401 {
                errorMessage = "Unauthorized (401). Check your Webhook Secret."
            } else {
                errorMessage = "Server returned HTTP \(http.statusCode)."
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func syncWorkouts(_ workouts: [WorkoutSyncPayload]) async {
        guard !workouts.isEmpty else {
            statusMessage = "No workouts to sync."
            return
        }

        isSyncing = true
        statusMessage = nil
        errorMessage = nil
        defer { isSyncing = false }

        do {
            let url = try endpointURL()
            let secret = webhookSecret.trimmingCharacters(in: .whitespacesAndNewlines)
            let chunkSize = 20
            var totalImported = 0
            var totalSkipped = 0

            for startIndex in stride(from: 0, to: workouts.count, by: chunkSize) {
                let endIndex = min(startIndex + chunkSize, workouts.count)
                let batch = Array(workouts[startIndex..<endIndex])

                var req = URLRequest(url: url)
                req.httpMethod = "POST"
                req.setValue("application/json", forHTTPHeaderField: "Content-Type")
                if !secret.isEmpty {
                    req.setValue(secret, forHTTPHeaderField: "x-webhook-secret")
                }
                req.httpBody = try JSONEncoder().encode(ImportHealthRequestBody(workouts: batch))

                let (data, response) = try await URLSession.shared.data(for: req)
                guard let http = response as? HTTPURLResponse else {
                    errorMessage = "No HTTP response."
                    return
                }

                if (200...299).contains(http.statusCode) {
                    let decoded = try JSONDecoder().decode(ImportHealthResponse.self, from: data)
                    for w in batch {
                        syncedIds.insert(w.externalId)
                    }
                    totalImported += decoded.importedCount
                    totalSkipped += decoded.skippedCount ?? 0
                } else {
                    let bodyText = String(data: data, encoding: .utf8) ?? ""
                    errorMessage = "Sync failed (HTTP \(http.statusCode)): \(bodyText)"
                    return
                }
            }

            if totalImported == 0 && totalSkipped > 0 {
                statusMessage = "Already up to date (\(totalSkipped) already synced)."
            } else if totalSkipped > 0 {
                statusMessage = "Synced \(totalImported) new workout(s) (\(totalSkipped) already synced)."
            } else {
                statusMessage = "Synced \(totalImported) workout(s) to MacroLog."
            }
        } catch {
            errorMessage = "Sync failed: \(error.localizedDescription)"
        }
    }

    private static func saveKeychainSecret(_ value: String) {
        let data = Data(value.utf8)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
        ]
        SecItemDelete(query as CFDictionary)
        guard !value.isEmpty else { return }
        var item = query
        item[kSecValueData as String] = data
        SecItemAdd(item as CFDictionary, nil)
    }

    private static func loadKeychainSecret() -> String {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var ref: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &ref)
        guard status == errSecSuccess, let data = ref as? Data else {
            return ""
        }
        return String(data: data, encoding: .utf8) ?? ""
    }
}
