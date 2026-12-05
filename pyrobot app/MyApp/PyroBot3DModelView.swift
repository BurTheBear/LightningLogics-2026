import CoreGraphics
import Foundation
import QuartzCore
import SceneKit
import SwiftUI
import UIKit

// MARK: - Camera Presets

/// Preset camera angles for inspecting the PyroBot V4 3D digital twin.
enum PyroBot3DCameraPreset: String, CaseIterable, Identifiable, Equatable {
    case hero
    case blanket
    case rear
    case top

    var id: String { rawValue }

    /// Compact pill label shown inside the Liquid Glass HUD.
    var label: String {
        switch self {
        case .hero: return "Hero"
        case .blanket: return "Blanket"
        case .rear: return "Rear"
        case .top: return "Top"
        }
    }

    /// Descriptive label for accessibility.
    var title: String {
        switch self {
        case .hero: return "3/4 Hero"
        case .blanket: return "Front Blanket"
        case .rear: return "Rear Truss"
        case .top: return "Top View"
        }
    }

    var position: SCNVector3 {
        switch self {
        case .hero:
            return SCNVector3(0.54, 0.37, 0.56)
        case .blanket:
            return SCNVector3(0.24, 0.21, 0.67)
        case .rear:
            return SCNVector3(-0.48, 0.35, -0.52)
        case .top:
            // Slight z-offset (~8 deg off vertical) avoids gimbal lock while staying inside orbit limits.
            return SCNVector3(0.02, 0.84, -0.09)
        }
    }

    var target: SCNVector3 {
        switch self {
        case .hero:
            return SCNVector3(0.0, 0.125, 0.04)
        case .blanket:
            return SCNVector3(0.0, 0.085, 0.175)
        case .rear:
            return SCNVector3(0.0, 0.155, -0.045)
        case .top:
            return SCNVector3(0.0, 0.10, 0.06)
        }
    }
}

// MARK: - Public Liquid Glass 3D Card

/// Interactive 3D SceneKit Digital Twin of the real newly built PyroBot V4 rover.
/// Shows live 4WD wheel rotation, glowing Logitech C925e green LED, Arduino UNO Q blue LED matrix,
/// crimson-red 3D-printed truss & 3x5 aerial lattice rack, twin perforated silver aluminum struts,
/// visible beige USB-C power bank & ribbed black USB-C hub, and the front bright yellow woven fire blanket.
struct PyroBot3DCard: View {
    var motorLeftPct: Int = 0
    var motorRightPct: Int = 0
    var fireActive: Bool = false
    var manualStop: Bool = false
    var standoffText: String? = nil
    var interactive: Bool = true
    var height: CGFloat = 240
    var showcaseSpin: Bool = false

    @State private var cameraPreset: PyroBot3DCameraPreset = .hero
    @State private var cameraResetToken: Int = 0

    init(
        motorLeftPct: Int = 0,
        motorRightPct: Int = 0,
        fireActive: Bool = false,
        manualStop: Bool = false,
        standoffText: String? = nil,
        interactive: Bool = true,
        height: CGFloat = 240,
        showcaseSpin: Bool = false
    ) {
        self.motorLeftPct = motorLeftPct
        self.motorRightPct = motorRightPct
        self.fireActive = fireActive
        self.manualStop = manualStop
        self.standoffText = standoffText
        self.interactive = interactive
        self.height = height
        self.showcaseSpin = showcaseSpin
    }

    private var statusColor: Color {
        if manualStop { return .stopRed }
        if fireActive { return .pyroOrange }
        if motorLeftPct != 0 || motorRightPct != 0 { return .okGreen }
        return .pyroBlue
    }

    private var borderTint: Color {
        if manualStop { return Color.stopRed.opacity(0.55) }
        if fireActive { return Color.pyroOrange.opacity(0.52) }
        return Color.line
    }

    private var studioAccentColor: Color {
        if manualStop { return Color.stopRed.opacity(0.24) }
        if fireActive { return Color.emberDeep.opacity(0.58) }
        return Color.pyroBlue.opacity(0.18)
    }

    private var isDriving: Bool {
        !manualStop && (motorLeftPct != 0 || motorRightPct != 0)
    }

