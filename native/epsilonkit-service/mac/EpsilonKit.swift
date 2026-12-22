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
    @Published var notice = "Select a trusted Git folder and your authenticated Codex executable."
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
    func start() {
        guard let folder = select("Select one trusted Git checkout", directory: true),
              let bin = select("Select your trusted Codex executable", directory: false) else { return }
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
        guard !busy else { return }
        if let s = result, !s.project.isEmpty {
            session = s
            notice = s.phase.isEmpty ? "Ready" : s.phase.capitalized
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
        busy = true
        let url = service
        Task {
            let accepted = await Task.detached { Self.invoke(url,args) != nil }.value
            if accepted { draft = ""; draftRevision = nil }
            busy = false
            await poll()
            if !accepted { notice = "Request declined. Review the current conversation." }
        }
    }
}
@main struct EpsilonKit: App {
    @StateObject private var client = Client()
    var body: some Scene {
        Window("EpsilonKit · Dogfood", id:"chat") {
            VStack(alignment:.leading,spacing:16) {
                HStack {
                    Text("EpsilonKit").font(.title.bold())
                    Spacer()
                    Text(client.notice).font(.callout).foregroundStyle(.secondary)
                }
                Divider()
                if !client.connected {
                    Text("A private workspace for one conversation").font(.title2)
                    Text("Codex runs read-only. Your conversation goes to your configured provider. Slack is off unless you start the paired bridge.")
                    Button("Choose project and Codex…") { client.start() }.buttonStyle(.borderedProminent)
                    Button("Connect to external worker") { client.child = nil; client.connected = true }
                    Spacer()
                } else if let s = client.session {
                    Text(s.project).font(.caption.monospaced()).textSelection(.enabled)
                    ScrollViewReader { reader in
                        ScrollView {
                            LazyVStack(alignment:.leading,spacing:14) {
                                ForEach(s.entries.indices,id: \.self) { i in
                                    VStack(alignment:.leading) {
                                        Text(s.entries[i].role == "user" ? "You" : "Codex").font(.headline)
                                        Text(verbatim:s.entries[i].text).textSelection(.enabled)
                                    }.frame(maxWidth:.infinity,alignment:.leading).id(i)
                                }
                            }
                        }.onChange(of:s.entries.count) { _, count in if count > 0 { reader.scrollTo(count - 1) } }
                    }
                    if let q = s.pending {
                        ForEach(q.choices.indices,id: \.self) { i in
                            Button(q.choices[i]) { client.send(s,q.choices[i]) }.disabled(client.busy)
                        }
                    }
                    if s.phase == "interrupted" {
                        Button("Retry interrupted read-only turn") { client.send(s,"",retry:true) }.disabled(client.busy)
                    } else {
                        HStack {
                            TextField(s.pending == nil ? "Message Codex" : "Custom answer",text:$client.draft,axis:.vertical)
                                .lineLimit(1...5).textFieldStyle(.roundedBorder)
                                .onChange(of:client.draft) { _, value in
                                    if value.isEmpty { client.draftRevision = nil }
                                    else if client.draftRevision == nil { client.draftRevision = s.revision }
                                }
                            Button("Send") { client.send(s,client.draft) }.buttonStyle(.borderedProminent)
                                .disabled(client.draft.isEmpty || client.draftRevision != s.revision)
                        }.disabled(client.busy || ["queued","working"].contains(s.phase))
                        if let rev = client.draftRevision, rev != s.revision {
                            Text("Session changed. Clear the draft before replying.")
                        }
                    }
                } else { ProgressView() }
            }
            .padding(24).frame(minWidth:600,minHeight:460)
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
        }
    }
}
