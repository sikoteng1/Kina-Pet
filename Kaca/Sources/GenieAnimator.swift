import AppKit
import QuartzCore

/// Efek "genie" seperti minimize di macOS: panel tersedot ke robot (tutup)
/// dan keluar dari robot (buka). Snapshot panel dipotong jadi irisan vertikal,
/// tiap irisan diubah jadi trapesium (homografi) lalu dianimasikan oleh Core Animation.
@MainActor
final class GenieAnimator {
    enum Direction { case open, close }

    private var overlay: NSWindow?
    private var finishTask: Task<Void, Never>?

    var isRunning: Bool { overlay != nil }

    /// - Parameters:
    ///   - image: snapshot isi panel (seukuran `rect`)
    ///   - rect: frame panel di layar
    ///   - target: area kecil di robot (koordinat layar)
    ///   - panelOnRight: true jika panel berada di kanan robot
    func run(image: CGImage, rect: NSRect, target: NSRect, panelOnRight: Bool,
             direction: Direction, duration: Double, scale: CGFloat,
             completion: @escaping @MainActor () -> Void) {
        cancel()

        let frame = rect.union(target).insetBy(dx: -24, dy: -24)
        let win = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
        win.isOpaque = false
        win.backgroundColor = .clear
        win.hasShadow = false
        win.ignoresMouseEvents = true
        win.level = .floating
        win.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient, .ignoresCycle]
        win.isReleasedWhenClosed = false
        win.animationBehavior = .none

        let host = NSView(frame: NSRect(origin: .zero, size: frame.size))
        let root = CALayer()
        root.frame = host.bounds
        root.masksToBounds = false
        host.layer = root
        host.wantsLayer = true
        win.contentView = host

        // koordinat lokal overlay (y ke atas)
        let local = CGRect(x: rect.minX - frame.minX, y: rect.minY - frame.minY, width: rect.width, height: rect.height)
        let tgt = CGRect(x: target.minX - frame.minX, y: target.minY - frame.minY, width: target.width, height: target.height)
        let geo = GenieGeometry(rect: local, target: tgt, panelOnRight: panelOnRight)

        let columns = 56
        let frames = 40
        let container = CALayer()
        container.frame = root.bounds
        root.addSublayer(container)

        // hitung semua keyframe dulu (tutup: p 0→1, buka: kebalikannya)
        var perColumn: [[NSValue]] = Array(repeating: [], count: columns)
        for k in 0...frames {
            let p = CGFloat(k) / CGFloat(frames)
            let quads = geo.quads(progress: p, columns: columns)
            for (i, q) in quads.enumerated() {
                let colW = local.width / CGFloat(columns)
                let t = GenieGeometry.rectToQuad(width: colW + 0.6, height: local.height,
                                                p00: q.bl, p10: q.br, p01: q.tl, p11: q.tr)
                perColumn[i].append(NSValue(caTransform3D: t))
            }
        }
        if direction == .open {
            perColumn = perColumn.map { Array($0.reversed()) }
        }

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        for i in 0..<columns {
            let colW = local.width / CGFloat(columns)
            let slice = CALayer()
            slice.anchorPoint = .zero
            slice.position = .zero
            slice.bounds = CGRect(x: 0, y: 0, width: colW + 0.6, height: local.height)
            slice.contents = image
            slice.contentsScale = scale
            slice.contentsGravity = .resize
            slice.contentsRect = CGRect(x: CGFloat(i) / CGFloat(columns), y: 0,
                                        width: (colW + 0.6) / local.width, height: 1)
            slice.allowsEdgeAntialiasing = true
            slice.actions = ["transform": NSNull(), "position": NSNull(), "bounds": NSNull(), "contents": NSNull()]
            if let last = perColumn[i].last {
                slice.transform = last.caTransform3DValue
            }
            container.addSublayer(slice)

            let anim = CAKeyframeAnimation(keyPath: "transform")
            anim.values = perColumn[i]
            anim.calculationMode = .linear
            anim.duration = duration
            anim.isRemovedOnCompletion = false
            anim.fillMode = .both
            slice.add(anim, forKey: "genie")
        }

