import SwiftUI

struct MapView: View {
    @EnvironmentObject var app: AppState
    @State private var centerX = 0.0
    @State private var centerZ = 0.0
    @State private var scale = 0.5
    @State private var userMoved = false
    @State private var dragStart: CGSize = .zero
    @State private var scaleStart = 0.5

    var body: some View {
        VStack(spacing: 10) {
            Picker("Dimension", selection: $app.selectedDim) {
                ForEach(Dim.allCases, id: \.self) { d in
                    Text("\(d.short)\(count(d) > 0 ? " \(count(d))" : "")").tag(d)
                }
            }
            .pickerStyle(.segmented)
            .onChange(of: app.selectedDim) { _ in userMoved = false }

            GeometryReader { geo in
                let players = app.players(in: app.selectedDim)
                let t = transform(players: players, size: geo.size)
                ZStack {
                    Canvas { ctx, size in drawGrid(ctx, size: size, t: t) }
                    ForEach(players) { p in
                        MarkerView(player: p)
                            .position(x: t.px(p.x), y: t.py(p.z))
                    }
                    if players.isEmpty {
                        Text("No players in this dimension").foregroundStyle(Color.mcMuted)
                    }
                }
                .background(Color(red: 0.04, green: 0.09, blue: 0.04))
                .clipShape(RoundedRectangle(cornerRadius: 20))
                .overlay(RoundedRectangle(cornerRadius: 20).stroke(Color.mcGreen.opacity(0.18)))
                .contentShape(Rectangle())
                .gesture(
                    DragGesture()
                        .onChanged { v in
                            userMoved = true
                            let t2 = transform(players: players, size: geo.size)
                            centerX = t2.centerX - (v.translation.width - dragStart.width) / t2.scale
                            centerZ = t2.centerZ - (v.translation.height - dragStart.height) / t2.scale
                            dragStart = v.translation
                        }
                        .onEnded { _ in dragStart = .zero }
                )
                .gesture(
                    MagnificationGesture()
                        .onChanged { m in
                            if !userMoved { let t2 = transform(players: players, size: geo.size); centerX = t2.centerX; centerZ = t2.centerZ; scaleStart = t2.scale }
                            userMoved = true
                            scale = max(0.03, min(6, scaleStart * m))
                        }
                        .onEnded { _ in scaleStart = scale }
                )
                .onTapGesture(count: 2) { userMoved = false }
            }

            // legend
            if !app.players(in: app.selectedDim).isEmpty {
                HStack(spacing: 14) {
                    ForEach(app.players(in: app.selectedDim)) { p in
                        HStack(spacing: 5) {
                            Circle().fill(colorFor(p.name)).frame(width: 9, height: 9)
                            Text(p.name).font(.caption2)
                            Text("\(Int(p.x)), \(Int(p.z))").font(.caption2).foregroundStyle(Color.mcMuted)
                        }
                    }
                }
            }
        }
        .padding()
    }

    func count(_ d: Dim) -> Int { app.status?.dimensionCounts[d.rawValue] ?? 0 }

    struct T { var centerX: Double; var centerZ: Double; var scale: Double; var w: Double; var h: Double
        func px(_ x: Double) -> Double { (x - centerX) * scale + w / 2 }
        func py(_ z: Double) -> Double { (z - centerZ) * scale + h / 2 }
    }

    func transform(players: [Player], size: CGSize) -> T {
        let w = Double(size.width), h = Double(size.height)
        if userMoved { return T(centerX: centerX, centerZ: centerZ, scale: scale, w: w, h: h) }
        guard !players.isEmpty else { return T(centerX: 0, centerZ: 0, scale: 0.4, w: w, h: h) }
        var minX = Double.infinity, maxX = -Double.infinity, minZ = Double.infinity, maxZ = -Double.infinity
        for p in players { minX = min(minX, p.x); maxX = max(maxX, p.x); minZ = min(minZ, p.z); maxZ = max(maxZ, p.z) }
        let pad = 80.0
        minX -= pad; maxX += pad; minZ -= pad; maxZ += pad
        let spanX = max(64, maxX - minX), spanZ = max(64, maxZ - minZ)
        let sc = max(0.03, min(4, min(w / spanX, h / spanZ)))
        return T(centerX: (minX + maxX) / 2, centerZ: (minZ + maxZ) / 2, scale: sc, w: w, h: h)
    }

    func drawGrid(_ ctx: GraphicsContext, size: CGSize, t: T) {
        let step: Double = t.scale > 1.2 ? 16 : t.scale > 0.4 ? 64 : t.scale > 0.12 ? 256 : 1024
        let w = Double(size.width), h = Double(size.height)
        var path = Path()
        let x0 = (t.centerX - w / 2 / t.scale / 1).rounded(.down)
        var x = (x0 / step).rounded(.down) * step
        while t.px(x) <= w { path.move(to: CGPoint(x: t.px(x), y: 0)); path.addLine(to: CGPoint(x: t.px(x), y: h)); x += step }
        var z = ((t.centerZ - h / 2 / t.scale) / step).rounded(.down) * step
        while t.py(z) <= h { path.move(to: CGPoint(x: 0, y: t.py(z))); path.addLine(to: CGPoint(x: w, y: t.py(z))); z += step }
        ctx.stroke(path, with: .color(Color.mcGreen.opacity(0.10)), lineWidth: 1)
        // origin
        var o = Path()
        o.move(to: CGPoint(x: t.px(0) - 6, y: t.py(0))); o.addLine(to: CGPoint(x: t.px(0) + 6, y: t.py(0)))
        o.move(to: CGPoint(x: t.px(0), y: t.py(0) - 6)); o.addLine(to: CGPoint(x: t.px(0), y: t.py(0) + 6))
        ctx.stroke(o, with: .color(Color.mcGreen.opacity(0.4)), lineWidth: 1)
    }
}

struct MarkerView: View {
    let player: Player
    var body: some View {
        VStack(spacing: 2) {
            HeadView(name: player.name, size: 30)
                .overlay(RoundedRectangle(cornerRadius: 7).stroke(.white, lineWidth: 2))
                .shadow(radius: 3)
            Text(player.name)
                .font(.system(size: 10, weight: .bold))
                .padding(.horizontal, 5).padding(.vertical, 1)
                .background(Color.black.opacity(0.7), in: Capsule())
        }
    }
}
