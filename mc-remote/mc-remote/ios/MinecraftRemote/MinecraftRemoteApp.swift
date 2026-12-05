import SwiftUI

@main
struct MinecraftRemoteApp: App {
    @StateObject private var app = AppState()
    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(app)
                .preferredColorScheme(.dark)
                .tint(.mcGreen)
        }
    }
}

struct RootView: View {
    @EnvironmentObject var app: AppState
    var body: some View {
        ZStack {
            AppBackground()
            if app.connected {
                MainTabs()
            } else {
                ConnectView()
            }
            if let t = app.toast {
                VStack {
                    Text(t)
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 16).padding(.vertical, 10)
                        .background(.ultraThinMaterial, in: Capsule())
                        .padding(.top, 8)
                    Spacer()
                }
                .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.easeInOut, value: app.toast)
        .task { if app.hasCredentials { await app.connect() } }
    }
}

struct MainTabs: View {
    var body: some View {
        TabView {
            HomeView().tabItem { Label("Home", systemImage: "house.fill") }
            MapView().tabItem { Label("Map", systemImage: "map.fill") }
            ChatView().tabItem { Label("Chat", systemImage: "bubble.left.fill") }
            ConsoleView().tabItem { Label("Console", systemImage: "terminal.fill") }
            SettingsView().tabItem { Label("Settings", systemImage: "gearshape.fill") }
        }
    }
}