        // sedikit memudar di ujung supaya "masuk" ke robot dengan halus
        let fade = CAKeyframeAnimation(keyPath: "opacity")
        if direction == .close {
            fade.values = [1, 1, 0]
            fade.keyTimes = [0, 0.82, 1]
            container.opacity = 0
        } else {
            fade.values = [0, 1, 1]
            fade.keyTimes = [0, 0.16, 1]
            container.opacity = 1
        }
        fade.duration = duration
        fade.isRemovedOnCompletion = false
        fade.fillMode = .both
        container.add(fade, forKey: "fade")
        CATransaction.commit()

        win.orderFrontRegardless()
        overlay = win

        finishTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(duration * 1_000_000_000))
            guard let self, !Task.isCancelled else { return }
            completion()
            // lepas overlay satu frame kemudian supaya tidak berkedip
            try? await Task.sleep(nanoseconds: 20_000_000)
            self.overlay?.orderOut(nil)
            self.overlay = nil
        }
    }

    func cancel() {
        finishTask?.cancel()
        finishTask = nil
        overlay?.orderOut(nil)
        overlay = nil
    }
}

/// Geometri corong genie (horizontal: panel di samping robot).
struct GenieGeometry {
    let rect: CGRect
    let target: CGRect
    let panelOnRight: Bool

    struct Quad {
        let tl: CGPoint
        let tr: CGPoint
        let bl: CGPoint
        let br: CGPoint
    }

    private static func clamp(_ x: CGFloat) -> CGFloat { min(max(x, 0), 1) }
    private static func ease(_ t: CGFloat) -> CGFloat { t * t * (3 - 2 * t) }

    private static func smooth(_ a: CGFloat, _ b: CGFloat, _ s: CGFloat) -> CGFloat {
        if b - a < 0.001 { return s >= a ? 1 : 0 }
        let t = clamp((s - a) / (b - a))
        return t * t * (3 - 2 * t)
    }

    /// progress 0 = panel utuh, 1 = sepenuhnya masuk ke target.
    func quads(progress p: CGFloat, columns n: Int) -> [Quad] {
        let tx = target.midX
        let tMid = target.midY
        let tTop = tMid + target.height / 2
        let tBot = tMid - target.height / 2
        let W = rect.width

        let curve = Self.ease(Self.clamp(p / 0.5))
        let slide = Self.ease(Self.clamp((p - 0.22) / 0.78))
        let sNear = max(0, panelOnRight ? rect.minX - tx : tx - rect.maxX)
        let a = sNear * (1 - curve)
        let b = sNear + (W * 0.7) * curve
        let slideDist = (sNear + W) * slide

        func edge(_ s: CGFloat) -> (x: CGFloat, top: CGFloat, bot: CGFloat) {
            let sc = max(0, s - slideDist)
            let f = Self.smooth(a, b, sc)
            let top = tTop + (rect.maxY - tTop) * f
            let bot = tBot + (rect.minY - tBot) * f
            let x = panelOnRight ? tx + sc : tx - sc
            return (x, top, bot)
        }

        var out: [Quad] = []
        out.reserveCapacity(n)
        let colW = W / CGFloat(n)
        for i in 0..<n {
            let x0 = rect.minX + colW * CGFloat(i)
            let x1 = x0 + colW + 0.6
            if panelOnRight {
                let A = edge(x0 - tx)
                let B = edge(x1 - tx)
                let xB = max(B.x, A.x + 0.05)
                out.append(Quad(tl: CGPoint(x: A.x, y: max(A.top, A.bot + 0.05)), tr: CGPoint(x: xB, y: max(B.top, B.bot + 0.05)),
                                bl: CGPoint(x: A.x, y: A.bot), br: CGPoint(x: xB, y: B.bot)))
            } else {
                let A = edge(tx - x1) // tepi kanan irisan = paling dekat robot
                let B = edge(tx - x0)
                let xB = min(B.x, A.x - 0.05)
                out.append(Quad(tl: CGPoint(x: xB, y: max(B.top, B.bot + 0.05)), tr: CGPoint(x: A.x, y: max(A.top, A.bot + 0.05)),
                                bl: CGPoint(x: xB, y: B.bot), br: CGPoint(x: A.x, y: A.bot)))
            }
        }
        return out
    }