    var body: some View {
        ZStack {
            // Obsidian studio backdrop with subtle status-tinted radial glow
            ZStack {
                Color.night
                RadialGradient(
                    colors: [
                        studioAccentColor,
                        Color.panel.opacity(0.75),
                        Color.night,
                    ],
                    center: .init(x: 0.5, y: 0.48),
                    startRadius: 12,
                    endRadius: max(height * 0.95, 220)
                )
            }

            PyroBot3DStageView(
                motorLeftPct: motorLeftPct,
                motorRightPct: motorRightPct,
                fireActive: fireActive,
                manualStop: manualStop,
                interactive: interactive,
                cameraPreset: cameraPreset,
                cameraResetToken: cameraResetToken,
                showcaseSpin: showcaseSpin,
                transparentBackground: true
            )
            .accessibilityLabel("Interactive 3D digital twin of PyroBot V4")
            .accessibilityHint(interactive ? "Drag to orbit, pinch to zoom, or use angle preset buttons." : "Live 3D rover visualization.")

            VStack(spacing: 0) {
                topOverlay
                Spacer(minLength: 0)
                if interactive {
                    bottomOverlay
                }
            }
            .padding(12)
        }
        .frame(height: height)
        .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
                .strokeBorder(borderTint, lineWidth: 1)
        )
        .sensoryFeedback(.selection, trigger: cameraResetToken)
    }

    private var topOverlay: some View {
        HStack(spacing: 8) {
            HStack(spacing: 6) {
                Circle()
                    .fill(statusColor)
                    .frame(width: 7, height: 7)
                    .shadow(color: statusColor.opacity(0.8), radius: 4)
                Text("PYROBOT V4 · 3D")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .foregroundStyle(Color.ink)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .glassEffect(.clear, in: .capsule)
            .overlay(Capsule().strokeBorder(Color.white.opacity(0.16), lineWidth: 0.75))

            if let standoffText, !standoffText.isEmpty {
                Text(standoffText)
                    .font(.system(size: 10, weight: .semibold, design: .monospaced))
                    .foregroundStyle(fireActive ? Color.amber : Color.ink2)
                    .padding(.horizontal, 9)
                    .padding(.vertical, 6)
                    .glassEffect(.clear, in: .capsule)
                    .overlay(
                        Capsule().strokeBorder(
                            (fireActive ? Color.pyroOrange : Color.white).opacity(0.20),
                            lineWidth: 0.75
                        )
                    )
            } else if isDriving {
                Text("L \(motorLeftPct)% · R \(motorRightPct)%")
                    .font(.system(size: 10, weight: .semibold, design: .monospaced))
                    .foregroundStyle(Color.okGreen)
                    .padding(.horizontal, 9)
                    .padding(.vertical, 6)
                    .glassEffect(.clear, in: .capsule)
                    .overlay(Capsule().strokeBorder(Color.okGreen.opacity(0.28), lineWidth: 0.75))
            }

            Spacer(minLength: 4)

            if interactive {
                Button {
                    cameraPreset = .hero
                    cameraResetToken += 1
                } label: {
                    Image(systemName: "arrow.counterclockwise")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(Color.ink)
                        .frame(width: 30, height: 30)
                        .contentShape(.circle)
                }
                .buttonStyle(.plain)
                .glassEffect(.regular.interactive(), in: .circle)
                .accessibilityLabel("Reset 3D camera view")
            }
        }
    }

    private var bottomOverlay: some View {
        HStack(spacing: 6) {
            HStack(spacing: 4) {
                ForEach(PyroBot3DCameraPreset.allCases) { preset in
                    let selected = preset == cameraPreset
                    Button {
                        cameraPreset = preset
                        cameraResetToken += 1
                    } label: {
                        Text(preset.label)
                            .font(.system(size: 11, weight: selected ? .bold : .semibold))
                            .foregroundStyle(selected ? Color.night : Color.ink2)
                            .padding(.horizontal, 9)
                            .padding(.vertical, 5)
                            .background {
                                if selected {
                                    Capsule().fill(Color.ink)
                                }
                            }
                            .contentShape(.capsule)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Camera angle: \(preset.title)")
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(3)
            .glassEffect(.clear, in: .capsule)
            .overlay(Capsule().strokeBorder(Color.white.opacity(0.14), lineWidth: 0.75))

            Spacer(minLength: 4)

            HStack(spacing: 4) {
                Image(systemName: "rotate.3d")
                    .font(.system(size: 10, weight: .semibold))
                Text("Drag")
                    .font(.system(size: 10, weight: .semibold))
            }
            .foregroundStyle(Color.ink3)
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .glassEffect(.clear, in: .capsule)
            .allowsHitTesting(false)
        }
    }
}

// MARK: - Embeddable Native SceneKit Stage View

/// Low-level `SCNView` wrapper that can be embedded full-bleed in the Home Hero
/// or inside `PyroBot3DCard` on Home & Control.
struct PyroBot3DStageView: UIViewRepresentable {
    var motorLeftPct: Int = 0
    var motorRightPct: Int = 0
    var fireActive: Bool = false
    var manualStop: Bool = false
    var interactive: Bool = true
    var cameraPreset: PyroBot3DCameraPreset = .hero
    var cameraResetToken: Int = 0
    var showcaseSpin: Bool = false
    var transparentBackground: Bool = false

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(
        motorLeftPct: Int = 0,
        motorRightPct: Int = 0,
        fireActive: Bool = false,
        manualStop: Bool = false,
        interactive: Bool = true,
        cameraPreset: PyroBot3DCameraPreset = .hero,
        cameraResetToken: Int = 0,
        showcaseSpin: Bool = false,
        transparentBackground: Bool = false
    ) {
        self.motorLeftPct = motorLeftPct
        self.motorRightPct = motorRightPct
        self.fireActive = fireActive
        self.manualStop = manualStop
        self.interactive = interactive
        self.cameraPreset = cameraPreset
        self.cameraResetToken = cameraResetToken
        self.showcaseSpin = showcaseSpin
        self.transparentBackground = transparentBackground
    }

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> SCNView {
        let scnView = SCNView(frame: .zero)
        let rig = PyroBotSceneBuilder.buildScene()
        context.coordinator.rig = rig

        scnView.scene = rig.scene
        scnView.pointOfView = rig.cameraNode
        scnView.autoenablesDefaultLighting = false
        scnView.allowsCameraControl = interactive
        scnView.antialiasingMode = .multisampling4X
        scnView.preferredFramesPerSecond = 60
        scnView.isPlaying = true
        scnView.backgroundColor = transparentBackground ? .clear : UIColor(red: 0.01, green: 0.03, blue: 0.04, alpha: 1)
        scnView.isOpaque = !transparentBackground

        scnView.defaultCameraController.interactionMode = .orbitTurntable
        scnView.defaultCameraController.inertiaEnabled = true
        scnView.defaultCameraController.inertiaFriction = 0.12
        scnView.defaultCameraController.minimumVerticalAngle = 4
        scnView.defaultCameraController.maximumVerticalAngle = 82
        scnView.defaultCameraController.target = cameraPreset.target
        scnView.cameraControlConfiguration.allowsTranslation = false

        context.coordinator.applyCameraPreset(cameraPreset, in: scnView, animated: false)
        context.coordinator.lastCameraPreset = cameraPreset
        context.coordinator.lastCameraResetToken = cameraResetToken

        context.coordinator.applyState(
            motorLeftPct: motorLeftPct,
            motorRightPct: motorRightPct,
            fireActive: fireActive,
            manualStop: manualStop,
            showcaseSpin: showcaseSpin,
            interactive: interactive,
            reduceMotion: reduceMotion
        )
        return scnView
    }

    func updateUIView(_ scnView: SCNView, context: Context) {
        scnView.allowsCameraControl = interactive
        scnView.backgroundColor = transparentBackground ? .clear : UIColor(red: 0.01, green: 0.03, blue: 0.04, alpha: 1)
        scnView.isOpaque = !transparentBackground

        if context.coordinator.lastCameraPreset != cameraPreset
            || context.coordinator.lastCameraResetToken != cameraResetToken {
            context.coordinator.lastCameraPreset = cameraPreset
            context.coordinator.lastCameraResetToken = cameraResetToken
            context.coordinator.applyCameraPreset(cameraPreset, in: scnView, animated: !reduceMotion)
        }

        context.coordinator.applyState(
            motorLeftPct: motorLeftPct,
            motorRightPct: motorRightPct,
            fireActive: fireActive,
            manualStop: manualStop,
            showcaseSpin: showcaseSpin,
            interactive: interactive,
            reduceMotion: reduceMotion
        )
    }

    final class Coordinator {
        var rig: PyroBotSceneRig?
        var lastCameraPreset: PyroBot3DCameraPreset = .hero
        var lastCameraResetToken: Int = -1
        private var lastLeftSpeed: Int?
        private var lastRightSpeed: Int?
        private var lastStatusSignature: String?
        private var lastTurntableActive: Bool?

        func applyCameraPreset(_ preset: PyroBot3DCameraPreset, in scnView: SCNView, animated: Bool) {
            guard let rig else { return }
            let cameraNode = rig.cameraNode
            scnView.pointOfView = cameraNode

            SCNTransaction.begin()
            SCNTransaction.animationDuration = animated ? 0.55 : 0.0
            SCNTransaction.animationTimingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            cameraNode.position = preset.position
            cameraNode.look(at: preset.target)
            SCNTransaction.commit()

            scnView.defaultCameraController.target = preset.target
        }

        func applyState(
            motorLeftPct: Int,
            motorRightPct: Int,
            fireActive: Bool,
            manualStop: Bool,
            showcaseSpin: Bool,
            interactive: Bool,
            reduceMotion: Bool
        ) {
            guard let rig else { return }

            // 1. 4WD Wheel Spin (proportional left/right speeds on GPU via SCNAction)
            let effLeft: Int
            let effRight: Int
            if manualStop || reduceMotion {
                effLeft = 0
                effRight = 0
            } else if motorLeftPct == 0 && motorRightPct == 0 && showcaseSpin {
                effLeft = 14
                effRight = 14
            } else {
                effLeft = max(-100, min(100, motorLeftPct))
                effRight = max(-100, min(100, motorRightPct))
            }

            if lastLeftSpeed != effLeft {
                lastLeftSpeed = effLeft
                updateWheelGroup(rig.leftWheelNodes, signedPct: effLeft)
            }
            if lastRightSpeed != effRight {
                lastRightSpeed = effRight
                updateWheelGroup(rig.rightWheelNodes, signedPct: effRight)
            }

            // 2. Non-interactive hero showcase subtle turntable drift
            let turntableActive = showcaseSpin && !interactive && !reduceMotion && !manualStop
            if lastTurntableActive != turntableActive {
                lastTurntableActive = turntableActive
                if turntableActive {
                    let drift = SCNAction.repeatForever(
                        SCNAction.rotateBy(x: 0, y: CGFloat(Double.pi * 2.0), z: 0, duration: 30.0)
                    )
                    rig.roverRootNode.runAction(drift, forKey: "showcaseDrift")
                } else {
                    rig.roverRootNode.removeAction(forKey: "showcaseDrift")
                }
            }

            // 3. Live LEDs, Arduino UNO Q Matrix, Studio Status Ring & Ember Rim Light
            let signature = "\(fireActive)|\(manualStop)|\(reduceMotion)"
            guard lastStatusSignature != signature else { return }
            lastStatusSignature = signature

            updateLiveIndicators(rig: rig, fireActive: fireActive, manualStop: manualStop, reduceMotion: reduceMotion)
        }

        private func updateWheelGroup(_ nodes: [SCNNode], signedPct: Int) {
            guard signedPct != 0 else {
                for node in nodes {
                    node.removeAction(forKey: "wheelSpin")
                }
                return
            }
            // Positive X rotation rolls top of tire toward +Z (forward toward yellow blanket).
            let direction: Double = signedPct > 0 ? 1.0 : -1.0
            let revPerSec = max(0.24, (Double(abs(signedPct)) / 100.0) * 2.65)
            let period = 1.0 / revPerSec
            let spin = SCNAction.repeatForever(
                SCNAction.rotateBy(x: CGFloat(direction * Double.pi * 2.0), y: 0, z: 0, duration: period)
            )
            for node in nodes {
                node.runAction(spin, forKey: "wheelSpin")
            }
        }

        private func updateLiveIndicators(
            rig: PyroBotSceneRig,
            fireActive: Bool,
            manualStop: Bool,
            reduceMotion: Bool
        ) {
            let ringColor: UIColor
            let webcamLedColor: UIColor
            let unoTint: UIColor
            let emberIntensity: CGFloat

            if manualStop {
                ringColor = UIColor(red: 0.90, green: 0.28, blue: 0.30, alpha: 1) // stopRed
                webcamLedColor = UIColor(red: 0.92, green: 0.30, blue: 0.30, alpha: 1)
                unoTint = UIColor(red: 0.90, green: 0.28, blue: 0.30, alpha: 1)
                emberIntensity = 300
            } else if fireActive {
                ringColor = UIColor(red: 0.99, green: 0.45, blue: 0.30, alpha: 1) // pyroOrange
                webcamLedColor = UIColor(red: 0.12, green: 1.00, blue: 0.42, alpha: 1) // #1EFF6A active live camera
                unoTint = UIColor(red: 1.00, green: 0.56, blue: 0.22, alpha: 1)
                emberIntensity = 900
            } else {
                ringColor = UIColor(red: 0.01, green: 0.59, blue: 0.87, alpha: 1) // pyroBlue
                webcamLedColor = UIColor(red: 0.12, green: 1.00, blue: 0.42, alpha: 1) // #1EFF6A emerald LED
                unoTint = UIColor(red: 0.16, green: 0.72, blue: 1.00, alpha: 1)
                emberIntensity = 420
            }

            SCNTransaction.begin()
            SCNTransaction.animationDuration = reduceMotion ? 0.0 : 0.35
            rig.statusRingMaterial.diffuse.contents = ringColor
            rig.statusRingMaterial.emission.contents = ringColor
            rig.statusRingMaterial.emission.intensity = fireActive ? 2.1 : 1.35

            rig.webcamLedMaterial.diffuse.contents = webcamLedColor
            rig.webcamLedMaterial.emission.contents = webcamLedColor
            rig.webcamLedMaterial.emission.intensity = manualStop ? 1.1 : 2.6

            rig.webcamHaloMaterial.diffuse.contents = webcamLedColor.withAlphaComponent(0.32)
            rig.webcamHaloMaterial.emission.contents = webcamLedColor

            rig.unoMatrixMaterial.emission.contents = fireActive
                ? PyroBotTextureCache.shared.arduinoLedMatrixAlertEmission
                : (manualStop
                    ? unoTint.withAlphaComponent(0.35)
                    : PyroBotTextureCache.shared.arduinoLedMatrixEmission)
            rig.unoMatrixMaterial.emission.intensity = manualStop ? 0.7 : (fireActive ? 2.1 : 1.55)
            rig.emberRimLight.intensity = emberIntensity
            SCNTransaction.commit()

            rig.statusRingNode.removeAction(forKey: "ringPulse")
            rig.webcamHaloNode.removeAction(forKey: "ledPulse")
            rig.unoMatrixGlowNode.removeAction(forKey: "matrixPulse")

            guard !reduceMotion else {
                rig.statusRingNode.opacity = 0.92
                rig.webcamHaloNode.opacity = 0.75
                rig.unoMatrixGlowNode.opacity = 1.0
                return
            }

            let ringPulse = SCNAction.repeatForever(
                SCNAction.sequence([
                    SCNAction.fadeOpacity(to: fireActive ? 1.0 : 0.92, duration: fireActive ? 0.45 : 1.6),
                    SCNAction.fadeOpacity(to: fireActive ? 0.38 : 0.56, duration: fireActive ? 0.45 : 1.6),
                ])
            )
            rig.statusRingNode.runAction(ringPulse, forKey: "ringPulse")

            let ledPulse = SCNAction.repeatForever(
                SCNAction.sequence([
                    SCNAction.group([
                        SCNAction.scale(to: fireActive ? 1.35 : 1.18, duration: fireActive ? 0.35 : 1.15),
                        SCNAction.fadeOpacity(to: 0.95, duration: fireActive ? 0.35 : 1.15),
                    ]),
                    SCNAction.group([
                        SCNAction.scale(to: 0.88, duration: fireActive ? 0.35 : 1.15),
                        SCNAction.fadeOpacity(to: 0.42, duration: fireActive ? 0.35 : 1.15),
                    ]),
                ])
            )
            rig.webcamHaloNode.runAction(ledPulse, forKey: "ledPulse")

            let matrixPulse = SCNAction.repeatForever(
                SCNAction.sequence([
                    SCNAction.fadeOpacity(to: 1.0, duration: fireActive ? 0.38 : 1.4),
                    SCNAction.fadeOpacity(to: 0.72, duration: fireActive ? 0.38 : 1.4),
                ])
            )
            rig.unoMatrixGlowNode.runAction(matrixPulse, forKey: "matrixPulse")
        }
    }
}

// MARK: - Scene Rig Container

private struct PyroBotSceneRig {
    let scene: SCNScene
    let cameraNode: SCNNode
    let roverRootNode: SCNNode
    let leftWheelNodes: [SCNNode]
    let rightWheelNodes: [SCNNode]
    let webcamLedMaterial: SCNMaterial
    let webcamHaloMaterial: SCNMaterial
    let webcamHaloNode: SCNNode
    let unoMatrixMaterial: SCNMaterial
    let unoMatrixGlowNode: SCNNode
    let statusRingMaterial: SCNMaterial
    let statusRingNode: SCNNode
    let emberRimLight: SCNLight
}

// MARK: - Cached Procedural PBR Texture Suite (256x256, Generated Once)

private final class PyroBotTextureCache {
    static let shared = PyroBotTextureCache()

    let fireBlanketDiffuse: UIImage
    let fireBlanketNormal: UIImage
    let arduinoUnoQDiffuse: UIImage
    let arduinoLedMatrixEmission: UIImage
    let arduinoLedMatrixAlertEmission: UIImage
    let powerBankLabelDiffuse: UIImage
    let redPlaNormal: UIImage
    let studioFloorDiffuse: UIImage
    let studioEnvironmentMap: UIImage

    private init() {
        fireBlanketDiffuse = Self.makeFireBlanketDiffuse()
        fireBlanketNormal = Self.makeFireBlanketNormal()
        arduinoUnoQDiffuse = Self.makeArduinoUnoQDiffuse()
        arduinoLedMatrixEmission = Self.makeArduinoLedMatrix(alert: false)
        arduinoLedMatrixAlertEmission = Self.makeArduinoLedMatrix(alert: true)
        powerBankLabelDiffuse = Self.makePowerBankLabelDiffuse()
        redPlaNormal = Self.makeRedPlaNormal()
        studioFloorDiffuse = Self.makeStudioFloorDiffuse()
        studioEnvironmentMap = Self.makeStudioEnvironmentMap()
    }

    private static func makeRenderer(size: CGSize) -> UIGraphicsImageRenderer {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1.0
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format)
    }

    /// Bright safety-yellow (#F6DF34) woven fiberglass fire blanket with subtle twill variation & stitched hem.
    private static func makeFireBlanketDiffuse() -> UIImage {
        let size = CGSize(width: 256, height: 256)
        return makeRenderer(size: size).image { ctx in
            let cg = ctx.cgContext

            // Rich warm yellow woven base (#F6DF34)
            cg.setFillColor(UIColor(red: 0.965, green: 0.875, blue: 0.204, alpha: 1).cgColor)
            cg.fill(CGRect(origin: .zero, size: size))

            // Soft organic tonal blotches (#E5C922 - #FFEE58) so cloth feels natural, not synthetic
            for i in 0..<18 {
                let fx = CGFloat((i * 53 + 17) % 256)
                let fy = CGFloat((i * 89 + 31) % 256)
                let rad = CGFloat(28 + (i % 4) * 14)
                let lighter = (i % 2 == 0)
                let tint = lighter
                    ? UIColor(red: 1.00, green: 0.933, blue: 0.345, alpha: 0.16)
                    : UIColor(red: 0.898, green: 0.788, blue: 0.133, alpha: 0.18)
                cg.setFillColor(tint.cgColor)
                cg.fillEllipse(in: CGRect(x: fx - rad, y: fy - rad, width: rad * 2, height: rad * 2))
            }

            // Criss-cross woven warp & weft threads (4px pitch twill weave)
            for pos in stride(from: 0, to: 256, by: 4) {
                let f = CGFloat(pos)
                let warpDark = (pos % 8 == 0)
                cg.setFillColor(
                    (warpDark
                        ? UIColor(red: 0.87, green: 0.75, blue: 0.12, alpha: 0.24)
                        : UIColor(red: 1.00, green: 0.95, blue: 0.42, alpha: 0.22)).cgColor
                )
                cg.fill(CGRect(x: f, y: 0, width: 1.5, height: 256))

                let weftDark = ((pos + 4) % 8 == 0)
                cg.setFillColor(
                    (weftDark
                        ? UIColor(red: 0.86, green: 0.74, blue: 0.11, alpha: 0.22)
                        : UIColor(red: 1.00, green: 0.96, blue: 0.46, alpha: 0.20)).cgColor
                )
                cg.fill(CGRect(x: 0, y: f, width: 256, height: 1.5))
            }

            // Fine diagonal twill micro-intersections
            cg.setStrokeColor(UIColor(red: 0.82, green: 0.69, blue: 0.10, alpha: 0.14).cgColor)
            cg.setLineWidth(1.0)
            for offset in stride(from: -256, to: 512, by: 8) {
                cg.move(to: CGPoint(x: CGFloat(offset), y: 0))
                cg.addLine(to: CGPoint(x: CGFloat(offset + 256), y: 256))
            }
            cg.strokePath()

            // Subtle double-stitched hem border along the outer blanket perimeter
            cg.setStrokeColor(UIColor(red: 0.78, green: 0.64, blue: 0.08, alpha: 0.55).cgColor)
            cg.setLineWidth(1.4)
            cg.setLineDash(phase: 0, lengths: [5, 3])
            cg.stroke(CGRect(x: 7, y: 7, width: 242, height: 242))
            cg.stroke(CGRect(x: 12, y: 12, width: 232, height: 232))
        }
    }

    /// True tangent-space RGB normal map for the yellow woven fabric twill texture.
    private static func makeFireBlanketNormal() -> UIImage {
        let size = CGSize(width: 256, height: 256)
        return makeRenderer(size: size).image { ctx in
            let cg = ctx.cgContext
            // Flat neutral tangent-space normal (0.5, 0.5, 1.0)
            cg.setFillColor(UIColor(red: 0.5, green: 0.5, blue: 1.0, alpha: 1).cgColor)
            cg.fill(CGRect(origin: .zero, size: size))

            let step = 4
            for y in stride(from: 0, to: 256, by: step) {
                for x in stride(from: 0, to: 256, by: step) {
                    let over = ((x / step) + (y / step)) % 2 == 0
                    // Left/right & top/bottom weave slope encoded into R (dx) and G (dy)
                    let r: CGFloat = over ? 0.62 : 0.38
                    let g: CGFloat = over ? 0.39 : 0.61
                    cg.setFillColor(UIColor(red: r, green: g, blue: 0.94, alpha: 1).cgColor)
                    cg.fill(CGRect(x: x, y: y, width: step - 1, height: step - 1))
                }
            }
        }
    }

    /// Deep Arduino teal-navy (#0A2E3C) UNO Q PCB with copper traces, gold header pads, and silkscreen.
    private static func makeArduinoUnoQDiffuse() -> UIImage {
        let size = CGSize(width: 256, height: 256)
        return makeRenderer(size: size).image { ctx in
            let cg = ctx.cgContext

            // Arduino teal-navy solder mask (#0A2E3C)
            cg.setFillColor(UIColor(red: 0.039, green: 0.180, blue: 0.235, alpha: 1).cgColor)
            cg.fill(CGRect(origin: .zero, size: size))

            // Subtle board border silkscreen
            cg.setStrokeColor(UIColor(white: 0.92, alpha: 0.45).cgColor)
            cg.setLineWidth(2.0)
            cg.stroke(CGRect(x: 6, y: 6, width: 244, height: 244))

            // Copper bus traces beneath solder mask
            cg.setStrokeColor(UIColor(red: 0.09, green: 0.36, blue: 0.44, alpha: 0.85).cgColor)
            cg.setLineWidth(2.2)
            for i in 0..<14 {
                let y = CGFloat(24 + i * 15)
                cg.move(to: CGPoint(x: 24, y: y))
                cg.addLine(to: CGPoint(x: 92 + CGFloat((i % 3) * 12), y: y))
                cg.addLine(to: CGPoint(x: 112 + CGFloat((i % 3) * 12), y: y + 10))
                cg.addLine(to: CGPoint(x: 228, y: y + 10))
            }
            cg.strokePath()

            // Gold-plated header pin solder pads along both edges
            let gold = UIColor(red: 0.88, green: 0.72, blue: 0.27, alpha: 1).cgColor
            let hole = UIColor(red: 0.02, green: 0.05, blue: 0.07, alpha: 1).cgColor
            for i in 0..<14 {
                let py = CGFloat(24 + i * 16)
                for px in [CGFloat(16), CGFloat(232)] {
                    cg.setFillColor(gold)
                    cg.fillEllipse(in: CGRect(x: px - 4.5, y: py - 4.5, width: 9, height: 9))
                    cg.setFillColor(hole)
                    cg.fillEllipse(in: CGRect(x: px - 2, y: py - 2, width: 4, height: 4))
                }
            }

            // Crisp silkscreen "UNO Q" label
            let attrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.monospacedSystemFont(ofSize: 18, weight: .bold),
                .foregroundColor: UIColor(white: 0.95, alpha: 0.85),
            ]
            NSString(string: "ARDUINO UNO Q").draw(at: CGPoint(x: 52, y: 214), withAttributes: attrs)
        }
    }

    /// Glowing 13x8 Arduino UNO Q electric-blue (or fire-alert amber) LED dot matrix.
    private static func makeArduinoLedMatrix(alert: Bool) -> UIImage {
        let size = CGSize(width: 256, height: 160)
        return makeRenderer(size: size).image { ctx in
            let cg = ctx.cgContext
            cg.setFillColor(UIColor(red: 0.02, green: 0.03, blue: 0.05, alpha: 1).cgColor)
            cg.fill(CGRect(origin: .zero, size: size))

            // 13 columns x 8 rows iconic PyroBot chevron/flame bitmap
            let pattern: [[Int]] = [
                [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0],
                [0, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 1, 0],
                [1, 1, 0, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1],
                [1, 0, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1],
                [1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1],
                [0, 1, 0, 0, 1, 1, 1, 1, 1, 0, 0, 1, 0],
                [0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0],
                [0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0],
            ]

            let glowColor = alert
                ? UIColor(red: 1.00, green: 0.46, blue: 0.16, alpha: 0.50)
                : UIColor(red: 0.12, green: 0.66, blue: 1.00, alpha: 0.48)
            let coreColor = alert
                ? UIColor(red: 1.00, green: 0.85, blue: 0.48, alpha: 1.0)
                : UIColor(red: 0.65, green: 0.93, blue: 1.00, alpha: 1.0)
            let dimColor = alert
                ? UIColor(red: 0.25, green: 0.08, blue: 0.04, alpha: 1.0)
                : UIColor(red: 0.04, green: 0.14, blue: 0.24, alpha: 1.0)

            let cols = 13
            let rows = 8
            let cellW = size.width / CGFloat(cols)
            let cellH = size.height / CGFloat(rows)

            for r in 0..<rows {
                for c in 0..<cols {
                    let cx = (CGFloat(c) + 0.5) * cellW
                    let cy = (CGFloat(r) + 0.5) * cellH
                    let lit = pattern[r][c] == 1
                    if lit {
                        cg.setFillColor(glowColor.cgColor)
                        cg.fillEllipse(in: CGRect(x: cx - 8.5, y: cy - 8.5, width: 17, height: 17))
                        cg.setFillColor(coreColor.cgColor)
                        cg.fillEllipse(in: CGRect(x: cx - 4.2, y: cy - 4.2, width: 8.4, height: 8.4))
                    } else {
                        cg.setFillColor(dimColor.cgColor)
                        cg.fillEllipse(in: CGRect(x: cx - 3.2, y: cy - 3.2, width: 6.4, height: 6.4))
                    }
                }
            }
        }
    }

    /// Warm alabaster/beige (#DDD0BC) USB-C power bank shell with frosted upper band & FCC/CE print.
    private static func makePowerBankLabelDiffuse() -> UIImage {
        let size = CGSize(width: 256, height: 256)
        return makeRenderer(size: size).image { ctx in
            let cg = ctx.cgContext

            // Warm alabaster matte body (#DDD0BC)
            cg.setFillColor(UIColor(red: 0.867, green: 0.816, blue: 0.737, alpha: 1).cgColor)
            cg.fill(CGRect(origin: .zero, size: size))

            // Subtle frosted upper translucent window (visible in frame_06)
            cg.setFillColor(UIColor(red: 0.78, green: 0.73, blue: 0.66, alpha: 0.85).cgColor)
            cg.fill(CGRect(x: 0, y: 0, width: 256, height: 112))

            // Soft horizontal cell-divider shadow
            cg.setFillColor(UIColor(red: 0.56, green: 0.50, blue: 0.43, alpha: 0.25).cgColor)
            cg.fill(CGRect(x: 0, y: 108, width: 256, height: 6))

            // Signature burnt-orange safety accent stripe (seen on real power bank label in frame_06)
            cg.setFillColor(UIColor(red: 0.79, green: 0.39, blue: 0.20, alpha: 0.85).cgColor)
            cg.fill(CGRect(x: 42, y: 40, width: 72, height: 5))

            // Tiny crisp FCC / CE / UKCA regulatory typography
            let regAttrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.systemFont(ofSize: 15, weight: .bold),
                .foregroundColor: UIColor(red: 0.54, green: 0.31, blue: 0.21, alpha: 0.82),
            ]
            NSString(string: "FC   CE   UKCA").draw(at: CGPoint(x: 42, y: 18), withAttributes: regAttrs)

            // Fine printed technical rating lines
            cg.setFillColor(UIColor(red: 0.48, green: 0.44, blue: 0.39, alpha: 0.50).cgColor)
            for row in 0..<8 {
                let y = CGFloat(54 + row * 7)
                let w = CGFloat(row == 7 ? 105 : 172)
                cg.fill(CGRect(x: 42, y: y, width: w, height: 2.2))
            }
        }
    }

    /// Tangent-space RGB normal map encoding fine horizontal 3D-printed FDM PLA layer lines.
    private static func makeRedPlaNormal() -> UIImage {
        let size = CGSize(width: 256, height: 256)
        return makeRenderer(size: size).image { ctx in
            let cg = ctx.cgContext
            for y in 0..<256 {
                let phase = Double(y % 4) / 4.0
                // Sinusoidal bead profile along Y creates realistic horizontal 3D print striations
                let dy = sin(phase * Double.pi * 2.0) * 0.18
                let g = CGFloat(0.5 + dy)
                cg.setFillColor(UIColor(red: 0.50, green: g, blue: 0.96, alpha: 1).cgColor)
                cg.fill(CGRect(x: 0, y: y, width: 256, height: 1))
            }
        }
    }

    /// Brushed obsidian studio disc with subtle radial engineering calibration markings.
    private static func makeStudioFloorDiffuse() -> UIImage {
        let size = CGSize(width: 256, height: 256)
        return makeRenderer(size: size).image { ctx in
            let cg = ctx.cgContext
            let center = CGPoint(x: 128, y: 128)

            let colorSpace = CGColorSpaceCreateDeviceRGB()
            let colors: [CGColor] = [
                UIColor(red: 0.065, green: 0.085, blue: 0.115, alpha: 1).cgColor,
                UIColor(red: 0.032, green: 0.044, blue: 0.062, alpha: 1).cgColor,
                UIColor(red: 0.012, green: 0.018, blue: 0.026, alpha: 1).cgColor,
            ]
            if let gradient = CGGradient(colorsSpace: colorSpace, colors: colors as CFArray, locations: [0.0, 0.65, 1.0]) {
                cg.drawRadialGradient(
                    gradient,
                    startCenter: center,
                    startRadius: 2,
                    endCenter: center,
                    endRadius: 128,
                    options: .drawsAfterEndLocation
                )
            }

            // Faint concentric precision rings
            cg.setStrokeColor(UIColor(red: 0.28, green: 0.56, blue: 0.78, alpha: 0.14).cgColor)
            cg.setLineWidth(1.0)
            for radius in [CGFloat(36), CGFloat(72), CGFloat(106)] {
                cg.strokeEllipse(in: CGRect(x: 128 - radius, y: 128 - radius, width: radius * 2, height: radius * 2))
            }

            // Subtle hairline axis ticks
            cg.setStrokeColor(UIColor(white: 1.0, alpha: 0.06).cgColor)
            cg.move(to: CGPoint(x: 16, y: 128))
            cg.addLine(to: CGPoint(x: 240, y: 128))
            cg.move(to: CGPoint(x: 128, y: 16))
            cg.addLine(to: CGPoint(x: 128, y: 240))
            cg.strokePath()
        }
    }

    /// Lightweight equirectangular studio softbox environment map for photorealistic PBR metal reflections.
    private static func makeStudioEnvironmentMap() -> UIImage {
        let size = CGSize(width: 256, height: 128)
        return makeRenderer(size: size).image { ctx in
            let cg = ctx.cgContext
            let colorSpace = CGColorSpaceCreateDeviceRGB()

            // Dark studio dome sky-to-floor gradient
            let bgColors: [CGColor] = [
                UIColor(red: 0.14, green: 0.17, blue: 0.22, alpha: 1).cgColor,
                UIColor(red: 0.05, green: 0.07, blue: 0.10, alpha: 1).cgColor,
                UIColor(red: 0.02, green: 0.025, blue: 0.035, alpha: 1).cgColor,
            ]
            if let grad = CGGradient(colorsSpace: colorSpace, colors: bgColors as CFArray, locations: [0.0, 0.52, 1.0]) {
                cg.drawLinearGradient(grad, start: .zero, end: CGPoint(x: 0, y: 128), options: [])
            }

            // Overhead warm-white studio softbox bar
            cg.setFillColor(UIColor(red: 1.0, green: 0.98, blue: 0.94, alpha: 0.95).cgColor)
            cg.fill(CGRect(x: 42, y: 10, width: 172, height: 22))

            // Cool cyan left rim reflector strip (#45C8FF)
            cg.setFillColor(UIColor(red: 0.27, green: 0.78, blue: 1.0, alpha: 0.80).cgColor)
            cg.fill(CGRect(x: 12, y: 38, width: 54, height: 24))

            // Warm ember right rim reflector strip (#FC734D)
            cg.setFillColor(UIColor(red: 0.99, green: 0.45, blue: 0.30, alpha: 0.75).cgColor)
            cg.fill(CGRect(x: 190, y: 40, width: 54, height: 22))
        }
    }
}

