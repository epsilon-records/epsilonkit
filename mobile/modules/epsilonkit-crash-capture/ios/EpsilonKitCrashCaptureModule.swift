import ExpoModulesCore

public class EpsilonKitCrashCaptureModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EpsilonKitCrashCapture")

    Function("pendingNativeCrashes") { () -> String in
      NativeCrashLog.pending()
    }

    Function("acknowledgeNativeCrashes") { (ack: String) in
      NativeCrashLog.acknowledge(ack)
    }

    // Off the JS call, so it ends the process as a native crash and not as a JS error.
    Function("crashForTest") {
      DispatchQueue.main.async {
        fatalError("EpsilonKit crash test: native")
      }
    }
  }
}
