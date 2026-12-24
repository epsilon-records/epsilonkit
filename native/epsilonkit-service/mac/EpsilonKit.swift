import SwiftUI
import AppKit

struct Entry: Decodable { let role, text: String }
struct Question: Decodable { let text: String; let choices: [String] }
struct Session: Decodable {
    let entries: [Entry]
    let phase, id, revision, project: String
    let pending: Question?
}
struct Snapshot: Decodable { let result: Session }

@MainActor final class Client: ObservableObject {
    @Published var session: Session?
    @Published var notice = ""
    @Published var declined = false
    @Published var folder: URL?
    @Published var bin: URL?
    @Published var installed = [String: URL]()
    @Published var scanning = false
    private var manual = false

    func discover() async {
        guard !scanning else { return }
        scanning = true
        let results = await Task.detached(priority: .utility) { Providers.scan() }.value
        installed = results
        if !manual { bin = results["codex"] }
        scanning = false
    }

    @Published var draft = ""
    @Published var busy = false
    @Published var connected = false
    var child: Process?
    var draftRevision: String?
    let service = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/epsilonkit-service")
    func select(_ title: String, directory: Bool) -> URL? {
        let picker = NSOpenPanel()
        picker.message = title
        picker.canChooseDirectories = directory
        picker.canChooseFiles = !directory
        return picker.runModal() == .OK ? picker.url : nil
    }
    func choose(project: Bool) {
        guard let url = select(project ? "Choose a trusted Git checkout" : "Choose your signed-in Codex executable", directory: project) else { return }
        let files = FileManager.default
        if project {
            guard files.fileExists(atPath: url.appendingPathComponent(".git").path) else {
                notice = "Choose the root folder of a Git checkout. Previous selection unchanged."
                return
            }
            folder = url
        } else {
            guard files.isExecutableFile(atPath: url.path) else {
                notice = "Choose an executable file. Previous selection unchanged."
                return
            }
            manual = true
            bin = url
        }
        notice = ""
    }
    func start() {
        guard let folder, let bin else { return }
        let proc = Process()
        proc.executableURL = service
        proc.arguments = ["serve"]
        var env = ProcessInfo.processInfo.environment
        env["EPSILONKIT_PROJECT"] = folder.path
        env["EPSILONKIT_CODEX"] = bin.path
        env["PATH"] = bin.deletingLastPathComponent().path + ":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
        proc.environment = env
        proc.standardOutput = FileHandle.nullDevice
        do {
            try proc.run()
            session = nil
            child = proc
            connected = true
            notice = "Connecting…"
        } catch { notice = "Cannot launch the bundled service." }
    }
    func poll() async {
        guard connected, !busy else { return }
        if let proc = child, !proc.isRunning {
            connected = false
            notice = "Worker stopped. Check the trusted project or reconnect to a supervised worker."
            return
        }
        let url = service
        let result = await Task.detached { () -> Session? in
            guard let data = Self.invoke(url, ["snapshot"]) else { return nil }
            return try? JSONDecoder().decode(Snapshot.self, from: data).result
        }.value
        guard connected, !busy else { return }
        if let s = result, !s.project.isEmpty {
            if let child {
                guard child.isRunning, URL(fileURLWithPath:s.project).resolvingSymlinksInPath().path == folder?.resolvingSymlinksInPath().path else {
                    notice = "Checking project…"
                    return
                }
            }
            session = s
            notice = ""
        } else { notice = "Waiting for a configured service…" }
    }
    nonisolated static func invoke(_ url: URL, _ args: [String]) -> Data? {
        let p = Process()
        let pipe = Pipe()
        p.executableURL = url
        p.arguments = args
        p.standardOutput = pipe
        do { try p.run() } catch { return nil }
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        return p.terminationStatus == 0 ? data : nil
    }
    func send(_ s: Session, _ text: String, retry: Bool = false) {
        guard !busy else { return }
        let args: [String]
        if retry { args = ["retry","--revision",s.revision] }
        else if s.pending != nil { args = ["answer","--revision",s.revision,"--text=" + text] }
        else if s.id.isEmpty { args = ["agent","launch","--agent","codex","--prompt=" + text] }
        else { args = ["agent","send","--id",s.id,"--revision",s.revision,"--text=" + text] }
        declined = false
        busy = true
        let url = service
        Task {
            let accepted = await Task.detached { Self.invoke(url,args) != nil }.value
            if accepted { draft = ""; draftRevision = nil }
            busy = false
            await poll()
            declined = !accepted
        }
    }
}

