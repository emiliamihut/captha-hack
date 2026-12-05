import AppKit
import Foundation

// „Ești uman? – Helper de trackpad”: aplicatia din bara de meniu care face trackpadul acestui
// Mac sa vibreze pentru proba haptica, fara terminal. Face ce face `npm run trackpad`
// (../trackpad.js); logica e in Helper.swift.
//
// Din mediu se pot schimba doar locurile: TRACKPAD_PORT, TRACKPAD_STATE, ESTIUMAN_PLAYER.
// Raspunsurile omului vin din mediu numai in binarul de test (-D TESTHOOKS), niciodata in
// aplicatia impachetata: ESTIUMAN_HEADLESS=1 (fara ferestre), ESTIUMAN_APPROVE (paginile
// carora "omul" le da voie, cu virgula intre ele), DEVICE_KEY (cheia de inscriere),
// ESTIUMAN_AUTOANSWER=1 (ferestrele apar, apoi isi apasa singure butonul de acord).

let env = ProcessInfo.processInfo.environment
let port = UInt16(env["TRACKPAD_PORT"] ?? "") ?? 3217 // HELPER_PORT din shared/local-helper.js
let stateDir = env["TRACKPAD_STATE"].map { URL(fileURLWithPath: $0) }
    ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("EstiUmanHelper")
let playerURL = env["ESTIUMAN_PLAYER"].map { URL(fileURLWithPath: $0) }
    ?? Bundle.main.executableURL!.deletingLastPathComponent().appendingPathComponent("trackpad-player")

let helper = Helper(stateDir: stateDir)

#if TESTHOOKS
let autoAnswer = env["ESTIUMAN_AUTOANSWER"] == "1"
if env["ESTIUMAN_HEADLESS"] == "1" {
    let approved = Set((env["ESTIUMAN_APPROVE"] ?? "").split(separator: ",").map(String.init))
    helper.askApproval = { origin, answer in answer(approved.contains(origin)) }
    helper.askEnrollKey = { _, wrong, answer in answer(wrong ? nil : env["DEVICE_KEY"]) }
    helper.onFatal = { message in
        FileHandle.standardError.write(Data((message + "\n").utf8))
        exit(1)
    }
    signal(SIGTERM) { _ in exit(0) }
    helper.start(player: playerURL, port: port)
    RunLoop.main.run()
    exit(0)
}
#endif

/// Ferestrele se deschid din bucla principala, nu din coada principala: o fereastra deschisa
/// dintr-un bloc al cozii ar tine coada pe loc (conexiunea, pagina, ceasurile) cat e pe ecran.
private func later(_ work: @escaping () -> Void) {
    RunLoop.main.perform(inModes: [.common], block: work)
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let status = NSMenuItem(title: "Pornește…", action: nil, keyEquivalent: "")
    private let page = NSMenuItem(title: "Deschide pagina de verificare", action: #selector(openPage), keyEquivalent: "")
    private let forget = NSMenuItem(title: "Uită serverul acesta", action: #selector(forgetServer), keyEquivalent: "")

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let image = NSImage(systemSymbolName: "hand.tap", accessibilityDescription: "Ești uman? – Helper de trackpad") {
            item.button?.image = image
        } else {
            item.button?.title = "EU?"
        }
        let menu = NSMenu()
        menu.autoenablesItems = false
        let title = NSMenuItem(title: "Ești uman? – Helper de trackpad", action: nil, keyEquivalent: "")
        title.isEnabled = false
        status.isEnabled = false
        menu.addItem(title)
        menu.addItem(status)
        menu.addItem(.separator())
        for entry in [page, forget] {
            entry.target = self
            menu.addItem(entry)
        }
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Închide helperul", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        item.menu = menu

        helper.onStatus = { [weak self] text in
            self?.status.title = text
            self?.refresh()
        }
        helper.onFatal = { [weak self] message in
            later {
                self?.alert("Helperul de trackpad nu poate porni", message, buttons: ["Închide"])
                NSApp.terminate(nil)
            }
        }
        helper.askApproval = { [weak self] origin, answer in
            later {
                // "Refuza" e butonul implicit: un Enter apasat din greseala nu da voie nimanui
                let allowed = self?.alert(
                    "Permiți paginii să folosească trackpadul?",
                    "\(origin) vrea să trimită vibrații pe trackpadul acestui Mac, pentru verificarea „Ești uman?”.\n\nPermite doar dacă tu ai deschis pagina aceea.",
                    buttons: ["Refuză", "Permite"],
                    accept: 1
                ) == .alertSecondButtonReturn
                answer(allowed)
            }
        }
        helper.askEnrollKey = { [weak self] server, wrong, answer in
            later {
                let field = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
                field.placeholderString = "cheia de înscriere"
                #if TESTHOOKS
                if autoAnswer && !wrong { field.stringValue = env["DEVICE_KEY"] ?? "" }
                #endif
                let choice = self?.alert(
                    wrong ? "Cheia de înscriere nu a fost bună" : "Înscrie acest Mac la server",
                    "\(server) nu cunoaște încă acest Mac. Lipește cheia de înscriere primită de la cine ține serverul. Se cere o singură dată.",
                    buttons: ["Înscrie", "Renunță"],
                    accessory: field
                )
                answer(choice == .alertFirstButtonReturn ? field.stringValue : nil)
            }
        }
        helper.start(player: playerURL, port: port)
        refresh()

        if helper.server == nil {
            later { [weak self] in
                self?.alert(
                    "Helperul de trackpad e pornit",
                    "Îl găsești în bara de meniu, sus în dreapta.\n\nÎntoarce-te la pagina de verificare și apasă „Folosește trackpadul”.",
                    buttons: ["Am înțeles"]
                )
            }
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        helper.stop()
    }

    private func refresh() {
        page.isEnabled = helper.server != nil
        forget.isEnabled = helper.server != nil
        forget.title = helper.server?.host.map { "Uită serverul \($0)" } ?? "Uită serverul acesta"
    }

    /// `accept`: al catelea buton inseamna "da" (apasat singur doar in testele cu ferestre).
    @discardableResult
    private func alert(_ title: String, _ text: String, buttons: [String], accept: Int = 0, accessory: NSView? = nil) -> NSApplication.ModalResponse {
        let box = NSAlert()
        box.messageText = title
        box.informativeText = text
        for name in buttons { box.addButton(withTitle: name) }
        box.accessoryView = accessory
        NSApp.activate(ignoringOtherApps: true) // aplicatia nu are fereastra: altfel intrebarea ramane in spate
        if let accessory { box.window.initialFirstResponder = accessory }
        #if TESTHOOKS
        if autoAnswer {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { box.buttons[accept].performClick(nil) }
        }
        #endif
        return box.runModal()
    }

    @objc private func openPage() {
        if let server = helper.server { NSWorkspace.shared.open(server) }
    }

    @objc private func forgetServer() {
        helper.forget()
        refresh()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory) // doar in bara de meniu, fara iconita in Dock
app.run()