    /// Transform yang memetakan persegi (0,0,w,h) ke segiempat sembarang.
    /// p00 = titik asal, p10 = asal+lebar, p01 = asal+tinggi, p11 = sudut seberang.
    static func rectToQuad(width W: CGFloat, height H: CGFloat,
                           p00: CGPoint, p10: CGPoint, p01: CGPoint, p11: CGPoint) -> CATransform3D {
        let X: CGFloat = 0
        let Y: CGFloat = 0
        let x1 = p00.x, y1 = p00.y
        let x2 = p10.x, y2 = p10.y
        let x3 = p01.x, y3 = p01.y
        let x4 = p11.x, y4 = p11.y

        let y21 = y2 - y1, y32 = y3 - y2, y43 = y4 - y3, y14 = y1 - y4, y31 = y3 - y1, y42 = y4 - y2

        let a: CGFloat = -H * (x2 * x3 * y14 + x2 * x4 * y31 - x1 * x4 * y32 + x1 * x3 * y42)
        let b: CGFloat = W * (x2 * x3 * y14 + x3 * x4 * y21 + x1 * x4 * y32 + x1 * x2 * y43)
        let ca: CGFloat = x2 * x3 * y14 + x2 * x4 * y31 - x1 * x4 * y32 + x1 * x3 * y42
        let cb: CGFloat = x2 * x3 * y14 + x3 * x4 * y21 + x1 * x4 * y32 + x1 * x2 * y43
        let c1: CGFloat = H * X * ca
        let c2: CGFloat = H * W * x1 * (x4 * y32 - x3 * y42 + x2 * y43)
        let c3: CGFloat = W * Y * cb
        let c = c1 - c2 - c3

        let d: CGFloat = H * (x2 * y1 * y43 - x4 * y21 * y3 - x1 * y2 * y43 - x3 * y1 * y4 + x3 * y2 * y4)
        let e: CGFloat = W * (x4 * y2 * y31 - x3 * y1 * y42 - x2 * y31 * y4 + x1 * y3 * y42)
        let fa: CGFloat = x4 * (Y * y2 * y31 + H * y1 * y32)
        let fb: CGFloat = x3 * (H + Y) * y1 * y42
        let fc: CGFloat = H * x2 * y1 * y43
        let fd: CGFloat = x2 * Y * (y1 - y3) * y4
        let fe: CGFloat = x1 * Y * y3 * (y4 - y2)
        let f1: CGFloat = W * (fa - fb + fc + fd + fe)
        let ga: CGFloat = x4 * y21 * y3 - x2 * y1 * y43
        let gb: CGFloat = x3 * (y1 - y2) * y4 + x1 * y2 * (y4 - y3)
        let f2: CGFloat = H * X * (ga + gb)
        let f = -(f1 - f2)

        let g: CGFloat = H * (x3 * y21 - x4 * y21 + (x2 - x1) * y43)
        let h: CGFloat = W * (x4 * y31 - x2 * y31 + (x1 - x3) * y42)
        let i1: CGFloat = W * Y * (x2 * y31 - x4 * y31 - x1 * y42 + x3 * y42)
        let ia: CGFloat = x4 * y21 - x3 * y21 + x1 * y43 - x2 * y43
        let ib: CGFloat = x4 * y2 - x3 * y2 + x2 * y3 - x4 * y3
        let ic: CGFloat = x3 * y4 - x2 * y4
        let i2: CGFloat = H * (X * ia + W * (ib + ic))
        var i = i1 + i2
        if abs(i) < 0.00001 { i = i >= 0 ? 0.00001 : -0.00001 }

        var t = CATransform3DIdentity
        t.m11 = a / i; t.m12 = d / i; t.m13 = 0; t.m14 = g / i
        t.m21 = b / i; t.m22 = e / i; t.m23 = 0; t.m24 = h / i
        t.m31 = 0;     t.m32 = 0;     t.m33 = 1; t.m34 = 0
        t.m41 = c / i; t.m42 = f / i; t.m43 = 0; t.m44 = 1
        return t
    }
}
