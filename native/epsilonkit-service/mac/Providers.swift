import Foundation

enum Providers {
    // Commands and aliases from shared/agent-launch/catalog/tui-agent-config.ts.
    static let commands = """
    codex claude codebuddy cbc openclaude autohand ante traecli opencode opencode2 mimo mcode
    pi omp prime-agent qodercli qoder qoderclicn qodercn gemini agy aider goose amp kilo kiro-cli
    crush auggie cline freebuff codebuff command-code cn cursor-agent droid kimi kimi-code vibe
    mistral-vibe qwen acli hermes openclaw copilot grok muse dsh-tui dst zcode devin jcode reasonix
    """.split(whereSeparator: { $0.isWhitespace }).map(String.init)

    static func directories() -> [String] {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        let paths = ProcessInfo.processInfo.environment["PATH"] ?? ""
        let user = [".local/bin", ".npm-global/bin", ".volta/bin", ".bun/bin", ".cargo/bin",
                    ".asdf/shims", ".local/share/mise/shims", "bin"].map { home + "/" + $0 }
        let nvm = home + "/.nvm/versions/node"
        let versions = (try? FileManager.default.contentsOfDirectory(atPath: nvm)) ?? []
        return paths.split(separator: ":").map(String.init) + user +
            ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"] +
            versions.sorted { $0.compare($1, options: .numeric) == .orderedDescending }.map { nvm + "/" + $0 + "/bin" }
    }

    static func scan(_ directories: [String] = directories()) -> [String: URL] {
        var found = [String: URL]()
        var visited = Set<String>()
        let files = FileManager.default
        for path in directories where path.hasPrefix("/") && visited.insert(path).inserted {
            for name in commands where found[name] == nil {
                let url = URL(fileURLWithPath: path, isDirectory: true).appendingPathComponent(name, isDirectory: false)
                guard files.isExecutableFile(atPath: url.path),
                      (try? url.resolvingSymlinksInPath().resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true else { continue }
                found[name] = url
            }
        }
        return found
    }
}