// MARK: - SceneKit Digital Twin Builder (1 unit = 1 meter, +Z forward, +Y up, floor Y = 0)

private enum PyroBotSceneBuilder {

    // MARK: Shared Materials

    private struct Palette {
        let blackAcrylic: SCNMaterial
        let brass: SCNMaterial
        let silverAluminum: SCNMaterial
        let brushedSteel: SCNMaterial
        let darkRecess: SCNMaterial
        let tireRubber: SCNMaterial
        let freenoveYellow: SCNMaterial
        let redPla: SCNMaterial
        let glossyRedCollar: SCNMaterial
        let powerBankBeige: SCNMaterial
        let arduinoPcb: SCNMaterial
        let usbHubAnodized: SCNMaterial
        let webcamBody: SCNMaterial
        let webcamGlass: SCNMaterial
        let webcamLens: SCNMaterial
        let orangeCable: SCNMaterial
        let blackCable: SCNMaterial
        let yellowFireBlanket: SCNMaterial
        let skeletalFrame: SCNMaterial
        let estopRed: SCNMaterial
        let ultrasonicPcbBlue: SCNMaterial
    }

    private static func makePalette() -> Palette {
        let tex = PyroBotTextureCache.shared

        func pbr(
            color: UIColor,
            metalness: Float,
            roughness: Float,
            clearCoat: Float = 0,
            clearCoatRoughness: Float = 0.1
        ) -> SCNMaterial {
            let m = SCNMaterial()
            m.lightingModel = .physicallyBased
            m.diffuse.contents = color
            m.metalness.contents = NSNumber(value: metalness)
            m.roughness.contents = NSNumber(value: roughness)
            if clearCoat > 0 {
                m.clearCoat.contents = NSNumber(value: clearCoat)
                m.clearCoatRoughness.contents = NSNumber(value: clearCoatRoughness)
            }
            return m
        }

        let redPla = pbr(
            color: UIColor(red: 0.784, green: 0.118, blue: 0.141, alpha: 1), // #C81E24
            metalness: 0.06,
            roughness: 0.42
        )
        redPla.normal.contents = tex.redPlaNormal
        redPla.normal.wrapS = .repeat
        redPla.normal.wrapT = .repeat
        redPla.normal.contentsTransform = SCNMatrix4MakeScale(8, 16, 1)
        redPla.normal.intensity = 0.24

        let powerBankBeige = pbr(
            color: UIColor(red: 0.867, green: 0.816, blue: 0.737, alpha: 1), // #DDD0BC
            metalness: 0.04,
            roughness: 0.44
        )
        powerBankBeige.diffuse.contents = tex.powerBankLabelDiffuse

        let arduinoPcb = pbr(
            color: UIColor(red: 0.039, green: 0.180, blue: 0.235, alpha: 1),
            metalness: 0.18,
            roughness: 0.36
        )
        arduinoPcb.diffuse.contents = tex.arduinoUnoQDiffuse

        let yellowFireBlanket = SCNMaterial()
        yellowFireBlanket.lightingModel = .physicallyBased
        yellowFireBlanket.diffuse.contents = tex.fireBlanketDiffuse
        yellowFireBlanket.normal.contents = tex.fireBlanketNormal
        yellowFireBlanket.normal.wrapS = .repeat
        yellowFireBlanket.normal.wrapT = .repeat
        yellowFireBlanket.normal.contentsTransform = SCNMatrix4MakeScale(4, 4, 1)
        yellowFireBlanket.normal.intensity = 0.38
        yellowFireBlanket.metalness.contents = NSNumber(value: Float(0.0))
        yellowFireBlanket.roughness.contents = NSNumber(value: Float(0.84))
        yellowFireBlanket.isDoubleSided = true

        return Palette(
            blackAcrylic: pbr(
                color: UIColor(red: 0.08, green: 0.09, blue: 0.105, alpha: 1),
                metalness: 0.12,
                roughness: 0.28,
                clearCoat: 0.45,
                clearCoatRoughness: 0.18
            ),
            brass: pbr(
                color: UIColor(red: 0.831, green: 0.686, blue: 0.216, alpha: 1), // #D4AF37
                metalness: 0.90,
                roughness: 0.22
            ),
            silverAluminum: pbr(
                color: UIColor(red: 0.812, green: 0.839, blue: 0.871, alpha: 1), // #CFD6DE
                metalness: 0.92,
                roughness: 0.24
            ),
            brushedSteel: pbr(
                color: UIColor(red: 0.72, green: 0.76, blue: 0.80, alpha: 1),
                metalness: 0.88,
                roughness: 0.28
            ),
            darkRecess: pbr(
                color: UIColor(red: 0.04, green: 0.045, blue: 0.055, alpha: 1),
                metalness: 0.08,
                roughness: 0.85
            ),
            tireRubber: pbr(
                color: UIColor(red: 0.105, green: 0.115, blue: 0.130, alpha: 1),
                metalness: 0.03,
                roughness: 0.86
            ),
            freenoveYellow: pbr(
                color: UIColor(red: 0.955, green: 0.765, blue: 0.094, alpha: 1), // #F4C318
                metalness: 0.08,
                roughness: 0.30
            ),
            redPla: redPla,
            glossyRedCollar: pbr(
                color: UIColor(red: 0.81, green: 0.11, blue: 0.14, alpha: 1),
                metalness: 0.08,
                roughness: 0.24,
                clearCoat: 0.65,
                clearCoatRoughness: 0.12
            ),
            powerBankBeige: powerBankBeige,
            arduinoPcb: arduinoPcb,
            usbHubAnodized: pbr(
                color: UIColor(red: 0.12, green: 0.135, blue: 0.16, alpha: 1),
                metalness: 0.72,
                roughness: 0.34
            ),
            webcamBody: pbr(
                color: UIColor(red: 0.11, green: 0.12, blue: 0.14, alpha: 1),
                metalness: 0.14,
                roughness: 0.44
            ),
            webcamGlass: pbr(
                color: UIColor(red: 0.03, green: 0.04, blue: 0.055, alpha: 1),
                metalness: 0.25,
                roughness: 0.06,
                clearCoat: 1.0,
                clearCoatRoughness: 0.04
            ),
            webcamLens: pbr(
                color: UIColor(red: 0.05, green: 0.11, blue: 0.22, alpha: 1),
                metalness: 0.86,
                roughness: 0.05,
                clearCoat: 1.0,
                clearCoatRoughness: 0.03
            ),
            orangeCable: pbr(
                color: UIColor(red: 0.85, green: 0.36, blue: 0.17, alpha: 1), // #D95B2B
                metalness: 0.04,
                roughness: 0.56
            ),
            blackCable: pbr(
                color: UIColor(red: 0.07, green: 0.075, blue: 0.085, alpha: 1),
                metalness: 0.06,
                roughness: 0.60
            ),
            yellowFireBlanket: yellowFireBlanket,
            skeletalFrame: pbr(
                color: UIColor(red: 0.13, green: 0.145, blue: 0.165, alpha: 1),
                metalness: 0.48,
                roughness: 0.46
            ),
            estopRed: pbr(
                color: UIColor(red: 0.90, green: 0.14, blue: 0.16, alpha: 1),
                metalness: 0.08,
                roughness: 0.20,
                clearCoat: 0.8,
                clearCoatRoughness: 0.1
            ),
            ultrasonicPcbBlue: pbr(
                color: UIColor(red: 0.06, green: 0.35, blue: 0.66, alpha: 1),
                metalness: 0.15,
                roughness: 0.38
            )
        )
    }

