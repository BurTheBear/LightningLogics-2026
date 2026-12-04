import SwiftUI

@main struct MyApp: App {
    init() {
        // Listen for fire notification taps from the very start (also when a tap launches the app).
        _ = FireNotifier.shared
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
