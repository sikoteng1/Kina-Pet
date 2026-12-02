import AppKit
import QuartzCore

/// Karakter "Kaca" (robot visor) — dibangun 100% dengan Core Animation supaya animasinya
/// dijalankan oleh GPU/WindowServer (hampir 0% CPU, mulus di Intel).
@MainActor
final class MascotView: NSView {
    static let baseSize = CGSize(width: 100, height: 124)

    var onClick: (() -> Void)?
    var onDrag: (() -> Void)?
    var onDragEnd: (() -> Void)?
    var onRightClick: ((NSEvent) -> Void)?

    private let scale: CGFloat

    // Hirarki layer: root > scaleLayer > (shadow, bob > jump > hover > squish > isi)
    private let scaleLayer = CALayer()
    private let shadowLayer = CAShapeLayer()
    private let bobLayer = CALayer()
    private let jumpLayer = CALayer()
    private let hoverLayer = CALayer()
    private let squishLayer = CALayer()

    private let antenna = CALayer()
    private let antennaBall = CALayer()
    private let bodyLayer = CAGradientLayer()
    private let bodyMask = CAShapeLayer()
    private let bodyRim = CAShapeLayer()
    private let visorGroup = CALayer()
    private let lensShine = CAGradientLayer()
    private let glint = CAShapeLayer()
    private let mouth = CAShapeLayer()

    private let badgeLayer = CALayer()
    private let badgeText = CATextLayer()
    private let note1 = CATextLayer()
    private let note2 = CATextLayer()

    private var tracking: NSTrackingArea?
    private var dragStartMouse = NSPoint.zero
    private var dragStartOrigin = NSPoint.zero
    private var didDrag = false
    private var isHovering = false
    private var isOpen = false
    private var musicOn = false
    private var badgeVisible = false
    private var transientBadgeUntil = Date.distantPast

    /// Warna utama robot (bisa diganti di Pengaturan).
    private var cyan = NSColor(hex: AccentBox.shared.robot)
    private var cyanLight = AccentBox.lighter(AccentBox.shared.robot)
    private let visorTint = CAGradientLayer()