    // MARK: Master Scene Assembly

    static func buildScene() -> PyroBotSceneRig {
        let scene = SCNScene()
        let textures = PyroBotTextureCache.shared
        let palette = makePalette()

        scene.background.contents = UIColor.clear
        scene.lightingEnvironment.contents = textures.studioEnvironmentMap
        scene.lightingEnvironment.intensity = 1.15

        // Camera
        let camera = SCNCamera()
        camera.fieldOfView = 36
        camera.zNear = 0.01
        camera.zFar = 10.0
        camera.wantsHDR = true
        camera.wantsExposureAdaptation = false
        camera.exposureOffset = 0.12
        camera.bloomIntensity = 0.28
        camera.bloomThreshold = 0.86
        camera.bloomBlurRadius = 6.0

        let cameraNode = SCNNode()
        cameraNode.name = "pyrobotCamera"
        cameraNode.camera = camera
        cameraNode.position = PyroBot3DCameraPreset.hero.position
        scene.rootNode.addChildNode(cameraNode)
        cameraNode.look(at: PyroBot3DCameraPreset.hero.target)

        // Studio 3-Point Physically-Based Lighting
        let emberRimLight = addStudioLights(to: scene.rootNode)

        // Obsidian Studio Pedestal & Live Status Ring
        let (statusRingNode, statusRingMaterial) = addStudioPedestal(to: scene.rootNode, floorTexture: textures.studioFloorDiffuse)

        // Rover Assembly Root
        let roverRoot = SCNNode()
        roverRoot.name = "pyrobotV4Root"
        scene.rootNode.addChildNode(roverRoot)

        buildChassisAndHardware(into: roverRoot, palette: palette)
        let (leftWheelNodes, rightWheelNodes) = buildWheels(into: roverRoot, palette: palette)
        buildRedTrussSuperstructure(into: roverRoot, palette: palette)
        buildAngledStrutsAndLatticeRack(into: roverRoot, palette: palette)
        let (unoMatrixMaterial, unoMatrixGlowNode) = buildInternalElectronics(into: roverRoot, palette: palette)
        let (webcamLedMaterial, webcamHaloMaterial, webcamHaloNode) = buildLogitechWebcam(into: roverRoot, palette: palette)
        buildYellowFireBlanketCanopy(into: roverRoot, palette: palette)

        return PyroBotSceneRig(
            scene: scene,
            cameraNode: cameraNode,
            roverRootNode: roverRoot,
            leftWheelNodes: leftWheelNodes,
            rightWheelNodes: rightWheelNodes,
            webcamLedMaterial: webcamLedMaterial,
            webcamHaloMaterial: webcamHaloMaterial,
            webcamHaloNode: webcamHaloNode,
            unoMatrixMaterial: unoMatrixMaterial,
            unoMatrixGlowNode: unoMatrixGlowNode,
            statusRingMaterial: statusRingMaterial,
            statusRingNode: statusRingNode,
            emberRimLight: emberRimLight
        )
    }

    // MARK: Studio Lighting & Pedestal

    private static func addStudioLights(to root: SCNNode) -> SCNLight {
        // 1. Overhead Key Softbox (warm studio white with crisp grounded shadow)
        let keyLight = SCNLight()
        keyLight.type = .directional
        keyLight.color = UIColor(red: 1.0, green: 0.975, blue: 0.935, alpha: 1)
        keyLight.intensity = 960
        keyLight.castsShadow = true
        keyLight.automaticallyAdjustsShadowProjection = false
        keyLight.orthographicScale = 0.48
        keyLight.zNear = 0.05
        keyLight.zFar = 2.6
        keyLight.shadowMapSize = CGSize(width: 1024, height: 1024)
        keyLight.shadowSampleCount = 8
        keyLight.shadowRadius = 3.2
        keyLight.shadowColor = UIColor.black.withAlphaComponent(0.52)

        let keyNode = SCNNode()
        keyNode.light = keyLight
        keyNode.position = SCNVector3(0.32, 0.96, 0.42)
        root.addChildNode(keyNode)
        keyNode.look(at: SCNVector3(0, 0.08, 0.05))

        // 2. Cool Cyan Rim Light (#45C8FF) sculpting rear 3x5 crimson lattice & silver struts
        let cyanRim = SCNLight()
        cyanRim.type = .directional
        cyanRim.color = UIColor(red: 0.271, green: 0.784, blue: 1.0, alpha: 1) // #45C8FF
        cyanRim.intensity = 520

        let cyanNode = SCNNode()
        cyanNode.light = cyanRim
        cyanNode.position = SCNVector3(-0.68, 0.48, -0.58)
        root.addChildNode(cyanNode)
        cyanNode.look(at: SCNVector3(0, 0.14, -0.02))

        // 3. Warm Ember Rim Light (#FC734D) illuminating front yellow fire blanket & intensifies on fire alert
        let emberRim = SCNLight()
        emberRim.type = .directional
        emberRim.color = UIColor(red: 0.988, green: 0.451, blue: 0.302, alpha: 1) // #FC734D
        emberRim.intensity = 420

        let emberNode = SCNNode()
        emberNode.light = emberRim
        emberNode.position = SCNVector3(0.62, 0.30, 0.62)
        root.addChildNode(emberNode)
        emberNode.look(at: SCNVector3(0, 0.08, 0.16))

        // 4. Soft Ambient Fill (keeps black acrylic & tires rich instead of crushing to dead black)
        let fill = SCNLight()
        fill.type = .ambient
        fill.color = UIColor(red: 0.22, green: 0.27, blue: 0.34, alpha: 1)
        fill.intensity = 280
        let fillNode = SCNNode()
        fillNode.light = fill
        root.addChildNode(fillNode)

        return emberRim
    }