private let ink = Color(red: 0.065, green: 0.063, blue: 0.09)
private let paper = Color(red: 1, green: 0.985, blue: 0.94)
private let acid = Color(red: 0.84, green: 1, blue: 0.25)
private let pink = Color(red: 1, green: 0.62, blue: 0.79)
private let sky = Color(red: 0.62, green: 0.85, blue: 1)
private let blue = Color(red: 0.19, green: 0.22, blue: 0.88)
private let mono = Font.system(size: 12, weight: .bold, design: .monospaced)

private extension View {
    func slab(_ color: Color, lift: CGFloat = 4) -> some View {
        foregroundStyle(ink).background(color)
            .overlay(Rectangle().strokeBorder(ink, lineWidth: 2))
            .background(ink.offset(x: lift, y: lift))
    }
}

private struct Key: ButtonStyle {
    let fill: Color
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.system(size: 14, weight: .bold))
            .padding(.horizontal, 14).padding(.vertical, 10)
            .slab(enabled ? fill : Color(white: 0.81), lift: configuration.isPressed ? 0 : 3)
            .offset(x: configuration.isPressed ? 3 : 0, y: configuration.isPressed ? 3 : 0)
            .contentShape(Rectangle())
    }
}

private struct Poster: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            Text("PROJECT SETUP").font(mono)
            Spacer()
            ZStack {
                Canvas { context, size in
                    for x in stride(from: 4.0, to: size.width, by: 14) {
                        for y in stride(from: 4.0, to: size.height, by: 14) {
                            context.fill(Path(ellipseIn: CGRect(x:x,y:y,width:3,height:3)), with: .color(.white.opacity(0.55)))
                        }
                    }
                }
                Text(">_").font(.system(size: 66, weight: .black, design: .monospaced))
                    .padding(.horizontal, 30).padding(.vertical, 14).slab(acid, lift: 8)
                    .rotationEffect(.degrees(-8))
                Image(systemName: "asterisk").font(.system(size: 34, weight: .black))
                    .padding(9).slab(pink).rotationEffect(.degrees(11)).offset(x: 70, y: -48)
            }.frame(height: 182).accessibilityHidden(true)
            Spacer()
            Text("Open a\nproject.").font(.system(size: 46, weight: .black)).tracking(-1.6)
            Text("Ask Codex about your code without changing files.").font(.title3.weight(.medium))
        }.foregroundStyle(.white).padding(26).frame(width: 290).frame(maxHeight: .infinity)
            .background(blue).overlay(Rectangle().strokeBorder(ink, lineWidth: 2))
    }
}

