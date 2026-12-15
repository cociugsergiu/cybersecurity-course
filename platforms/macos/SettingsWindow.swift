// The part of the settings that belongs to this Mac: the API key and the course folder. The rest is on the Settings page.
import AppKit

final class SettingsWindow: NSWindowController {
    var onKey: ((String?) -> Void)?
    var onFolder: ((URL) -> Void)?
    private let field = NSSecureTextField(), state = NSTextField(wrappingLabelWithString: ""), folder = NSTextField(wrappingLabelWithString: "")
    private let remove = NSButton(title: "Remove Key", target: nil, action: nil), own = NSButton(title: "Use My Library", target: nil, action: nil)

    convenience init() {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 500, height: 330), styleMask: [.titled, .closable], backing: .buffered, defer: false)
        window.title = "Settings"
        window.isReleasedWhenClosed = false
        self.init(window: window)
        field.placeholderString = "Anthropic API key"
        field.setAccessibilityLabel("Anthropic API key")
        field.target = self; field.action = #selector(saveKey)
        let save = NSButton(title: "Save Key", target: self, action: #selector(saveKey))
        save.keyEquivalent = "\r"
        remove.target = self; remove.action = #selector(removeKey)
        own.target = self; own.action = #selector(useOwn)
        let choose = NSButton(title: "Open Course Folder…", target: NSApp.delegate, action: #selector(AppDelegate.openFolder))
        for label in [state, folder] { label.textColor = .secondaryLabelColor; label.preferredMaxLayoutWidth = 450 }
        let rows = NSStackView(views: [heading("AI key"), state, field, NSStackView(views: [save, remove]), heading("Courses"), folder, NSStackView(views: [choose, own])])
        rows.orientation = .vertical
        rows.alignment = .leading
        rows.spacing = 10
        rows.setCustomSpacing(24, after: rows.arrangedSubviews[3])
        rows.edgeInsets = NSEdgeInsets(top: 22, left: 24, bottom: 22, right: 24)
        field.widthAnchor.constraint(equalToConstant: 450).isActive = true
        window.contentView = rows
    }
    private func heading(_ text: String) -> NSTextField { let l = NSTextField(labelWithString: text); l.font = .boldSystemFont(ofSize: 13); return l }

    func show() {
        refresh()
        window?.center()
        showWindow(nil)
        window?.makeKeyAndOrderFront(nil)
    }
    func refresh() {
        let has = Key.read() != nil
        state.stringValue = has ? "A key is saved in your Keychain. Enter another one to replace it." : "Your key is kept in your Keychain. It is sent only to Anthropic, which bills you for what you use."
        remove.isEnabled = has
        folder.stringValue = Places.folder == Places.library ? "Your own library on this Mac" : Places.folder.path
        own.isEnabled = Places.folder != Places.library
    }
    @objc private func saveKey() {
        let key = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !key.isEmpty else { return }
        guard key.count < 400, key.allSatisfy({ $0.isASCII && !$0.isWhitespace }) else { state.stringValue = "That does not look like a key."; return }
        field.stringValue = ""
        guard Key.save(key) else { state.stringValue = "The Keychain did not accept the key."; return }
        refresh()
        onKey?(key)
    }
    @objc private func removeKey() { if Key.save(nil) { onKey?(nil) }; refresh() }
    @objc private func useOwn() { onFolder?(Places.library); refresh() }
}