    private static func addStudioPedestal(
        to root: SCNNode,
        floorTexture: UIImage
    ) -> (SCNNode, SCNMaterial) {
        let pedestal = SCNCylinder(radius: 0.47, height: 0.008)
        pedestal.radialSegmentCount = 64

        let topMat = SCNMaterial()
        topMat.lightingModel = .physicallyBased
        topMat.diffuse.contents = floorTexture
        topMat.metalness.contents = NSNumber(value: Float(0.32))
        topMat.roughness.contents = NSNumber(value: Float(0.28))

        let sideMat = SCNMaterial()
        sideMat.lightingModel = .physicallyBased
        sideMat.diffuse.contents = UIColor(red: 0.04, green: 0.05, blue: 0.07, alpha: 1)
        sideMat.metalness.contents = NSNumber(value: Float(0.55))
        sideMat.roughness.contents = NSNumber(value: Float(0.32))

        pedestal.materials = [sideMat, topMat, sideMat]

        let pedestalNode = SCNNode(geometry: pedestal)
        pedestalNode.position = SCNVector3(0, -0.004, 0.05)
        root.addChildNode(pedestalNode)

        // Glowing perimeter status ring
        let ringGeo = SCNTorus(ringRadius: 0.455, pipeRadius: 0.0032)
        ringGeo.ringSegmentCount = 72
        ringGeo.pipeSegmentCount = 14

        let ringMat = SCNMaterial()
        ringMat.lightingModel = .physicallyBased
        let pyroBlueUI = UIColor(red: 0.008, green: 0.592, blue: 0.871, alpha: 1)
        ringMat.diffuse.contents = pyroBlueUI
        ringMat.emission.contents = pyroBlueUI
        ringMat.emission.intensity = 1.35
        ringMat.roughness.contents = NSNumber(value: Float(0.22))
        ringGeo.materials = [ringMat]

        let ringNode = SCNNode(geometry: ringGeo)
        ringNode.position = SCNVector3(0, 0.001, 0.05)
        root.addChildNode(ringNode)

        return (ringNode, ringMat)
    }

    // MARK: 1. Black Dual-Deck Freenove FNK0041 Chassis, Brass Standoffs, TT Motors, HC-SR04 & E-Stop

    private static func buildChassisAndHardware(into parent: SCNNode, palette: Palette) {
        let chassisGroup = SCNNode()
        chassisGroup.name = "freenoveChassis"
        parent.addChildNode(chassisGroup)

        // Lower beveled matte-black acrylic deck
        let lowerDeck = SCNBox(width: 0.114, height: 0.0045, length: 0.204, chamferRadius: 0.0014)
        lowerDeck.materials = [palette.blackAcrylic]
        let lowerDeckNode = SCNNode(geometry: lowerDeck)
        lowerDeckNode.position = SCNVector3(0, 0.022, 0.0)
        chassisGroup.addChildNode(lowerDeckNode)

        // Rear protruding lower bumper lip with 4 silver M3 fastener screw heads (seen in frame_03)
        let rearLip = SCNBox(width: 0.124, height: 0.0045, length: 0.026, chamferRadius: 0.0018)
        rearLip.materials = [palette.blackAcrylic]
        let rearLipNode = SCNNode(geometry: rearLip)
        rearLipNode.position = SCNVector3(0, 0.022, -0.098)
        chassisGroup.addChildNode(rearLipNode)

        for sx in [-0.048, -0.018, 0.018, 0.048] as [Float] {
            let screw = SCNCylinder(radius: 0.0022, height: 0.002)
            screw.materials = [palette.silverAluminum]
            let screwNode = SCNNode(geometry: screw)
            screwNode.position = SCNVector3(sx, 0.025, -0.104)
            chassisGroup.addChildNode(screwNode)
        }

        // Front bumper lip
        let frontLip = SCNBox(width: 0.120, height: 0.0045, length: 0.022, chamferRadius: 0.0018)
        frontLip.materials = [palette.blackAcrylic]
        let frontLipNode = SCNNode(geometry: frontLip)
        frontLipNode.position = SCNVector3(0, 0.022, 0.098)
        chassisGroup.addChildNode(frontLipNode)

        // Upper beveled matte-black acrylic deck
        let upperDeck = SCNBox(width: 0.116, height: 0.0045, length: 0.198, chamferRadius: 0.0014)
        upperDeck.materials = [palette.blackAcrylic]
        let upperDeckNode = SCNNode(geometry: upperDeck)
        upperDeckNode.position = SCNVector3(0, 0.068, 0.0)
        chassisGroup.addChildNode(upperDeckNode)

        // 6x Machined Brass Hexagonal Standoffs (#D4AF37, metalness 0.90)
        let standoffGeo = SCNCylinder(radius: 0.0033, height: 0.042)
        standoffGeo.radialSegmentCount = 6
        standoffGeo.materials = [palette.brass]

        for sx in [-0.048, 0.048] as [Float] {
            for sz in [-0.082, 0.0, 0.082] as [Float] {
                let standoff = SCNNode(geometry: standoffGeo)
                standoff.position = SCNVector3(sx, 0.045, sz)
                chassisGroup.addChildNode(standoff)
            }
        }

        // 4x Yellow TT Geared DC Motors (#F4C318) with steel motor cans & output shafts
        let gearboxGeo = SCNBox(width: 0.036, height: 0.021, length: 0.023, chamferRadius: 0.002)
        gearboxGeo.materials = [palette.freenoveYellow]

        let canGeo = SCNCylinder(radius: 0.009, height: 0.022)
        canGeo.materials = [palette.brushedSteel]

        let axleGeo = SCNCylinder(radius: 0.0028, height: 0.024)
        axleGeo.materials = [palette.silverAluminum]

        for side in [-1.0, 1.0] as [Float] {
            for sz in [-0.052, 0.052] as [Float] {
                let motorNode = SCNNode()
                motorNode.position = SCNVector3(side * 0.036, 0.0325, sz)

                let box = SCNNode(geometry: gearboxGeo)
                motorNode.addChildNode(box)

                let can = SCNNode(geometry: canGeo)
                can.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
                can.position = SCNVector3(-side * 0.024, 0, 0)
                motorNode.addChildNode(can)

                let axle = SCNNode(geometry: axleGeo)
                axle.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
                axle.position = SCNVector3(side * 0.022, 0, 0)
                motorNode.addChildNode(axle)

                chassisGroup.addChildNode(motorNode)
            }
        }

        // Front HC-SR04 Twin Silver Ultrasonic Sensor
        let hcsrNode = SCNNode()
        hcsrNode.position = SCNVector3(0, 0.046, 0.102)

        let hcsrPcb = SCNBox(width: 0.045, height: 0.020, length: 0.0024, chamferRadius: 0.0005)
        hcsrPcb.materials = [palette.ultrasonicPcbBlue]
        hcsrNode.addChildNode(SCNNode(geometry: hcsrPcb))

        let barrelOuter = SCNCylinder(radius: 0.0078, height: 0.012)
        barrelOuter.radialSegmentCount = 24
        barrelOuter.materials = [palette.silverAluminum]

        let barrelMesh = SCNCylinder(radius: 0.0062, height: 0.0012)
        barrelMesh.materials = [palette.darkRecess]

        for bx in [-0.013, 0.013] as [Float] {
            let barrel = SCNNode(geometry: barrelOuter)
            barrel.eulerAngles = SCNVector3(Float.pi / 2, 0, 0)
            barrel.position = SCNVector3(bx, 0, 0.006)
            hcsrNode.addChildNode(barrel)

            let mesh = SCNNode(geometry: barrelMesh)
            mesh.eulerAngles = SCNVector3(Float.pi / 2, 0, 0)
            mesh.position = SCNVector3(bx, 0, 0.012)
            hcsrNode.addChildNode(mesh)
        }
        chassisGroup.addChildNode(hcsrNode)

        // Rear Corner Red Mushroom E-Stop Button
        let estopGroup = SCNNode()
        estopGroup.position = SCNVector3(-0.044, 0.070, -0.086)

        let collar = SCNCylinder(radius: 0.0086, height: 0.004)
        collar.materials = [palette.freenoveYellow]
        let collarNode = SCNNode(geometry: collar)
        collarNode.position = SCNVector3(0, 0.002, 0)
        estopGroup.addChildNode(collarNode)

        let stem = SCNCylinder(radius: 0.0044, height: 0.006)
        stem.materials = [palette.darkRecess]
        let stemNode = SCNNode(geometry: stem)
        stemNode.position = SCNVector3(0, 0.006, 0)
        estopGroup.addChildNode(stemNode)

        let cap = SCNCylinder(radius: 0.0092, height: 0.005)
        cap.materials = [palette.estopRed]
        let capNode = SCNNode(geometry: cap)
        capNode.position = SCNVector3(0, 0.0105, 0)
        estopGroup.addChildNode(capNode)

        let dome = SCNSphere(radius: 0.0092)
        dome.materials = [palette.estopRed]
        let domeNode = SCNNode(geometry: dome)
        domeNode.scale = SCNVector3(1.0, 0.32, 1.0)
        domeNode.position = SCNVector3(0, 0.0128, 0)
        estopGroup.addChildNode(domeNode)

        chassisGroup.addChildNode(estopGroup)
    }

    // MARK: 2. 4x Iconic Freenove Yellow 5-Spoke Wheels (Ø0.065 m)

    private static func buildWheels(
        into parent: SCNNode,
        palette: Palette
    ) -> (left: [SCNNode], right: [SCNNode]) {
        // Shared wheel geometry parts
        let tireGeo = SCNCylinder(radius: 0.0325, height: 0.025)
        tireGeo.radialSegmentCount = 32
        tireGeo.materials = [palette.tireRubber]

        let sidewallBevelGeo = SCNTorus(ringRadius: 0.0294, pipeRadius: 0.0031)
        sidewallBevelGeo.ringSegmentCount = 28
        sidewallBevelGeo.pipeSegmentCount = 10
        sidewallBevelGeo.materials = [palette.tireRubber]

        let treadLugGeo = SCNBox(width: 0.0254, height: 0.0020, length: 0.0044, chamferRadius: 0.0005)
        treadLugGeo.materials = [palette.tireRubber]

        let rimBarrelGeo = SCNTube(innerRadius: 0.0205, outerRadius: 0.0246, height: 0.023)
        rimBarrelGeo.radialSegmentCount = 28
        rimBarrelGeo.materials = [palette.freenoveYellow]

        let rimBackingGeo = SCNCylinder(radius: 0.0210, height: 0.008)
        rimBackingGeo.radialSegmentCount = 24
        rimBackingGeo.materials = [palette.darkRecess]

        let hubCoreGeo = SCNCylinder(radius: 0.0074, height: 0.024)
        hubCoreGeo.radialSegmentCount = 20
        hubCoreGeo.materials = [palette.freenoveYellow]

        let spokeGeo = SCNBox(width: 0.0052, height: 0.0165, length: 0.0068, chamferRadius: 0.0012)
        spokeGeo.materials = [palette.freenoveYellow]

        let axleNutGeo = SCNCylinder(radius: 0.0034, height: 0.0258)
        axleNutGeo.radialSegmentCount = 12
        axleNutGeo.materials = [palette.silverAluminum]

        func makeWheel(sideSign: Float, zPos: Float) -> SCNNode {
            // Outer anchor holds position; child spinNode rotates cleanly around local X
            let anchor = SCNNode()
            anchor.position = SCNVector3(sideSign * 0.070, 0.0325, zPos)

            let spinNode = SCNNode()
            anchor.addChildNode(spinNode)

            let tire = SCNNode(geometry: tireGeo)
            tire.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
            spinNode.addChildNode(tire)

            for sx in [-0.0102, 0.0102] as [Float] {
                let bevel = SCNNode(geometry: sidewallBevelGeo)
                bevel.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
                bevel.position = SCNVector3(sx, 0, 0)
                spinNode.addChildNode(bevel)
            }

            // 16 circumferential tread lugs so rolling motion is unmistakably crisp at 60 FPS
            let lugCount = 16
            for i in 0..<lugCount {
                let angle = Double(i) / Double(lugCount) * Double.pi * 2.0
                let r = 0.0322
                let lug = SCNNode(geometry: treadLugGeo)
                lug.position = SCNVector3(0, Float(cos(angle) * r), Float(sin(angle) * r))
                lug.eulerAngles = SCNVector3(Float(angle), 0, 0)
                spinNode.addChildNode(lug)
            }

            // Bright Freenove Yellow 5-Spoke Rim
            let rim = SCNNode(geometry: rimBarrelGeo)
            rim.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
            spinNode.addChildNode(rim)

            let backing = SCNNode(geometry: rimBackingGeo)
            backing.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
            backing.position = SCNVector3(-sideSign * 0.002, 0, 0)
            spinNode.addChildNode(backing)

            let hub = SCNNode(geometry: hubCoreGeo)
            hub.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
            spinNode.addChildNode(hub)

            let nut = SCNNode(geometry: axleNutGeo)
            nut.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
            spinNode.addChildNode(nut)

            // 5 sculptural yellow spokes on the outer face
            for s in 0..<5 {
                let theta = Double(s) * (Double.pi * 2.0 / 5.0)
                let spokeR = 0.0132
                let spoke = SCNNode(geometry: spokeGeo)
                spoke.position = SCNVector3(
                    sideSign * 0.0085,
                    Float(cos(theta) * spokeR),
                    Float(sin(theta) * spokeR)
                )
                spoke.eulerAngles = SCNVector3(Float(theta), 0, 0)
                spinNode.addChildNode(spoke)
            }

            parent.addChildNode(anchor)
            return spinNode
        }

        // +X is car's left when facing +Z with +Y up; -X is car's right.
        let leftFront = makeWheel(sideSign: 1.0, zPos: 0.052)
        let leftRear = makeWheel(sideSign: 1.0, zPos: -0.052)
        let rightFront = makeWheel(sideSign: -1.0, zPos: 0.052)
        let rightRear = makeWheel(sideSign: -1.0, zPos: -0.052)

        return (left: [leftFront, leftRear], right: [rightFront, rightRear])
    }

    // MARK: 3. Crimson-Red 3D-Printed Side Truss Walls (SCNShape w/ Real Cutout Holes!)

