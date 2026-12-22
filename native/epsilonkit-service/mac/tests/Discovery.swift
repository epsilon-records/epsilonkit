import Foundation

@main struct DiscoveryTests {
    static func main() throws {
        let files = FileManager.default
        let root = files.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let bin = root.appendingPathComponent("bin")
        try files.createDirectory(at: bin, withIntermediateDirectories: true)
        defer { try? files.removeItem(at: root) }
        precondition(Providers.scan([root.path]).isEmpty)
        for url in [root.appendingPathComponent("codex"), bin.appendingPathComponent("codex"), bin.appendingPathComponent("gemini")] {
            try Data("#!/bin/sh\nexit 1".utf8).write(to: url)
            try files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: url.path)
        }
        try files.createSymbolicLink(atPath: bin.path + "/claude", withDestinationPath: "codex")
        try files.createDirectory(atPath: bin.path + "/amp", withIntermediateDirectories: false)
        try Data().write(to: bin.appendingPathComponent("aider"))
        let hits = Providers.scan([".", root.path, bin.path, bin.path])
        precondition(hits["codex"]?.path == root.path + "/codex")
        precondition(hits.keys.sorted() == ["claude", "codex", "gemini"])
        print("PASS provider discovery")
    }
}
