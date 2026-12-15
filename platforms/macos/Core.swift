// Starts the shared core as a child process and talks to it over its standard input and output.
// The contract is in platforms/README.md; nothing secret is put in an argument, the environment or a file.
import Foundation
import Security

final class Core {
    private var process: Process?
    private var input: FileHandle?
    /// Called on the main thread when the core stops although nobody asked it to.
    var onUnexpectedExit: (() -> Void)?

    static let log = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/\(Places.name).log")

    /// folder holds course/ (optional) and my/. ready gets the address to open, with its one-time token.
    func start(folder: URL, key: String?, ready: @escaping (Result<URL, Error>) -> Void) {
        let resources = Bundle.main.resourceURL!.appendingPathComponent("app")
        let process = Process(), stdin = Pipe(), stdout = Pipe()
        process.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/node")
        process.arguments = [resources.appendingPathComponent("server/main.ts").path]
        process.currentDirectoryURL = resources
        var env = ProcessInfo.processInfo.environment
        env["ANTHROPIC_API_KEY"] = nil
        env["NODE_OPTIONS"] = nil
        env["COURSE_SHELL"] = "macos"
        env["COURSE_PACK_DIR"] = folder.appendingPathComponent("course").path
        env["COURSE_DATA_DIR"] = folder.appendingPathComponent("my").path
        // The page keeps small things (menu position, effects seen) per address, so the port stays the same when it can.
        env["PORT"] = String(UserDefaults.standard.integer(forKey: "port"))
        process.environment = env
        process.standardInput = stdin
        process.standardOutput = stdout
        FileManager.default.createFile(atPath: Core.log.path, contents: nil)
        if let file = try? FileHandle(forWritingTo: Core.log) { process.standardError = file }

        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { return ready(.failure(Failure.notReady)) }
        let token = bytes.map { String(format: "%02x", $0) }.joined()

        var answered = false // only touched on the main thread
        let answer: (Result<URL, Error>) -> Void = { result in DispatchQueue.main.async { if !answered { answered = true; ready(result) } } }
        var text = ""
        stdout.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil; return }
            guard !answered else { return }
            text += String(decoding: data, as: UTF8.self)
            guard let end = text.firstIndex(of: "\n"),
                  let hello = try? JSONSerialization.jsonObject(with: Data(text[..<end].utf8)) as? [String: Any],
                  hello["ready"] as? Bool == true, let port = hello["port"] as? Int else { return }
            UserDefaults.standard.set(port, forKey: "port")
            answer(.success(URL(string: "http://127.0.0.1:\(port)/?token=\(token)")!))
        }
        process.terminationHandler = { [weak self] ended in
            answer(.failure(Failure.notReady))
            DispatchQueue.main.async { if let self, self.process === ended { self.process = nil; self.input = nil; if answered { self.onUnexpectedExit?() } } }
        }
        do { try process.run() } catch { return answer(.failure(error)) }
        self.process = process
        self.input = stdin.fileHandleForWriting
        send(["token": token, "key": key ?? NSNull()])
    }

    func setKey(_ key: String?) { send(["key": key ?? NSNull()]) }

    /// The core ends itself when its input closes; it is only made to when it does not within two seconds.
    func stop() {
        guard let process else { return }
        self.process = nil
        try? input?.close()
        input = nil
        let until = Date().addingTimeInterval(2)
        while process.isRunning && Date() < until { usleep(20_000) }
        if process.isRunning { process.terminate() }
    }

    private func send(_ message: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message) else { return }
        try? input?.write(contentsOf: data + Data("\n".utf8))
    }

    enum Failure: LocalizedError {
        case notReady
        var errorDescription: String? { "The course engine did not start. Help > Show Log has the details." }
    }
}