    private static func makeTrussWallPath() -> UIBezierPath {
        let path = UIBezierPath()
        // Outer silhouette in (u = world Z, v = world Y), wound CCW
        path.move(to: CGPoint(x: -0.104, y: 0.070))
        path.addLine(to: CGPoint(x: 0.086, y: 0.070))
        path.addLine(to: CGPoint(x: 0.092, y: 0.134))
        path.addLine(to: CGPoint(x: 0.060, y: 0.134))
        // Iconic 39-degree diagonal top ridge sloping up & rearward
        path.addLine(to: CGPoint(x: -0.088, y: 0.254))
        path.addLine(to: CGPoint(x: -0.104, y: 0.254))
        path.close()

        // Cutout Hole 1: Tall rear vertical rectangular window (wound CW)
        let rearWindow = UIBezierPath()
        rearWindow.move(to: CGPoint(x: -0.090, y: 0.094))
        rearWindow.addLine(to: CGPoint(x: -0.090, y: 0.178))
        rearWindow.addLine(to: CGPoint(x: -0.064, y: 0.178))
        rearWindow.addLine(to: CGPoint(x: -0.064, y: 0.094))
        rearWindow.close()
        path.append(rearWindow)

        // Cutout Hole 2: Iconic middle polygonal trapezoid window framing power bank & orange cable (CW)
        let midWindow = UIBezierPath()
        midWindow.move(to: CGPoint(x: -0.046, y: 0.090))
        midWindow.addLine(to: CGPoint(x: -0.046, y: 0.184))
        midWindow.addLine(to: CGPoint(x: 0.016, y: 0.134))
        midWindow.addLine(to: CGPoint(x: 0.016, y: 0.090))
        midWindow.close()
        path.append(midWindow)

        // Cutout Hole 3: Front weight-saving truss window ahead of crossbar pillar (CW)
        let frontWindow = UIBezierPath()
        frontWindow.move(to: CGPoint(x: 0.038, y: 0.088))
        frontWindow.addLine(to: CGPoint(x: 0.038, y: 0.118))
        frontWindow.addLine(to: CGPoint(x: 0.078, y: 0.118))
        frontWindow.addLine(to: CGPoint(x: 0.078, y: 0.088))
        frontWindow.close()
        path.append(frontWindow)

        path.usesEvenOddFillRule = true
        return path
    }

    private static func buildRedTrussSuperstructure(into parent: SCNNode, palette: Palette) {
        let trussGroup = SCNNode()
        trussGroup.name = "crimsonTrussWalls"
        parent.addChildNode(trussGroup)

        let wallShape = SCNShape(path: makeTrussWallPath(), extrusionDepth: 0.006)
        wallShape.chamferRadius = 0.0007
        wallShape.flatness = 0.0005
        wallShape.materials = [palette.redPla]

        // Left & right side truss walls at x = +/- 0.074
        for side in [-1.0, 1.0] as [Float] {
            let wallNode = SCNNode(geometry: wallShape)
            // Rotating Ry(-pi/2) maps 2D +X -> world +Z, 2D +Y -> world +Y, extrusion Z -> world X
            wallNode.eulerAngles = SCNVector3(0, -Float.pi / 2, 0)
            wallNode.position = SCNVector3(side * 0.074, 0, 0)
            trussGroup.addChildNode(wallNode)

            // Inward-facing horizontal lower mounting L-flange (visible in frame_03)
            let flange = SCNBox(width: 0.018, height: 0.005, length: 0.186, chamferRadius: 0.0006)
            flange.materials = [palette.redPla]
            let flangeNode = SCNNode(geometry: flange)
            flangeNode.position = SCNVector3(side * 0.064, 0.072, -0.010)
            trussGroup.addChildNode(flangeNode)

            // Bolted lower wheel-flanking red foot between front & rear wheels (with twin posts + foot pad)
            let postGeo = SCNBox(width: 0.006, height: 0.036, length: 0.007, chamferRadius: 0.0006)
            postGeo.materials = [palette.redPla]
            for pz in [-0.010, 0.010] as [Float] {
                let post = SCNNode(geometry: postGeo)
                post.position = SCNVector3(side * 0.072, 0.052, pz)
                trussGroup.addChildNode(post)
            }
            let footPad = SCNBox(width: 0.016, height: 0.005, length: 0.028, chamferRadius: 0.0008)
            footPad.materials = [palette.redPla]
            let footNode = SCNNode(geometry: footPad)
            footNode.position = SCNVector3(side * 0.066, 0.033, 0.0)
            trussGroup.addChildNode(footNode)

            // Rear vertical red wheel-flanking leg
            let rearLeg = SCNBox(width: 0.007, height: 0.044, length: 0.012, chamferRadius: 0.0006)
            rearLeg.materials = [palette.redPla]
            let rearLegNode = SCNNode(geometry: rearLeg)
            rearLegNode.position = SCNVector3(side * 0.068, 0.048, -0.094)
            trussGroup.addChildNode(rearLegNode)

            // Front lower red mounting bracket bridging toward the front blanket canopy frame
            let frontBracket = SCNBox(width: 0.016, height: 0.007, length: 0.034, chamferRadius: 0.0008)
            frontBracket.materials = [palette.redPla]
            let frontBracketNode = SCNNode(geometry: frontBracket)
            frontBracketNode.position = SCNVector3(side * 0.068, 0.069, 0.096)
            trussGroup.addChildNode(frontBracketNode)
        }

        // Rear lower horizontal red tie-plate joining left & right trusses
        let rearTie = SCNBox(width: 0.148, height: 0.010, length: 0.012, chamferRadius: 0.001)
        rearTie.materials = [palette.redPla]
        let rearTieNode = SCNNode(geometry: rearTie)
        rearTieNode.position = SCNVector3(0, 0.074, -0.098)
        trussGroup.addChildNode(rearTieNode)

        // Horizontal Crimson-Red Cylindrical Crossbars (Ø0.010 m) with Outer Raised Boss Caps (frame_02, frame_06)
        let crossbarGeo = SCNCylinder(radius: 0.0052, height: 0.152)
        crossbarGeo.radialSegmentCount = 20
        crossbarGeo.materials = [palette.redPla]

        let bossCapGeo = SCNCylinder(radius: 0.0092, height: 0.0042)
        bossCapGeo.radialSegmentCount = 20
        bossCapGeo.materials = [palette.redPla]

        let barPositions: [(y: Float, z: Float)] = [
            (y: 0.214, z: -0.078), // Upper-rear structural rod
            (y: 0.106, z: 0.027),  // Mid-front rod directly in front of beige power bank
        ]
        for bar in barPositions {
            let rod = SCNNode(geometry: crossbarGeo)
            rod.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
            rod.position = SCNVector3(0, bar.y, bar.z)
            trussGroup.addChildNode(rod)

            for side in [-1.0, 1.0] as [Float] {
                let boss = SCNNode(geometry: bossCapGeo)
                boss.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
                boss.position = SCNVector3(side * 0.078, bar.y, bar.z)
                trussGroup.addChildNode(boss)
            }
        }
    }

    // MARK: 4. Twin Perforated Silver Aluminum Struts, 39-Deg Guide Sleeves & 3x5 Aerial Lattice Rack

    private static func buildAngledStrutsAndLatticeRack(into parent: SCNNode, palette: Palette) {
        // Local -Z projects UP and REARWARD at +39 degrees around X; local +Y is normal to the rack deck.
        let angledGroup = SCNNode()
        angledGroup.name = "angledAerialRackGroup"
        angledGroup.position = SCNVector3(0, 0.178, -0.025)
        angledGroup.eulerAngles = SCNVector3(Float(39.0 * Double.pi / 180.0), 0, 0)
        parent.addChildNode(angledGroup)

        // Twin Perforated Silver Machined Aluminum Struts (#CFD6DE, metalness 0.92, roughness 0.24)
        let strutLength: CGFloat = 0.298
        let strutGeo = SCNBox(width: 0.0055, height: 0.013, length: strutLength, chamferRadius: 0.0006)
        strutGeo.materials = [palette.silverAluminum]

        let perfHoleGeo = SCNCylinder(radius: 0.0022, height: 0.0062)
        perfHoleGeo.radialSegmentCount = 12
        perfHoleGeo.materials = [palette.darkRecess]

        // Inner crimson-red angled guide sleeve brackets (frame_06)
        let sleeveTopBottomGeo = SCNBox(width: 0.017, height: 0.0045, length: 0.044, chamferRadius: 0.0005)
        sleeveTopBottomGeo.materials = [palette.redPla]
        let sleeveSideGeo = SCNBox(width: 0.0045, height: 0.024, length: 0.044, chamferRadius: 0.0005)
        sleeveSideGeo.materials = [palette.redPla]

        for side in [-1.0, 1.0] as [Float] {
            let xStrut: Float = side * 0.060

            let strutNode = SCNNode(geometry: strutGeo)
            strutNode.position = SCNVector3(xStrut, 0, -0.061) // spans z_local -0.210 .. +0.088
            angledGroup.addChildNode(strutNode)

            // 11 recessed dark circular perforation holes along each silver bar
            for h in 0..<11 {
                let hz = Float(-0.190 + Double(h) * 0.026)
                let hole = SCNNode(geometry: perfHoleGeo)
                hole.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
                hole.position = SCNVector3(xStrut, 0, hz)
                angledGroup.addChildNode(hole)
            }

            // Rectangular open-ended crimson guide sleeve hugging each aluminum strut
            let sleeveAnchor = SCNNode()
            sleeveAnchor.position = SCNVector3(xStrut, 0, 0.022)

            let topWall = SCNNode(geometry: sleeveTopBottomGeo)
            topWall.position = SCNVector3(0, 0.010, 0)
            sleeveAnchor.addChildNode(topWall)

            let bottomWall = SCNNode(geometry: sleeveTopBottomGeo)
            bottomWall.position = SCNVector3(0, -0.010, 0)
            sleeveAnchor.addChildNode(bottomWall)

            let innerWall = SCNNode(geometry: sleeveSideGeo)
            innerWall.position = SCNVector3(-side * 0.0065, 0, 0)
            sleeveAnchor.addChildNode(innerWall)

            let outerBridge = SCNNode(geometry: sleeveSideGeo)
            outerBridge.position = SCNVector3(side * 0.0075, 0, 0)
            sleeveAnchor.addChildNode(outerBridge)

            angledGroup.addChildNode(sleeveAnchor)
        }

        // Soaring Crimson-Red 3D-Printed 3x5 Open-Grid Aerial Lattice Rack
        let rackY: Float = 0.0155
        let rackZStart: Float = -0.015
        let rackZEnd: Float = -0.320
        let rackLen = CGFloat(rackZStart - rackZEnd) // 0.305 m
        let rackZCenter = (rackZStart + rackZEnd) * 0.5

        // 4 Longitudinal Spars -> 3 open columns across width (-0.088 .. +0.088)
        let sparGeo = SCNBox(width: 0.0065, height: 0.0056, length: rackLen, chamferRadius: 0.0006)
        sparGeo.materials = [palette.redPla]

        let sparXs: [Float] = [-0.088, -0.0293, 0.0293, 0.088]
        for sx in sparXs {
            let spar = SCNNode(geometry: sparGeo)
            spar.position = SCNVector3(sx, rackY, rackZCenter)
            angledGroup.addChildNode(spar)
        }

        // 6 Transverse Cross-Rungs -> 5 open rows along soaring length (3x5 lattice!)
        let rungGeo = SCNBox(width: 0.182, height: 0.0056, length: 0.0065, chamferRadius: 0.0006)
        rungGeo.materials = [palette.redPla]

        for r in 0..<6 {
            let frac = Float(r) / 5.0
            let rz = rackZStart + (rackZEnd - rackZStart) * frac
            let rung = SCNNode(geometry: rungGeo)
            rung.position = SCNVector3(0, rackY, rz)
            angledGroup.addChildNode(rung)
        }

        // 2 Wide Solid Red Fastener Saddle Plates bolted onto the twin aluminum struts (frame_01, frame_14)
        let saddleGeo = SCNBox(width: 0.036, height: 0.0064, length: 0.096, chamferRadius: 0.0008)
        saddleGeo.materials = [palette.redPla]

        let clampBlockGeo = SCNBox(width: 0.015, height: 0.010, length: 0.088, chamferRadius: 0.0008)
        clampBlockGeo.materials = [palette.redPla]

        let rivetGeo = SCNCylinder(radius: 0.0024, height: 0.0022)
        rivetGeo.materials = [palette.silverAluminum]

        for side in [-1.0, 1.0] as [Float] {
            let saddleX: Float = side * 0.0587
            let saddleZ: Float = -0.098

            let saddle = SCNNode(geometry: saddleGeo)
            saddle.position = SCNVector3(saddleX, rackY + 0.0006, saddleZ)
            angledGroup.addChildNode(saddle)

            let clamp = SCNNode(geometry: clampBlockGeo)
            clamp.position = SCNVector3(side * 0.060, 0.009, saddleZ)
            angledGroup.addChildNode(clamp)

            for rzOff in [-0.030, 0.0, 0.030] as [Float] {
                let rivet = SCNNode(geometry: rivetGeo)
                rivet.position = SCNVector3(saddleX, rackY + 0.0042, saddleZ + rzOff)
                angledGroup.addChildNode(rivet)
            }
        }
    }

    // MARK: 5. Visible Internal Electronics (Beige Power Bank, Arduino UNO Q, Ribbed USB-C Hub & Cables)

