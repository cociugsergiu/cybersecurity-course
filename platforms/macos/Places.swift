// Where things are kept on a Mac: the key in the Keychain, courses in a folder.
import Foundation
import Security

enum Places {
    static let name = Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String ?? "Course"

    /// The app's own library. The identifier, not the name, so renaming the app keeps everyone's courses.
    static let library = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(Bundle.main.bundleIdentifier ?? "course-studio")

    /// The folder in use: the app's own library, or one the person opened that has course/course.json in it.
    static var folder: URL {
        get {
            if let path = UserDefaults.standard.string(forKey: "folder"), isCourseFolder(URL(fileURLWithPath: path)) { return URL(fileURLWithPath: path) }
            return library
        }
        set { UserDefaults.standard.set(newValue == library ? nil : newValue.path, forKey: "folder") }
    }
    static func isCourseFolder(_ url: URL) -> Bool { FileManager.default.fileExists(atPath: url.appendingPathComponent("course/course.json").path) }
}

enum Key {
    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: Bundle.main.bundleIdentifier ?? "course-studio", kSecAttrAccount as String: "anthropic-api-key"]
    }
    static func read() -> String? {
        var item: CFTypeRef?
        let ask = query.merging([kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]) { $1 }
        guard SecItemCopyMatching(ask as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
    static func save(_ key: String?) -> Bool {
        guard let key else { let s = SecItemDelete(query as CFDictionary); return s == errSecSuccess || s == errSecItemNotFound }
        let value = [kSecValueData as String: Data(key.utf8)]
        let status = SecItemUpdate(query as CFDictionary, value as CFDictionary)
        if status == errSecItemNotFound { return SecItemAdd(query.merging(value) { $1 } as CFDictionary, nil) == errSecSuccess }
        return status == errSecSuccess
    }
}
