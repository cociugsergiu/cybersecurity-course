// The Mac window around the shared app: one window, the menus, and links that leave the app.
import AppKit
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    private let core = Core()
    private var window: NSWindow!, web: WKWebView!, tint: NSKeyValueObservation?
    private var origin: URL?
    private lazy var settings: SettingsWindow = {
        let s = SettingsWindow()
        s.onKey = { [weak self] key in self?.core.setKey(key); DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self?.web.reload() } }
        s.onFolder = { [weak self] in self?.use($0) }
        return s
    }()

    func applicationDidFinishLaunching(_: Notification) {
        signal(SIGPIPE, SIG_IGN)
        NSApp.mainMenu = menu()
        let setup = WKWebViewConfiguration()
        setup.preferences.javaScriptCanOpenWindowsAutomatically = false
        web = WKWebView(frame: .zero, configuration: setup)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsMagnification = true
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 860), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = Places.name
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true // the title bar takes the color of the course's style
        window.minSize = NSSize(width: 420, height: 520)
        window.contentView = web
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("main")
        tint = web.observe(\.underPageBackgroundColor, options: [.initial, .new]) { [weak self] web, _ in self?.window.backgroundColor = web.underPageBackgroundColor }
        core.onUnexpectedExit = { [weak self] in self?.failed("The course engine stopped. Everything you did is saved.") }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
        open()
    }
    func applicationShouldTerminateAfterLastWindowClosed(_: NSApplication) -> Bool { true }
    func applicationWillTerminate(_: Notification) { core.stop() }
    func applicationSupportsSecureRestorableState(_: NSApplication) -> Bool { true }
    // Settings may still be open: the app ends with its main window.
    func windowWillClose(_: Notification) { NSApp.terminate(nil) }

    // MARK: Starting

    private func open() {
        core.start(folder: Places.folder, key: Key.read()) { [weak self] result in
            guard let self else { return }
            switch result {
            case .success(let url):
                self.origin = url
                self.web.load(URLRequest(url: url))
            case .failure(let error): self.failed(error.localizedDescription)
            }
        }
    }
    private func failed(_ text: String) {
        let alert = NSAlert()
        alert.messageText = text
        alert.addButton(withTitle: "Try Again")
        alert.addButton(withTitle: "Quit")
        if alert.runModal() == .alertFirstButtonReturn { open() } else { NSApp.terminate(nil) }
    }
    private func use(_ folder: URL) {
        Places.folder = folder
        core.stop()
        open()
    }

    // MARK: Menu actions

    @objc func showSettings() { settings.show() }
    @objc func openFolder() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.message = "Choose a folder that has a course in it: course/ for the course, my/ for your progress."
        guard panel.runModal() == .OK, let url = panel.url else { return }
        guard Places.isCourseFolder(url) else {
            let alert = NSAlert()
            alert.messageText = "There is no course in this folder"
            alert.informativeText = "The folder needs a file course/course.json."
            alert.runModal()
            return
        }
        use(url)
        settings.refresh()
    }
    @objc private func go(_ item: NSMenuItem) {
        guard let page = item.representedObject as? String else { return }
        web.evaluateJavaScript("location.hash = '#\(page)'") // page is one of the fixed names in menu()
    }
    @objc private func reload() { web.reload() }
    @objc private func zoomIn() { web.pageZoom = min(2, web.pageZoom + 0.1) }
    @objc private func zoomOut() { web.pageZoom = max(0.6, web.pageZoom - 0.1) }
    @objc private func zoomReset() { web.pageZoom = 1 }
    @objc private func showLog() { NSWorkspace.shared.activateFileViewerSelecting([Core.log]) }

    private func menu() -> NSMenu {
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command, to target: AnyObject? = nil) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
            i.keyEquivalentModifierMask = mods
            i.target = target
            return i
        }
        func page(_ title: String, _ name: String, _ key: String) -> NSMenuItem { let i = item(title, #selector(go), key, to: self); i.representedObject = name; return i }
        func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem { let m = NSMenu(title: title); m.items = items; let i = NSMenuItem(); i.submenu = m; return i }
        let name = Places.name, windows = menu("Window", [item("Minimize", #selector(NSWindow.performMiniaturize), "m"), item("Zoom", #selector(NSWindow.performZoom))])
        NSApp.windowsMenu = windows.submenu
        let bar = NSMenu()
        bar.items = [
            menu(name, [item("About \(name)", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(), item("Settings…", #selector(showSettings), ",", to: self), .separator(),
                        item("Hide \(name)", #selector(NSApplication.hide), "h"), item("Hide Others", #selector(NSApplication.hideOtherApplications), "h", [.command, .option]), item("Show All", #selector(NSApplication.unhideAllApplications)), .separator(),
                        item("Quit \(name)", #selector(NSApplication.terminate), "q")]),
            menu("File", [page("New Course…", "create", "n"), item("Open Course Folder…", #selector(openFolder), "o", to: self), .separator(), item("Close", #selector(NSWindow.performClose), "w")]),
            menu("Edit", [item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(), item("Cut", #selector(NSText.cut), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste), "v"), item("Select All", #selector(NSText.selectAll), "a")]),
            menu("View", [page("Today", "today", "1"), page("Roadmap", "roadmap", "2"), page("Lessons", "lessons", "3"), page("Courses", "courses", "4"), .separator(),
                          item("Reload", #selector(reload), "r", to: self), item("Actual Size", #selector(zoomReset), "0", to: self), item("Zoom In", #selector(zoomIn), "+", to: self), item("Zoom Out", #selector(zoomOut), "-", to: self), .separator(),
                          item("Enter Full Screen", #selector(NSWindow.toggleFullScreen), "f", [.command, .control])]),
            windows,
            menu("Help", [page("How It Works", "guide", "?"), item("Show Log", #selector(showLog), to: self)]),
        ]
        return bar
    }

    // MARK: The page

    /// The window shows the app and nothing else. A web link the person clicked opens in their browser.
    func webView(_: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == "http", url.host == origin?.host, url.port == origin?.port { return decisionHandler(.allow) }
        if action.navigationType == .linkActivated { openOutside(url) }
        decisionHandler(.cancel)
    }
    func webView(_: WKWebView, createWebViewWith _: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures _: WKWindowFeatures) -> WKWebView? {
        if action.navigationType == .linkActivated, let url = action.request.url { openOutside(url) }
        return nil
    }
    private func openOutside(_ url: URL) { if ["https", "http"].contains(url.scheme) { NSWorkspace.shared.open(url) } }
    func webViewWebContentProcessDidTerminate(_ web: WKWebView) { web.reload() }

    func webView(_: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame _: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }
    func webView(_: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame _: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }
}

@main
enum Main {
    static func main() {
        let app = NSApplication.shared, delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }
}