    private static func buildInternalElectronics(
        into parent: SCNNode,
        palette: Palette
    ) -> (SCNMaterial, SCNNode) {
        let elecGroup = SCNNode()
        elecGroup.name = "internalElectronics"
        parent.addChildNode(elecGroup)

        // 1. Inclined Beige USB-C Power Bank in Rear Bay (frame_03, frame_06)
        let pbGeo = SCNBox(width: 0.066, height: 0.022, length: 0.096, chamferRadius: 0.0055)
        let pbSideMat = SCNMaterial()
        pbSideMat.lightingModel = .physicallyBased
        pbSideMat.diffuse.contents = UIColor(red: 0.855, green: 0.804, blue: 0.725, alpha: 1)
        pbSideMat.metalness.contents = NSNumber(value: Float(0.04))
        pbSideMat.roughness.contents = NSNumber(value: Float(0.45))
        // Apply FCC/CE label texture to top face (index 4 in SCNBox face order: +Z, +X, -Z, -X, +Y, -Y)
        pbGeo.materials = [pbSideMat, pbSideMat, pbSideMat, pbSideMat, palette.powerBankBeige, pbSideMat]

        let powerBankNode = SCNNode(geometry: pbGeo)
        powerBankNode.position = SCNVector3(0.0, 0.106, -0.052)
        // Positive X tilt raises rear (-Z) and slopes front (+Z) down into bay, matching frame_03
        powerBankNode.eulerAngles = SCNVector3(Float(24.0 * Double.pi / 180.0), 0, 0)
        elecGroup.addChildNode(powerBankNode)

        // Black USB-C plug emerging from front-right side of power bank
        let plugGeo = SCNBox(width: 0.011, height: 0.008, length: 0.018, chamferRadius: 0.002)
        plugGeo.materials = [palette.blackCable]
        let plugNode = SCNNode(geometry: plugGeo)
        plugNode.position = SCNVector3(0.022, -0.002, 0.054)
        powerBankNode.addChildNode(plugNode)

        // 2. Qualcomm Arduino UNO Q PCB with Glowing 13x8 Blue LED Matrix
        let unoGroup = SCNNode()
        unoGroup.position = SCNVector3(-0.010, 0.0725, 0.016)
        elecGroup.addChildNode(unoGroup)

        let pcbGeo = SCNBox(width: 0.054, height: 0.0022, length: 0.068, chamferRadius: 0.0005)
        pcbGeo.materials = [palette.arduinoPcb]
        unoGroup.addChildNode(SCNNode(geometry: pcbGeo))

        // Black female header pin rails along left & right edges of UNO Q
        let headerGeo = SCNBox(width: 0.0032, height: 0.0075, length: 0.054, chamferRadius: 0.0004)
        headerGeo.materials = [palette.darkRecess]
        for hx in [-0.024, 0.024] as [Float] {
            let rail = SCNNode(geometry: headerGeo)
            rail.position = SCNVector3(hx, 0.0046, 0.0)
            unoGroup.addChildNode(rail)
        }

        // Qualcomm SoC IC chip & silver USB-C receptacle
        let socGeo = SCNBox(width: 0.013, height: 0.0022, length: 0.013, chamferRadius: 0.0005)
        socGeo.materials = [palette.darkRecess]
        let socNode = SCNNode(geometry: socGeo)
        socNode.position = SCNVector3(0.0, 0.0022, 0.016)
        unoGroup.addChildNode(socNode)

        let usbcPortGeo = SCNBox(width: 0.009, height: 0.004, length: 0.009, chamferRadius: 0.001)
        usbcPortGeo.materials = [palette.silverAluminum]
        let usbcPortNode = SCNNode(geometry: usbcPortGeo)
        usbcPortNode.position = SCNVector3(0.0, 0.003, -0.031)
        unoGroup.addChildNode(usbcPortNode)

        // Glowing 13x8 Electric-Blue LED Matrix Panel
        let matrixMat = SCNMaterial()
        matrixMat.lightingModel = .physicallyBased
        matrixMat.diffuse.contents = UIColor(red: 0.03, green: 0.04, blue: 0.06, alpha: 1)
        matrixMat.emission.contents = PyroBotTextureCache.shared.arduinoLedMatrixEmission
        matrixMat.emission.intensity = 1.55
        matrixMat.roughness.contents = NSNumber(value: Float(0.18))

        let matrixGeo = SCNBox(width: 0.028, height: 0.0018, length: 0.018, chamferRadius: 0.0004)
        matrixGeo.materials = [palette.darkRecess, palette.darkRecess, palette.darkRecess, palette.darkRecess, matrixMat, palette.darkRecess]
        let matrixNode = SCNNode(geometry: matrixGeo)
        matrixNode.position = SCNVector3(0.0, 0.0021, -0.006)
        unoGroup.addChildNode(matrixNode)

        // 3. Black Ribbed-Aluminum USB-C Hub Dongle (upper-left deck, clearly seen in frame_06 & frame_16)
        let hubGroup = SCNNode()
        hubGroup.position = SCNVector3(0.036, 0.092, 0.036)
        hubGroup.eulerAngles = SCNVector3(0.24, -0.44, 0.16)
        elecGroup.addChildNode(hubGroup)

        let hubBodyGeo = SCNBox(width: 0.018, height: 0.0095, length: 0.052, chamferRadius: 0.0022)
        hubBodyGeo.materials = [palette.usbHubAnodized]
        hubGroup.addChildNode(SCNNode(geometry: hubBodyGeo))

        // 5 longitudinal heatsink cooling ribs on top of the black USB-C hub
        let ribGeo = SCNBox(width: 0.0012, height: 0.0014, length: 0.044, chamferRadius: 0.0003)
        ribGeo.materials = [palette.brushedSteel]
        for r in -2...2 {
            let rib = SCNNode(geometry: ribGeo)
            rib.position = SCNVector3(Float(r) * 0.0031, 0.0050, 0)
            hubGroup.addChildNode(rib)
        }

        // Tiny glowing cyan hub power LED
        let hubLedGeo = SCNSphere(radius: 0.0012)
        let hubLedMat = SCNMaterial()
        hubLedMat.lightingModel = .physicallyBased
        let hubCyan = UIColor(red: 0.25, green: 0.85, blue: 1.0, alpha: 1)
        hubLedMat.diffuse.contents = hubCyan
        hubLedMat.emission.contents = hubCyan
        hubLedMat.emission.intensity = 1.6
        hubLedGeo.materials = [hubLedMat]
        let hubLed = SCNNode(geometry: hubLedGeo)
        hubLed.position = SCNVector3(0, 0.0052, 0.022)
        hubGroup.addChildNode(hubLed)

        // 4. Signature Burnt-Orange USB-C PD Cable Loop (seen in frame_02, frame_03, frame_06)
        addCableCurve(
            into: elecGroup,
            points: [
                SCNVector3(0.018, 0.086, -0.008),
                SCNVector3(0.030, 0.078, 0.002),
                SCNVector3(0.044, 0.082, 0.014),
                SCNVector3(0.042, 0.088, 0.022),
            ],
            radius: 0.0020,
            material: palette.orangeCable
        )
        // Secondary orange cable curve peeking through lower middle side truss window (frame_02)
        addCableCurve(
            into: elecGroup,
            points: [
                SCNVector3(-0.026, 0.088, -0.036),
                SCNVector3(-0.048, 0.076, -0.024),
                SCNVector3(-0.056, 0.084, -0.010),
                SCNVector3(-0.038, 0.090, 0.004),
            ],
            radius: 0.0020,
            material: palette.orangeCable
        )

        // Curved black USB cable arching from ribbed USB-C hub up into the back of the Logitech webcam (frame_06)
        addCableCurve(
            into: elecGroup,
            points: [
                SCNVector3(0.032, 0.098, 0.056),
                SCNVector3(0.038, 0.122, 0.070),
                SCNVector3(0.026, 0.146, 0.079),
                SCNVector3(0.008, 0.150, 0.083),
            ],
            radius: 0.0022,
            material: palette.blackCable
        )

        return (matrixMat, matrixNode)
    }