    init(frame: NSRect, scale: CGFloat) {
        self.scale = scale
        super.init(frame: frame)
        wantsLayer = true
        layer?.backgroundColor = NSColor.clear.cgColor
        layer?.masksToBounds = false
        build()
        startIdle()
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) tidak dipakai")
    }

    override var isFlipped: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    // MARK: - Bangun karakter (robot "Cyber")

    private func prep(_ l: CALayer) {
        let backing = window?.backingScaleFactor ?? NSScreen.main?.backingScaleFactor ?? 2
        l.contentsScale = backing * scale
        l.actions = ["position": NSNull(), "bounds": NSNull(), "frame": NSNull()]
    }

    /// Koordinat desain (y ke bawah, kanvas 100x124) -> koordinat layer (y ke atas).
    private func P(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
        CGPoint(x: x, y: MascotView.baseSize.height - y)
    }

    private func visorPath(offset: CGPoint = .zero) -> CGPath {
        let p = CGMutablePath()
        func q(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            let v = P(x, y)
            return CGPoint(x: v.x - offset.x, y: v.y - offset.y)
        }
        p.move(to: q(23, 49))
        p.addQuadCurve(to: q(31, 42), control: q(23, 42))
        p.addLine(to: q(69, 42))
        p.addQuadCurve(to: q(77, 49), control: q(77, 42))
        p.addLine(to: q(75.5, 56))
        p.addQuadCurve(to: q(66, 63), control: q(74, 63))
        p.addLine(to: q(57, 63))
        p.addQuadCurve(to: q(50, 57.5), control: q(52.5, 63))
        p.addQuadCurve(to: q(43, 63), control: q(47.5, 63))
        p.addLine(to: q(34, 63))
        p.addQuadCurve(to: q(24.5, 56), control: q(26, 63))
        p.closeSubpath()
        return p
    }

    private func build() {
        guard let root = layer else { return }
        let W = MascotView.baseSize.width
        let H = MascotView.baseSize.height
        let full = CGRect(x: 0, y: 0, width: W, height: H)

        prep(scaleLayer)
        scaleLayer.anchorPoint = .zero
        scaleLayer.bounds = full
        scaleLayer.position = .zero
        scaleLayer.transform = CATransform3DMakeScale(scale, scale, 1)
        root.addSublayer(scaleLayer)

        // Bayangan di "lantai"
        prep(shadowLayer)
        shadowLayer.frame = CGRect(x: 26, y: 19.5, width: 48, height: 9)
        shadowLayer.path = CGPath(ellipseIn: shadowLayer.bounds, transform: nil)
        shadowLayer.fillColor = NSColor.black.cgColor
        shadowLayer.opacity = 0.25
        scaleLayer.addSublayer(shadowLayer)

        // Lapisan animasi (semua seukuran kanvas)
        let bodyBottom: CGFloat = 32
        for l in [bobLayer, jumpLayer, hoverLayer, squishLayer] {
            prep(l)
            l.anchorPoint = CGPoint(x: 0.5, y: bodyBottom / H)
            l.frame = full
        }
        scaleLayer.addSublayer(bobLayer)
        bobLayer.addSublayer(jumpLayer)
        jumpLayer.addSublayer(hoverLayer)
        hoverLayer.addSublayer(squishLayer)

        buildAntenna()
        squishLayer.addSublayer(antenna)

        // Badan: kotak membulat, gradasi navy gelap
        let bodyRect = CGRect(x: 16, y: 32, width: 68, height: 66)
        prep(bodyLayer)
        bodyLayer.frame = bodyRect
        bodyLayer.colors = [NSColor(hex: 0x3A475C).cgColor, NSColor(hex: 0x111827).cgColor]
        bodyLayer.startPoint = CGPoint(x: 0.5, y: 1)
        bodyLayer.endPoint = CGPoint(x: 0.5, y: 0)
        let bodyShape = CGPath(roundedRect: CGRect(origin: .zero, size: bodyRect.size), cornerWidth: 24, cornerHeight: 24, transform: nil)
        prep(bodyMask)
        bodyMask.frame = bodyLayer.bounds
        bodyMask.path = bodyShape
        bodyLayer.mask = bodyMask
        squishLayer.addSublayer(bodyLayer)

        prep(bodyRim)
        bodyRim.frame = bodyRect
        bodyRim.path = bodyShape
        bodyRim.fillColor = nil
        bodyRim.strokeColor = cyan.cgColor
        bodyRim.lineWidth = 1.3
        bodyRim.opacity = 0.55
        squishLayer.addSublayer(bodyRim)

        let highlight = CAShapeLayer()
        prep(highlight)
        highlight.path = CGPath(roundedRect: CGRect(x: 27, y: 86, width: 30, height: 7), cornerWidth: 3.5, cornerHeight: 3.5, transform: nil)
        highlight.fillColor = NSColor.white.withAlphaComponent(0.10).cgColor
        squishLayer.addSublayer(highlight)

        buildVisor()
        squishLayer.addSublayer(visorGroup)

        // Mulut: senyum miring (smirk)
        prep(mouth)
        mouth.path = mouthPath(happy: false)
        mouth.fillColor = nil
        mouth.strokeColor = NSColor(hex: 0xE2E8F0).cgColor
        mouth.lineWidth = 2.4
        mouth.lineCap = .round
        squishLayer.addSublayer(mouth)

        // Not musik
        for (n, s) in [(note1, "♪"), (note2, "♫")] {
            prep(n)
            n.string = s
            n.fontSize = 15
            n.font = NSFont.systemFont(ofSize: 15, weight: .bold)
            n.foregroundColor = cyan.cgColor
            n.alignmentMode = .center
            n.bounds = CGRect(x: 0, y: 0, width: 16, height: 20)
            n.position = CGPoint(x: 86, y: 92)
            n.opacity = 0
            squishLayer.addSublayer(n)
        }

        // Badge timer / pesan
        prep(badgeLayer)
        badgeLayer.backgroundColor = NSColor(hex: 0x0F172A, alpha: 0.92).cgColor
        badgeLayer.borderColor = cyan.withAlphaComponent(0.45).cgColor
        badgeLayer.borderWidth = 0.8
        badgeLayer.cornerRadius = 8.5
        badgeLayer.frame = CGRect(x: 30, y: 0, width: 40, height: 17)
        badgeLayer.opacity = 0
        prep(badgeText)
        badgeText.fontSize = 10.5
        badgeText.font = NSFont.monospacedDigitSystemFont(ofSize: 10.5, weight: .bold)
        badgeText.foregroundColor = NSColor.white.cgColor
        badgeText.alignmentMode = .center
        badgeText.frame = CGRect(x: 0, y: 2, width: 40, height: 13)
        badgeLayer.addSublayer(badgeText)
        scaleLayer.addSublayer(badgeLayer)
    }

    private func buildAntenna() {
        prep(antenna)
        antenna.anchorPoint = CGPoint(x: 0.5, y: 0)
        antenna.frame = CGRect(x: 44, y: 96, width: 12, height: 22)

        let stem = CAShapeLayer()
        prep(stem)
        let sp = CGMutablePath()
        sp.move(to: CGPoint(x: 6, y: 1))
        sp.addLine(to: CGPoint(x: 6, y: 14))
        stem.path = sp
        stem.strokeColor = NSColor(hex: 0x64748B).cgColor
        stem.lineWidth = 2.4
        stem.lineCap = .round
        antenna.addSublayer(stem)

        prep(antennaBall)
        antennaBall.bounds = CGRect(x: 0, y: 0, width: 6.8, height: 6.8)
        antennaBall.position = CGPoint(x: 6, y: 16)
        antennaBall.cornerRadius = 3.4
        antennaBall.backgroundColor = cyanLight.cgColor
        antennaBall.shadowColor = cyan.cgColor
        antennaBall.shadowOffset = .zero
        antennaBall.shadowRadius = 4
        antennaBall.shadowOpacity = 0.9
        antenna.addSublayer(antennaBall)
    }

    private func buildVisor() {
        prep(visorGroup)
        visorGroup.frame = CGRect(x: 0, y: 0, width: MascotView.baseSize.width, height: MascotView.baseSize.height)

        let base = CAShapeLayer()
        prep(base)
        base.path = visorPath()
        base.fillColor = NSColor(hex: 0x05070A).cgColor
        visorGroup.addSublayer(base)

        // pantulan cyan diagonal
        let box = CGRect(x: 23, y: 61, width: 54, height: 21)
        let tint = visorTint
        prep(tint)
        tint.frame = box
        tint.colors = visorColors()
        tint.locations = [0, 0.35, 0.6, 0.75, 1]
        tint.startPoint = CGPoint(x: 0, y: 1)
        tint.endPoint = CGPoint(x: 1, y: 0)
        let tintMask = CAShapeLayer()
        prep(tintMask)
        tintMask.frame = tint.bounds
        tintMask.path = visorPath(offset: box.origin)
        tint.mask = tintMask
        visorGroup.addSublayer(tint)

        // kilau yang menyapu visor sesekali
        prep(lensShine)
        lensShine.frame = box
        lensShine.colors = [NSColor.white.withAlphaComponent(0).cgColor,
                            cyanLight.withAlphaComponent(0.6).cgColor,
                            NSColor.white.withAlphaComponent(0).cgColor]
        lensShine.locations = [NSNumber(value: -0.3), NSNumber(value: -0.2), NSNumber(value: -0.1)]
        lensShine.startPoint = CGPoint(x: 0, y: 0.8)
        lensShine.endPoint = CGPoint(x: 1, y: 0.2)
        let shineMask = CAShapeLayer()
        prep(shineMask)
        shineMask.frame = lensShine.bounds
        shineMask.path = visorPath(offset: box.origin)
        lensShine.mask = shineMask
        visorGroup.addSublayer(lensShine)

        prep(glint)
        let gp = CGMutablePath()
        gp.move(to: P(30, 46)); gp.addLine(to: P(36, 46))
        glint.path = gp
        glint.strokeColor = NSColor(hex: 0xE0FBFF).cgColor
        glint.lineWidth = 1.8
        glint.lineCap = .round
        glint.opacity = 0.8
        visorGroup.addSublayer(glint)
    }

    private func visorColors() -> [CGColor] {
        [cyan.withAlphaComponent(0.55).cgColor, cyan.withAlphaComponent(0).cgColor,
         cyan.withAlphaComponent(0).cgColor, cyan.withAlphaComponent(0.25).cgColor,
         cyan.withAlphaComponent(0).cgColor]
    }

    /// Ganti warna utama robot (tepi, antena, pantulan visor, not musik, badge).
    func setColor(_ color: NSColor) {
        cyan = color
        cyanLight = color.blended(withFraction: 0.35, of: .white) ?? color
        CATransaction.begin()
        CATransaction.setAnimationDuration(0.4)
        if !progressOn { bodyRim.strokeColor = cyan.cgColor }
        antennaBall.backgroundColor = cyanLight.cgColor
        antennaBall.shadowColor = cyan.cgColor
        visorTint.colors = visorColors()
        lensShine.colors = [NSColor.white.withAlphaComponent(0).cgColor,
                            cyanLight.withAlphaComponent(0.6).cgColor,
                            NSColor.white.withAlphaComponent(0).cgColor]
        note1.foregroundColor = cyan.cgColor
        note2.foregroundColor = cyan.cgColor
        badgeLayer.borderColor = cyan.withAlphaComponent(0.45).cgColor
        CATransaction.commit()
        squish()
    }

    /// Kilau menyapu visor.
    private func sweepShine(repeating: Bool) {
        let a = CAKeyframeAnimation(keyPath: "locations")
        let off: [Any] = [-0.3, -0.2, -0.1]
        let on: [Any] = [1.1, 1.2, 1.3]
        if repeating {
            a.values = [off, off, on, on]
            a.keyTimes = [0, 0.80, 0.92, 1]
            a.duration = 5.5
            a.repeatCount = .infinity
            lensShine.add(a, forKey: "idleShine")
        } else {
            a.values = [off, on]
            a.keyTimes = [0, 1]
            a.duration = 0.6
            a.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            lensShine.add(a, forKey: "hoverShine")
        }
    }

    private func mouthPath(happy: Bool) -> CGPath {
        let p = CGMutablePath()
        if happy {
            p.move(to: P(40, 72))
            p.addQuadCurve(to: P(60, 72), control: P(50, 81))
        } else {
            p.move(to: P(42, 74))
            p.addQuadCurve(to: P(59, 71.5), control: P(50, 78.5))
        }
        return p
    }

    // MARK: - Animasi idle (dijalankan render server, bukan CPU)

    private func startIdle() {
        let ease = CAMediaTimingFunction(name: .easeInEaseOut)

        let bob = CABasicAnimation(keyPath: "transform.translation.y")
        bob.fromValue = 0
        bob.toValue = 4
        bob.duration = 1.7
        bob.autoreverses = true
        bob.repeatCount = .infinity
        bob.timingFunction = ease
        bobLayer.add(bob, forKey: "bob")

        let shScale = CABasicAnimation(keyPath: "transform.scale")
        shScale.fromValue = 1.0
        shScale.toValue = 0.86
        let shFade = CABasicAnimation(keyPath: "opacity")
        shFade.fromValue = 0.25
        shFade.toValue = 0.14
        let shGroup = CAAnimationGroup()
        shGroup.animations = [shScale, shFade]
        shGroup.duration = 1.7
        shGroup.autoreverses = true
        shGroup.repeatCount = .infinity
        shGroup.timingFunction = ease
        shadowLayer.add(shGroup, forKey: "bob")

        sweepShine(repeating: true)

        let sway = CABasicAnimation(keyPath: "transform.rotation.z")
        sway.fromValue = -0.07
        sway.toValue = 0.07
        sway.duration = 2.3
        sway.autoreverses = true
        sway.repeatCount = .infinity
        sway.timingFunction = ease
        antenna.add(sway, forKey: "sway")

        // antena & garis tepi "menyala" pelan
        let glow = CABasicAnimation(keyPath: "shadowOpacity")
        glow.fromValue = 0.35
        glow.toValue = 1.0
        glow.duration = 1.4
        glow.autoreverses = true
        glow.repeatCount = .infinity
        glow.timingFunction = ease
        antennaBall.add(glow, forKey: "glow")

        let rim = CABasicAnimation(keyPath: "opacity")
        rim.fromValue = 0.35
        rim.toValue = 0.75
        rim.duration = 1.4
        rim.autoreverses = true
        rim.repeatCount = .infinity
        rim.timingFunction = ease
        bodyRim.add(rim, forKey: "glow")
    }

    // MARK: - Reaksi

    func squish() {
        let a = CAKeyframeAnimation(keyPath: "transform")
        let pairs: [(CGFloat, CGFloat)] = [(1, 1), (1.14, 0.86), (0.94, 1.08), (1.03, 0.98), (1, 1)]
        a.values = pairs.map { NSValue(caTransform3D: CATransform3DMakeScale($0.0, $0.1, 1)) }
        a.keyTimes = [0, 0.18, 0.45, 0.72, 1]
        a.duration = 0.5
        a.timingFunction = CAMediaTimingFunction(name: .easeOut)
        squishLayer.add(a, forKey: "squish")
    }

    func celebrate() {
        let j = CAKeyframeAnimation(keyPath: "transform.translation.y")
        j.values = [0, 24, 0, 9, 0]
        j.keyTimes = [0, 0.3, 0.55, 0.75, 1]
        j.timingFunctions = [
            CAMediaTimingFunction(name: .easeOut), CAMediaTimingFunction(name: .easeIn),
            CAMediaTimingFunction(name: .easeOut), CAMediaTimingFunction(name: .easeIn)
        ]
        j.duration = 0.9
        jumpLayer.add(j, forKey: "jump")
        after(0.48) { [weak self] in self?.squish() }

        setMouth(happy: true)
        after(2.2) { [weak self] in
            guard let self else { return }
            self.setMouth(happy: self.isOpen)
        }
    }

    func setOpen(_ open: Bool, toRight: Bool) {
        isOpen = open
        CATransaction.begin()
        CATransaction.setAnimationDuration(0.35)
        CATransaction.setAnimationTimingFunction(CAMediaTimingFunction(name: .easeInEaseOut))
        visorGroup.transform = open
            ? CATransform3DMakeTranslation(toRight ? 1.6 : -1.6, 1.2, 0)
            : CATransform3DIdentity
        CATransaction.commit()
        setMouth(happy: open)
    }

    private func setMouth(happy: Bool) {
        let newPath = mouthPath(happy: happy)
        let anim = CABasicAnimation(keyPath: "path")
        anim.fromValue = mouth.presentation()?.path ?? mouth.path
        anim.toValue = newPath
        anim.duration = 0.28
        anim.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        mouth.path = newPath
        CATransaction.commit()
        mouth.add(anim, forKey: "mouth")
    }

    private var progressOn = false

    /// Garis tepi robot jadi cincin progres Pomodoro (merah = fokus, biru = istirahat).
    func setProgress(_ p: Double?, color: NSColor) {
        if let p {
            if !progressOn {
                progressOn = true
                bodyRim.removeAnimation(forKey: "glow")
            }
            CATransaction.begin()
            CATransaction.setAnimationDuration(0.35)
            bodyRim.strokeColor = color.cgColor
            bodyRim.lineWidth = 2.6
            bodyRim.opacity = 1
            bodyRim.strokeEnd = CGFloat(min(max(p, 0.001), 1))
            bodyRim.shadowColor = color.cgColor
            bodyRim.shadowRadius = 4
            bodyRim.shadowOpacity = 0.8
            bodyRim.shadowOffset = .zero
            CATransaction.commit()
        } else if progressOn {
            progressOn = false
            CATransaction.begin()
            CATransaction.setAnimationDuration(0.35)
            bodyRim.strokeColor = cyan.cgColor
            bodyRim.lineWidth = 1.3
            bodyRim.strokeEnd = 1
            bodyRim.shadowOpacity = 0
            CATransaction.commit()
            let rim = CABasicAnimation(keyPath: "opacity")
            rim.fromValue = 0.35
            rim.toValue = 0.75
            rim.duration = 1.4
            rim.autoreverses = true
            rim.repeatCount = .infinity
            rim.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            bodyRim.add(rim, forKey: "glow")
        }
    }

    func setMusic(_ on: Bool) {
        guard on != musicOn else { return }
        musicOn = on
        if on {
            let now = CACurrentMediaTime()
            for (i, n) in [note1, note2].enumerated() {
                let base = CGPoint(x: i == 0 ? 84 : 90, y: 90)
                let move = CAKeyframeAnimation(keyPath: "position")
                move.values = [
                    NSValue(point: base),
                    NSValue(point: CGPoint(x: base.x + 3, y: base.y + 7)),
                    NSValue(point: CGPoint(x: base.x - 1, y: base.y + 14)),
                    NSValue(point: CGPoint(x: base.x + 2, y: base.y + 21))
                ]
                let fade = CAKeyframeAnimation(keyPath: "opacity")
                fade.values = [0, 1, 1, 0]
                fade.keyTimes = [0, 0.2, 0.7, 1]
                let g = CAAnimationGroup()
                g.animations = [move, fade]
                g.duration = 2.0
                g.repeatCount = .infinity
                g.beginTime = now + Double(i) * 1.0
                g.fillMode = .backwards
                n.add(g, forKey: "float")
            }
        } else {
            note1.removeAnimation(forKey: "float")
            note2.removeAnimation(forKey: "float")
        }
    }

    /// Badge kecil di bawah karakter (timer Pomodoro, pesan singkat).
    func setBadge(_ text: String?, tint: NSColor? = nil) {
        pendingBadge = text
        pendingTint = tint
        if Date() < transientBadgeUntil { return }
        applyBadge(text, tint: tint)
    }

    func flashBadge(_ text: String, seconds: TimeInterval = 3, tint: NSColor? = nil) {
        transientBadgeUntil = Date().addingTimeInterval(seconds)
        applyBadge(text, tint: tint)
        after(seconds + 0.05) { [weak self] in
            guard let self, Date() >= self.transientBadgeUntil else { return }
            self.applyBadge(self.pendingBadge, tint: self.pendingTint)
        }
    }

    private var pendingBadge: String?
    private var pendingTint: NSColor?

    private func applyBadge(_ text: String?, tint: NSColor?) {
        guard let text else {
            if badgeVisible {
                badgeVisible = false
                let fade = CABasicAnimation(keyPath: "opacity")
                fade.fromValue = badgeLayer.presentation()?.opacity ?? 1
                fade.toValue = 0
                fade.duration = 0.2
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                badgeLayer.opacity = 0
                CATransaction.commit()
                badgeLayer.add(fade, forKey: "fade")
            }
            return
        }
        let font = NSFont.monospacedDigitSystemFont(ofSize: 10.5, weight: .bold)
        let w = ceil((text as NSString).size(withAttributes: [.font: font]).width) + 14
        let width = min(max(w, 34), MascotView.baseSize.width)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        badgeText.string = text
        badgeLayer.backgroundColor = (tint ?? NSColor(hex: 0x0F172A, alpha: 0.92)).cgColor
        badgeLayer.frame = CGRect(x: (MascotView.baseSize.width - width) / 2, y: 0, width: width, height: 17)
        badgeText.frame = CGRect(x: 0, y: 2, width: width, height: 13)
        CATransaction.commit()
        if !badgeVisible {
            badgeVisible = true
            let pop = CASpringAnimation(keyPath: "transform.scale")
            pop.fromValue = 0.6
            pop.toValue = 1
            pop.damping = 12
            pop.stiffness = 300
            pop.duration = pop.settlingDuration
            let fade = CABasicAnimation(keyPath: "opacity")
            fade.fromValue = 0
            fade.toValue = 1
            fade.duration = 0.18
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            badgeLayer.opacity = 1
            CATransaction.commit()
            badgeLayer.add(pop, forKey: "pop")
            badgeLayer.add(fade, forKey: "fade")
        }
    }

    private func setHover(_ on: Bool) {
        guard on != isHovering else { return }
        isHovering = on
        let target: CGFloat = on ? 1.07 : 1.0
        let spring = CASpringAnimation(keyPath: "transform.scale")
        spring.fromValue = hoverLayer.presentation()?.value(forKeyPath: "transform.scale") ?? (on ? 1.0 : 1.07)
        spring.toValue = target
        spring.damping = 11
        spring.stiffness = 240
        spring.mass = 1
        spring.duration = spring.settlingDuration
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        hoverLayer.setValue(target, forKeyPath: "transform.scale")
        CATransaction.commit()
        hoverLayer.add(spring, forKey: "hover")

        CATransaction.begin()
        CATransaction.setAnimationDuration(0.25)
        glint.opacity = on ? 1.0 : 0.8
        CATransaction.commit()
        if on { sweepShine(repeating: false) }
    }

    // MARK: - Mouse

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let t = tracking { removeTrackingArea(t) }
        let t = NSTrackingArea(rect: bounds,
                               options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect],
                               owner: self, userInfo: nil)
        addTrackingArea(t)
        tracking = t
    }

    override func mouseEntered(with event: NSEvent) { setHover(true) }
    override func mouseExited(with event: NSEvent) { setHover(false) }

    override func mouseDown(with event: NSEvent) {
        dragStartMouse = NSEvent.mouseLocation
        dragStartOrigin = window?.frame.origin ?? .zero
        didDrag = false
    }

    override func mouseDragged(with event: NSEvent) {
        let p = NSEvent.mouseLocation
        let dx = p.x - dragStartMouse.x
        let dy = p.y - dragStartMouse.y
        if !didDrag && hypot(dx, dy) < 3 { return }
        didDrag = true
        window?.setFrameOrigin(NSPoint(x: dragStartOrigin.x + dx, y: dragStartOrigin.y + dy))
        onDrag?()
    }

    override func mouseUp(with event: NSEvent) {
        if didDrag {
            onDragEnd?()
        } else {
            squish()
            onClick?()
        }
        didDrag = false
    }

    override func rightMouseDown(with event: NSEvent) {
        onRightClick?(event)
    }
}