private struct Setup: View {
    @ObservedObject var client: Client
    func picker(_ project: Bool) -> some View {
        let selection = project ? client.folder : client.bin
        return Button { client.choose(project: project) } label: {
            HStack(spacing: 12) {
                Image(systemName: project ? "folder.fill" : "terminal.fill").font(.title2)
                VStack(alignment: .leading, spacing: 5) {
                    Text(project ? "Git project" : "Codex executable")
                    Text(selection?.path ?? (project ? "Choose a trusted checkout" : "Choose your signed-in CLI"))
                        .font(.system(size: 12, design: .monospaced)).lineLimit(1).truncationMode(.middle)
                }
                Spacer()
                Image(systemName: selection == nil ? "plus" : "checkmark.circle.fill")
            }.padding(.vertical, 5)
        }.buttonStyle(Key(fill: selection == nil ? paper : sky))
            .help(selection?.path ?? "Browse…")
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("Connect Codex").font(.system(size: 32, weight: .black))
            picker(true)
            picker(false)
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(client.scanning ? "Checking provider CLIs…" : client.installed.isEmpty ? "No known CLIs found" : "Detected CLIs (\(client.installed.count))").font(mono)
                    Spacer()
                    Button("Rescan") { Task { await client.discover() } }.disabled(client.scanning)
                }
                if !client.installed.isEmpty {
                    DisclosureGroup("Show executable paths") {
                        ForEach(client.installed.keys.sorted(), id: \.self) { name in
                            if let url = client.installed[name] {
                                Text(verbatim: name + "  " + url.path).font(mono).textSelection(.enabled)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                        }
                    }
                }
                Text("This build runs Codex only. Check the selected path and sign in with codex login before opening.")
                    .font(.callout).fixedSize(horizontal: false, vertical: true)
            }.task { await client.discover() }
            Text("Your configured provider receives the conversation. Slack requires a separately paired bridge.")
                .fixedSize(horizontal: false, vertical: true)
            if !client.notice.isEmpty { Text(client.notice).bold().padding(10).slab(pink) }
            Button { client.start() } label: {
                HStack { Text("Open workspace"); Spacer(); Image(systemName: "arrow.right") }
            }.buttonStyle(Key(fill: acid)).disabled(client.scanning || client.folder == nil || client.bin == nil)
                .keyboardShortcut(.return, modifiers: [.command])
            Button("↗  Use a running worker instead") {
                client.child = nil
                client.notice = ""
                client.session = nil
                client.connected = true
            }.buttonStyle(.plain).font(.headline).help("Connect to a supervised EpsilonKit service")
            Text("One project per profile. Use ⌘⇧G in the picker to enter a path.").font(.callout)
        }.padding(34).frame(maxWidth: 600)
    }
}

private struct Conversation: View {
    @ObservedObject var client: Client
    let s: Session
    @FocusState private var writing: Bool
    var running: Bool { client.busy || ["working", "queued"].contains(s.phase) }
    var stale: Bool { client.draftRevision.map { $0 != s.revision } ?? false }

    var starters: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("Where do we start?").font(.system(size: 34, weight: .black))
            Text("Choose a prompt to edit before sending.")
            ForEach(["Map this project and explain its entry points.", "How do I build and test this checkout?", "Review my local changes for regressions."], id: \.self) { prompt in
                Button {
                    client.draft = prompt
                    writing = true
                } label: {
                    HStack { Text(prompt); Spacer(); Image(systemName: "arrow.down.right") }
                }.buttonStyle(Key(fill: paper)).disabled(!client.draft.isEmpty || running)
            }
        }.frame(maxWidth: 580).padding(36)
    }

    var history: some View {
        ScrollViewReader { reader in
            ScrollView {
                if s.entries.isEmpty && client.draft.isEmpty { starters }
                LazyVStack(alignment: .leading, spacing: 22) {
                    ForEach(s.entries.indices, id: \.self) { i in
                        let entry = s.entries[i]
                        let mine = entry.role == "user"
                        VStack(alignment: .leading, spacing: 10) {
                            Text(mine ? "YOU" : "CODEX").font(mono)
                            Text(verbatim: entry.text).font(.system(size: 15)).lineSpacing(4).textSelection(.enabled)
                        }.padding(16).frame(maxWidth: .infinity, alignment: .leading)
                            .slab(mine ? sky : paper)
                            .padding(mine ? .leading : .trailing, 56).id(i)
                    }
                }.padding(24)
            }.defaultScrollAnchor(s.entries.isEmpty ? .top : .bottom)
                .onChange(of: s.entries.count) { _, n in
                    if n > 0 { reader.scrollTo(n - 1, anchor: .bottom) }
                }
        }
    }

    @ViewBuilder var composer: some View {
        if s.phase == "interrupted" {
            HStack {
                Text("Codex stopped before finishing.").bold()
                Spacer()
                Button("Retry turn") { client.send(s, "", retry: true) }.buttonStyle(Key(fill: pink)).disabled(client.busy)
            }
        } else {
            if let q = s.pending {
                ScrollView {
                    VStack(alignment: .leading, spacing: 10) {
                        if s.entries.last?.text != q.text {
                            Text(q.text).bold().textSelection(.enabled)
                        } else {
                            Text(client.draft.isEmpty ? "CHOOSE OR WRITE AN ANSWER" : "CLEAR YOUR DRAFT TO USE A CHOICE").font(mono)
                        }
                        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                            ForEach(q.choices.indices, id: \.self) { i in
                                Button { client.send(s, q.choices[i]) } label: {
                                    Text(verbatim: q.choices[i]).frame(maxWidth: .infinity)
                                }.buttonStyle(Key(fill: pink)).disabled(running || !client.draft.isEmpty)
                            }
                        }
                    }.padding(5)
                }.frame(height: q.choices.count <= 2 && s.entries.last?.text == q.text ? 84 : 128)
            }
            if stale {
                HStack {
                    Text("Conversation changed. Copy anything you want to keep.").bold()
                    Button("Clear draft") { client.draft = "" }
                }
            }
            HStack(alignment: .bottom, spacing: 14) {
                TextField(s.pending == nil ? "Ask Codex…" : "Write your own answer…", text: $client.draft, axis: .vertical)
                    .focused($writing).lineLimit(1...4).textFieldStyle(.plain)
                    .font(.system(size: 15)).padding(12).slab(.white, lift: 0).environment(\.colorScheme, .light)
                    .onChange(of: client.draft) { _, value in
                        if value.isEmpty { client.draftRevision = nil }
                        else if client.draftRevision == nil { client.draftRevision = s.revision }
                    }
                Button(s.pending == nil ? "Send  ⌘↩" : "Answer  ⌘↩") { client.send(s, client.draft) }
                    .buttonStyle(Key(fill: acid)).keyboardShortcut(.return, modifiers: .command)
                    .disabled(client.draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || client.draftRevision != s.revision)
            }.disabled(running)
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label(s.project, systemImage: "folder.fill").font(mono).lineLimit(1).truncationMode(.middle).textSelection(.enabled).help(s.project)
                Spacer()
                if running { ProgressView().controlSize(.small) }
                Text(s.pending != nil ? "YOUR TURN" : (s.phase.isEmpty || s.phase == "idle" ? "READY" : s.phase.uppercased()))
                    .font(mono).padding(7).slab(s.pending == nil ? acid : pink, lift: 2)
            }.padding(.horizontal, 22).padding(.vertical, 12)
            Divider()
            history
            Divider()
            VStack(alignment: .leading, spacing: 12) {
                if client.declined {
                    Text("Request declined. Review the conversation before trying again.").bold().padding(8).slab(pink)
                }
                if !client.notice.isEmpty { Text(client.notice).bold() }
                composer
            }.padding(20)
        }
    }
}