    /// Builds a smooth segmented 3D cable between control points using cylinders + sphere joints.
    private static func addCableCurve(
        into parent: SCNNode,
        points: [SCNVector3],
        radius: CGFloat,
        material: SCNMaterial
    ) {
        guard points.count >= 2 else { return }
        let jointGeo = SCNSphere(radius: radius)
        jointGeo.segmentCount = 10
        jointGeo.materials = [material]

        for i in 0..<(points.count - 1) {
            let a = points[i]
            let b = points[i + 1]
            let dx = b.x - a.x
            let dy = b.y - a.y
            let dz = b.z - a.z
            let dist = sqrt(Double(dx * dx + dy * dy + dz * dz))
            guard dist > 0.0005 else { continue }

            let seg = SCNCylinder(radius: radius, height: CGFloat(dist))
            seg.radialSegmentCount = 10
            seg.materials = [material]

            let segNode = SCNNode(geometry: seg)
            segNode.position = SCNVector3((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5)
            parent.addChildNode(segNode)
            // Aim cylinder's local +Y axis directly toward endpoint b (picking safe world up if nearly vertical)
            let safeUp = abs(Double(dy) / dist) > 0.92 ? SCNVector3(1, 0, 0) : SCNVector3(0, 1, 0)
            segNode.look(at: b, up: safeUp, localFront: SCNVector3(0, 1, 0))

            let joint = SCNNode(geometry: jointGeo)
            joint.position = a
            parent.addChildNode(joint)
        }
    }

    // MARK: 6. Front Elevated Logitech C925e Wide-Bar Webcam w/ Glowing Green LED (#1EFF6A)

    private static func buildLogitechWebcam(
        into parent: SCNNode,
        palette: Palette
    ) -> (ledMaterial: SCNMaterial, haloMaterial: SCNMaterial, haloNode: SCNNode) {
        let camAssembly = SCNNode()
        camAssembly.name = "logitechC925e"
        parent.addChildNode(camAssembly)

        // Black rear webcam clip riser block sitting on upper deck
        let baseBlock = SCNBox(width: 0.044, height: 0.048, length: 0.036, chamferRadius: 0.004)
        baseBlock.materials = [palette.webcamBody]
        let baseNode = SCNNode(geometry: baseBlock)
        baseNode.position = SCNVector3(0, 0.096, 0.072)
        camAssembly.addChildNode(baseNode)

        // Crimson-red 3D-printed front pedestal & glossy red mounting collar (frame_02, frame_10, frame_14, frame_16)
        let redPedestal = SCNBox(width: 0.052, height: 0.042, length: 0.028, chamferRadius: 0.004)
        redPedestal.materials = [palette.redPla]
        let redPedestalNode = SCNNode(geometry: redPedestal)
        redPedestalNode.position = SCNVector3(0, 0.114, 0.086)
        camAssembly.addChildNode(redPedestalNode)

        let redCollar = SCNBox(width: 0.088, height: 0.020, length: 0.026, chamferRadius: 0.0055)
        redCollar.materials = [palette.glossyRedCollar]
        let redCollarNode = SCNNode(geometry: redCollar)
        redCollarNode.position = SCNVector3(0, 0.136, 0.091)
        redCollarNode.eulerAngles = SCNVector3(Float(10.0 * Double.pi / 180.0), 0, 0)
        camAssembly.addChildNode(redCollarNode)

        // Elevated Logitech C925e Wide-Bar Head facing forward (+Z) over the yellow fire blanket
        let headNode = SCNNode()
        headNode.position = SCNVector3(0, 0.153, 0.096)
        // Tilted 10 deg downward to watch the floor & fire zone ahead of the yellow blanket
        headNode.eulerAngles = SCNVector3(Float(10.0 * Double.pi / 180.0), 0, 0)
        camAssembly.addChildNode(headNode)

        // Matte charcoal wide-bar housing
        let barGeo = SCNBox(width: 0.112, height: 0.029, length: 0.025, chamferRadius: 0.009)
        barGeo.materials = [palette.webcamBody]
        headNode.addChildNode(SCNNode(geometry: barGeo))

        // Top privacy-shutter slider tab
        let sliderGeo = SCNBox(width: 0.020, height: 0.0034, length: 0.006, chamferRadius: 0.0012)
        sliderGeo.materials = [palette.usbHubAnodized]
        let sliderNode = SCNNode(geometry: sliderGeo)
        sliderNode.position = SCNVector3(0.0, 0.015, 0.002)
        headNode.addChildNode(sliderNode)

        // Glossy piano-black front glass visor
        let visorGeo = SCNBox(width: 0.098, height: 0.021, length: 0.0032, chamferRadius: 0.006)
        visorGeo.materials = [palette.webcamGlass]
        let visorNode = SCNNode(geometry: visorGeo)
        visorNode.position = SCNVector3(0, 0, 0.0118)
        headNode.addChildNode(visorNode)

        // Central circular optical lens assembly
        let bezelGeo = SCNTorus(ringRadius: 0.0072, pipeRadius: 0.0011)
        bezelGeo.ringSegmentCount = 28
        bezelGeo.materials = [palette.usbHubAnodized]
        let bezelNode = SCNNode(geometry: bezelGeo)
        bezelNode.eulerAngles = SCNVector3(Float.pi / 2, 0, 0)
        bezelNode.position = SCNVector3(0, 0, 0.0135)
        headNode.addChildNode(bezelNode)

        let lensGeo = SCNSphere(radius: 0.0056)
        lensGeo.segmentCount = 20
        lensGeo.materials = [palette.webcamLens]
        let lensNode = SCNNode(geometry: lensGeo)
        lensNode.scale = SCNVector3(1.0, 1.0, 0.35)
        lensNode.position = SCNVector3(0, 0, 0.0132)
        headNode.addChildNode(lensNode)

        // Dual side stereo mic grille strips
        let micGeo = SCNBox(width: 0.016, height: 0.008, length: 0.001, chamferRadius: 0.0004)
        micGeo.materials = [palette.darkRecess]
        for mx in [-0.032, 0.032] as [Float] {
            let mic = SCNNode(geometry: micGeo)
            mic.position = SCNVector3(mx, 0, 0.0132)
            headNode.addChildNode(mic)
        }

        // Glowing Emerald-Green Status LED (#1EFF6A) clearly visible in frame_14 & frame_16
        let emerald = UIColor(red: 0.118, green: 1.0, blue: 0.416, alpha: 1) // #1EFF6A
        let ledMat = SCNMaterial()
        ledMat.lightingModel = .physicallyBased
        ledMat.diffuse.contents = emerald
        ledMat.emission.contents = emerald
        ledMat.emission.intensity = 2.6
        ledMat.roughness.contents = NSNumber(value: Float(0.1))

        let ledGeo = SCNCapsule(capRadius: 0.0016, height: 0.0058)
        ledGeo.materials = [ledMat]
        let ledNode = SCNNode(geometry: ledGeo)
        ledNode.eulerAngles = SCNVector3(0, 0, Float.pi / 2)
        ledNode.position = SCNVector3(0.0165, 0.0022, 0.0138)
        headNode.addChildNode(ledNode)

        // Soft glowing optical halo around the green status LED
        let haloMat = SCNMaterial()
        haloMat.lightingModel = .constant
        haloMat.diffuse.contents = emerald.withAlphaComponent(0.32)
        haloMat.emission.contents = emerald
        haloMat.writesToDepthBuffer = false

        let haloGeo = SCNSphere(radius: 0.0044)
        haloGeo.segmentCount = 14
        haloGeo.materials = [haloMat]
        let haloNode = SCNNode(geometry: haloGeo)
        haloNode.position = SCNVector3(0.0165, 0.0022, 0.0142)
        headNode.addChildNode(haloNode)

        return (ledMat, haloMat, haloNode)
    }

    // MARK: 7. Signature Front Bright Yellow Woven Fire Blanket Canopy + Forward Skeletal Frame

    private static func buildYellowFireBlanketCanopy(into parent: SCNNode, palette: Palette) {
        let canopyGroup = SCNNode()
        canopyGroup.name = "yellowFireBlanketCanopy"
        parent.addChildNode(canopyGroup)

        // Dark skeletal forward cantilever support frame (partially visible underneath when orbiting low)
        let railGeo = SCNBox(width: 0.008, height: 0.008, length: 0.144, chamferRadius: 0.001)
        railGeo.materials = [palette.skeletalFrame]

        for side in [-1.0, 1.0] as [Float] {
            let rail = SCNNode(geometry: railGeo)
            rail.position = SCNVector3(side * 0.074, 0.107, 0.172)
            canopyGroup.addChildNode(rail)

            // Angled under-brace connecting forward frame back down to front chassis bumper
            let brace = SCNBox(width: 0.006, height: 0.006, length: 0.105, chamferRadius: 0.0008)
            brace.materials = [palette.skeletalFrame]
            let braceNode = SCNNode(geometry: brace)
            braceNode.position = SCNVector3(side * 0.072, 0.068, 0.140)
            braceNode.eulerAngles = SCNVector3(Float(-40.0 * Double.pi / 180.0), 0, 0)
            canopyGroup.addChildNode(braceNode)
        }

        // Front transverse cantilever bar supporting the blanket's front lip
        let frontBar = SCNBox(width: 0.174, height: 0.008, length: 0.008, chamferRadius: 0.0012)
        frontBar.materials = [palette.skeletalFrame]
        let frontBarNode = SCNNode(geometry: frontBar)
        frontBarNode.position = SCNVector3(0, 0.107, 0.240)
        canopyGroup.addChildNode(frontBarNode)

        // Rear transverse bar near webcam pedestal
        let rearBar = SCNBox(width: 0.166, height: 0.007, length: 0.007, chamferRadius: 0.001)
        rearBar.materials = [palette.skeletalFrame]
        let rearBarNode = SCNNode(geometry: rearBar)
        rearBarNode.position = SCNVector3(0, 0.107, 0.106)
        canopyGroup.addChildNode(rearBarNode)

        // Sculpted High-Resolution Continuous Draped Yellow Woven Fire Blanket Cloth Mesh
        let blanketGeo = makeFireBlanketGeometry()
        blanketGeo.materials = [palette.yellowFireBlanket]
        let blanketNode = SCNNode(geometry: blanketGeo)
        blanketNode.name = "yellowFireBlanketMesh"
        canopyGroup.addChildNode(blanketNode)
    }

    /// Evaluates a C1-smooth parametric draped cloth point for `(s in [-1, 1], t in [0, 1])`.
    /// Covers the flat rectangular top hood (`z = 0.103..0.244`, `y = 0.118`), vertical side skirts,
    /// and flowing curved front apron cascading down to the floor (`y = 0.0045`, `z = 0.365`) with corner pleats.
    private static func blanketClothPoint(s: Double, t: Double) -> SCNVector3 {
        let halfW = 0.095
        let deckY = 0.118
        let zBack = 0.103
        let zFront = 0.244
        let sKnee = 0.56
        let wS = 0.095
        let tKnee = 0.54
        let wT = 0.088

        let aS = abs(s)
        let signS: Double = s >= 0 ? 1.0 : -1.0

        // C1 smooth ramp separating top-hood horizontal coordinate from vertical side-skirt drape
        let dropS: Double
        if aS <= sKnee - wS {
            dropS = 0.0
        } else if aS >= sKnee + wS {
            dropS = (aS - sKnee) / (1.0 - sKnee)
        } else {
            let p = (aS - (sKnee - wS)) / (2.0 * wS)
            dropS = (wS / (1.0 - sKnee)) * p * p
        }
        let flatS = aS - dropS * (1.0 - sKnee)
        let sTopFrac = min(1.0, flatS / sKnee)

        // C1 smooth ramp separating top-hood length from cascading front apron drape
        let dropT: Double
        if t <= tKnee - wT {
            dropT = 0.0
        } else if t >= tKnee + wT {
            dropT = (t - tKnee) / (1.0 - tKnee)
        } else {
            let p = (t - (tKnee - wT)) / (2.0 * wT)
            dropT = (wT / (1.0 - tKnee)) * p * p
        }
        let flatT = t - dropT * (1.0 - tKnee)
        let tTopFrac = min(1.0, flatT / tKnee)

        // Natural S-curve vertical cascade for front apron (reaches floor cleanly by dropT ~ 0.80, then glides)
        let frontPhase = min(1.0, dropT / 0.80)
        let frontDropCurve = 0.5 - 0.5 * cos(frontPhase * Double.pi)

        // Side skirt falls gently to ~0.024 m above floor along the chassis sides
        let sideDropCurve = 0.5 - 0.5 * cos(min(1.0, dropS) * Double.pi * 0.92)
        let sideDropHeight = sideDropCurve * 0.092
        let frontDropHeight = frontDropCurve * (deckY - 0.0048)

        // Smooth blend combining side & front drops without harsh corner pinching
        let combinedDrop = min(deckY - 0.0045, hypot(sideDropHeight * (1.0 - 0.35 * frontDropCurve), frontDropHeight))

        // Subtle natural cloth hammock sag on the flat top hood + soft organic corner pleats on the front cascade
        let topHammockSag = 0.0024 * cos(sTopFrac * Double.pi * 0.5) * sin(tTopFrac * Double.pi) * (1.0 - dropS) * (1.0 - dropT)
        let cornerPleatLift = 0.0095
            * pow(sin(aS * 4.8 + dropT * 1.3), 2.0)
            * dropT
            * (1.0 - 0.42 * dropT)
            * (0.35 + 0.65 * sTopFrac)
        let sideHemWave = 0.0045 * sin(t * 11.0 + 0.6) * dropS * (1.0 - dropT)

        let y = max(0.0042, deckY - combinedDrop - topHammockSag + cornerPleatLift + sideHemWave)

        // Horizontal X: flat hood + gently belled side curtains + flared front floor apron pleats (frame_14, frame_16)
        let sideBell = (0.010 * sin(dropS * 2.05) + 0.007 * dropS) * (1.0 - 0.30 * dropT)
        let frontCornerFlare = 0.032 * sTopFrac * pow(dropT, 1.30) + 0.013 * dropS * dropT
        let skirtFoldX = 0.0038 * sin(t * 13.5 + s * 5.0) * dropS * (1.0 - 0.4 * dropT)
        let x = signS * (sTopFrac * halfW + sideBell + frontCornerFlare) + skirtFoldX

        // Forward Z: flat top hood + sweeping curved front apron resting out to z ~ 0.365 m
        let zTop = zBack + tTopFrac * (zFront - zBack)
        let frontSweepZ = 0.120 * pow(dropT, 1.12)
        let frontHemCurveZ = 0.009 * cos(s * Double.pi * 0.85) * dropT * dropT
            + 0.006 * sin(s * 5.0 + 0.5) * dropT * dropT
        let z = zTop + frontSweepZ + frontHemCurveZ

        return SCNVector3(Float(x), Float(y), Float(z))
    }

    private static func makeFireBlanketGeometry() -> SCNGeometry {
        let cols = 40
        let rows = 44
        let vertCount = (cols + 1) * (rows + 1)

        var vertices = [SCNVector3]()
        var normals = [SCNVector3]()
        var texCoords = [CGPoint]()
        vertices.reserveCapacity(vertCount)
        normals.reserveCapacity(vertCount)
        texCoords.reserveCapacity(vertCount)

        let eps = 0.003
        for r in 0...rows {
            let t = Double(r) / Double(rows)
            for c in 0...cols {
                let s = -1.0 + 2.0 * (Double(c) / Double(cols))
                let p = blanketClothPoint(s: s, t: t)
                vertices.append(p)
                texCoords.append(CGPoint(x: Double(c) / Double(cols), y: t))

                // Central finite-difference tangents -> outward normal = normalize(dP/dt x dP/ds)
                let pS0 = blanketClothPoint(s: max(-1.0, s - eps), t: t)
                let pS1 = blanketClothPoint(s: min(1.0, s + eps), t: t)
                let pT0 = blanketClothPoint(s: s, t: max(0.0, t - eps))
                let pT1 = blanketClothPoint(s: s, t: min(1.0, t + eps))

                let dS = SCNVector3(pS1.x - pS0.x, pS1.y - pS0.y, pS1.z - pS0.z)
                let dT = SCNVector3(pT1.x - pT0.x, pT1.y - pT0.y, pT1.z - pT0.z)

                let nx = Double(dT.y * dS.z - dT.z * dS.y)
                let ny = Double(dT.z * dS.x - dT.x * dS.z)
                let nz = Double(dT.x * dS.y - dT.y * dS.x)
                let len = sqrt(nx * nx + ny * ny + nz * nz)
                if len > 1e-7 {
                    normals.append(SCNVector3(Float(nx / len), Float(ny / len), Float(nz / len)))
                } else {
                    normals.append(SCNVector3(0, 1, 0))
                }
            }
        }

        var indices = [UInt32]()
        indices.reserveCapacity(cols * rows * 6)
        let strideCols = cols + 1

        for r in 0..<rows {
            for c in 0..<cols {
                let i00 = UInt32(r * strideCols + c)
                let i01 = UInt32(r * strideCols + (c + 1))
                let i10 = UInt32((r + 1) * strideCols + c)
                let i11 = UInt32((r + 1) * strideCols + (c + 1))

                // Outward-facing CCW triangles matching cross(dP/dt, dP/ds)
                indices.append(i00)
                indices.append(i10)
                indices.append(i11)

                indices.append(i00)
                indices.append(i11)
                indices.append(i01)
            }
        }

        let vertexSource = SCNGeometrySource(vertices: vertices)
        let normalSource = SCNGeometrySource(normals: normals)
        let uvSource = SCNGeometrySource(textureCoordinates: texCoords)
        let element = SCNGeometryElement(indices: indices, primitiveType: .triangles)

        return SCNGeometry(sources: [vertexSource, normalSource, uvSource], elements: [element])
    }
}

// MARK: - SwiftUI Previews

#Preview("PyroBot 3D · Ready") {
    ZStack {
        Color.night.ignoresSafeArea()
        PyroBot3DCard(
            motorLeftPct: 0,
            motorRightPct: 0,
            fireActive: false,
            manualStop: false,
            standoffText: "0.25 ft · Ready",
            interactive: true,
            height: 280
        )
        .padding(20)
    }
}

#Preview("PyroBot 3D · Fire Approach") {
    ZStack {
        Color.night.ignoresSafeArea()
        PyroBot3DCard(
            motorLeftPct: 65,
            motorRightPct: 65,
            fireActive: true,
            manualStop: false,
            standoffText: "0.25 ft · 7.62 cm",
            interactive: true,
            height: 280
        )
        .padding(20)
    }
}