private struct Workspace: View {
    @ObservedObject var client: Client
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Text("EK").font(.system(size: 19, weight: .black)).padding(7).slab(acid, lift: 0)
                Text("EpsilonKit").font(.system(size: 22, weight: .black)).foregroundStyle(.white)
                Spacer()
                Label("READ ONLY", systemImage: "lock.fill").font(mono).foregroundStyle(.white)
            }.padding(.horizontal, 22).padding(.vertical, 12).background(ink)
            if !client.connected {
                HStack(spacing: 0) {
                    Poster()
                    ScrollView { Setup(client: client).frame(maxWidth: .infinity) }
                }
            } else if let s = client.session {
                Conversation(client: client, s: s)
            } else {
                VStack(spacing: 22) {
                    ProgressView()
                    Text(client.notice.isEmpty ? "Connecting…" : client.notice)
                    if client.child == nil {
                        Button("Back to setup") { client.connected = false; client.notice = "" }.buttonStyle(Key(fill: sky))
                    }
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }.background(scheme == .dark ? Color(white: 0.16) : paper)
            .frame(minWidth: 790, minHeight: 610)
    }
}

@main struct EpsilonKit: App {
    @StateObject private var client = Client()
    var body: some Scene {
        Window("EpsilonKit", id: "chat") {
            Workspace(client: client)
            .task {
                while !Task.isCancelled {
                    await client.poll()
                    try? await Task.sleep(nanoseconds:1_000_000_000)
                }
            }
            .onReceive(NotificationCenter.default.publisher(for:NSApplication.willTerminateNotification)) { _ in
                if client.child?.isRunning == true {
                    let dir = ProcessInfo.processInfo.environment["EPSILONKIT_STATE"].map { URL(fileURLWithPath:$0) } ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/EpsilonKit Dogfood")
                    FileManager.default.createFile(atPath:dir.appendingPathComponent("drain").path,contents:nil)
                }
            }
        }.defaultSize(width: 980, height: 720)
    }
}
