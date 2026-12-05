import CryptoKit
import Foundation
#if !DRYRUN
import IOKit
#endif

// Playerul helperului de trackpad. Tine cheia dispozitivului si e singurul loc in care cifrele
// probei exista in clar: helperul (Node) ii da doar cadre criptate si nu vede niciodata tiparul.
//
//   porneste cu:  trackpad-player <fisierul cheii>
//   scrie:        {"ready":true,"publicKey":…,"store":"enclave"|"file"}
//   stdin:        {"op":"hello","nonce":…,"key":…}   →  {"proof":…} sau {"error":…}
//                 {"op":"frame","event":"probe","n":…,"data":…}
//                                                    →  {"event":"play","step":…,"of":…} sau {"event":"end"}
//                 {"op":"frame","event":"device:state","n":…,"data":…}
//                                                    →  {"state":{"paired":…,"code":…}}
//
// Pasii canalului sunt descrisi in shared/device-channel.js. Constantele de mai jos trebuie sa
// ramana la fel ca acolo.
// Tiparul unei cifre nu iese din proces: nici pe stdout, nici ca moment al unui raspuns
// (evenimentul "play" e scris inainte de redare, iar dupa redare nu se scrie nimic).
//
// Cheia privata sta in Secure Enclave cand Mac-ul are unul: fisierul cheii e atunci doar un
// invelis pe care il poate folosi numai acest Mac. Altfel e o cheie obisnuita, in fisier (0600).
//
// Vibratia e o sinusoida, 150 Hz la 80%: valorile care s-au simtit bine la teste.
// Foloseste functii private din MultitouchSupport: merge doar pe MacBook cu trackpad Force Touch.
// Reglaje prin mediu: HZ, LEVEL (0-100).
// Compilat cu -D DRYRUN (doar in teste) nu atinge trackpadul si scrie tiparul pe stderr.

let label = "esti-uman/device/v2"
let proofText = "proof"
let probeEvent = "probe"
let stateEvent = "device:state"
let nonceBytes = 32
let publicKeyBytes = 65

func fail(_ message: String) {
    FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
}

func die(_ message: String) -> Never {
    fail(message)
    exit(1)
}

/// O linie JSON pe stdout, pentru helper.
func say(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object),
          let line = String(data: data, encoding: .utf8)
    else { return }
    print(line)
    fflush(stdout)
}

func base64url(_ data: Data) -> String {
    data.base64EncodedString()
        .replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "=", with: "")
}

func fromBase64url(_ text: String) -> Data? {
    var plain = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    while plain.count % 4 != 0 { plain += "=" }
    return Data(base64Encoded: plain)
}

// ── Cheia dispozitivului ────────────────────────────────────────────────────

struct StoredKey: Codable {
    let store: String
    let key: String
}

enum DeviceKey {
    case enclave(SecureEnclave.P256.KeyAgreement.PrivateKey)
    case file(P256.KeyAgreement.PrivateKey)

    var store: String {
        switch self {
        case .enclave: return "enclave"
        case .file: return "file"
        }
    }

    var publicKey: Data {
        switch self {
        case .enclave(let key): return key.publicKey.x963Representation
        case .file(let key): return key.publicKey.x963Representation
        }
    }

    /// Ce se scrie pe disc: invelisul din Secure Enclave sau cheia insasi.
    var saved: Data {
        switch self {
        case .enclave(let key): return key.dataRepresentation
        case .file(let key): return key.rawRepresentation
        }
    }

    func agree(with peer: P256.KeyAgreement.PublicKey) throws -> SharedSecret {
        switch self {
        case .enclave(let key): return try key.sharedSecretFromKeyAgreement(with: peer)
        case .file(let key): return try key.sharedSecretFromKeyAgreement(with: peer)
        }
    }
}

func readKey(_ path: String) -> DeviceKey? {
    guard let data = FileManager.default.contents(atPath: path),
          let stored = try? JSONDecoder().decode(StoredKey.self, from: data),
          let bytes = Data(base64Encoded: stored.key)
    else { return nil }
    if stored.store == "enclave", let key = try? SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: bytes) {
        return .enclave(key)
    }
    if stored.store == "file", let key = try? P256.KeyAgreement.PrivateKey(rawRepresentation: bytes) {
        return .file(key)
    }
    return nil
}

func makeKey() -> DeviceKey {
    #if !DRYRUN
    if SecureEnclave.isAvailable, let key = try? SecureEnclave.P256.KeyAgreement.PrivateKey() {
        return .enclave(key)
    }
    #endif
    return .file(P256.KeyAgreement.PrivateKey())
}

/// Cheia din fisier sau, daca lipseste ori nu mai poate fi citita, una noua (dispozitiv nou).
func loadKey(_ path: String) -> DeviceKey {
    if let key = readKey(path) { return key }
    let key = makeKey()
    let stored = StoredKey(store: key.store, key: key.saved.base64EncodedString())
    guard let data = try? JSONEncoder().encode(stored),
          FileManager.default.createFile(atPath: path, contents: data, attributes: [.posixPermissions: 0o600])
    else { die("nu pot scrie cheia dispozitivului in \(path)") }
    return key
}

guard CommandLine.arguments.count == 2 else { die("folosire: trackpad-player <fisierul cheii>") }
let deviceKey = loadKey(CommandLine.arguments[1])

// ── Canalul criptat ─────────────────────────────────────────────────────────

struct ChannelError: Error {
    let message: String
}

var frameKey: SymmetricKey? = nil // cheia conexiunii curente
var lastFrame: UInt64 = 0

/// Salutul serverului: chei noi pentru conexiune si dovada ca avem cheia privata.
func hello(nonce: Data, serverKey: Data) throws -> Data {
    guard nonce.count == nonceBytes, serverKey.count == publicKeyBytes else {
        throw ChannelError(message: "salut gresit")
    }
    let peer = try P256.KeyAgreement.PublicKey(x963Representation: serverKey)
    let shared = try deviceKey.agree(with: peer)
    let info = Data(label.utf8) + serverKey + deviceKey.publicKey
    let okm = shared
        .hkdfDerivedSymmetricKey(using: SHA256.self, salt: nonce, sharedInfo: info, outputByteCount: 64)
        .withUnsafeBytes { Data($0) }
    let proof = HMAC<SHA256>.authenticationCode(for: Data(proofText.utf8), using: SymmetricKey(data: okm.prefix(32)))
    frameKey = SymmetricKey(data: okm.suffix(32))
    lastFrame = 0
    return Data(proof)
}

/// Mesajul dintr-un cadru primit ca `event`. Arunca la cadre straine, stricate, reluate
/// sau facute pentru alt eveniment.
func open(event: String, n: UInt64, data: Data) throws -> [String: Any] {
    guard let key = frameKey else { throw ChannelError(message: "cadru inainte de salut") }
    guard n > lastFrame, data.count > 16 else { throw ChannelError(message: "cadru reluat sau prea scurt") }
    var iv = Data(count: 4)
    withUnsafeBytes(of: n.bigEndian) { iv.append(contentsOf: $0) }
    let box = try AES.GCM.SealedBox(
        nonce: AES.GCM.Nonce(data: iv),
        ciphertext: Data(data.dropLast(16)),
        tag: Data(data.suffix(16))
    )
    let plain = [UInt8](try AES.GCM.open(box, using: key, authenticating: Data(event.utf8)))
    lastFrame = n
    // lungimea pe 2 octeti, JSON-ul, apoi umplutura
    guard plain.count >= 2 else { throw ChannelError(message: "cadru gol") }
    let length = Int(plain[0]) << 8 | Int(plain[1])
    guard length <= plain.count - 2,
          let message = try JSONSerialization.jsonObject(with: Data(plain[2 ..< 2 + length])) as? [String: Any]
    else { throw ChannelError(message: "cadru fara mesaj") }
    return message
}

// ── Trackpadul ──────────────────────────────────────────────────────────────

#if DRYRUN

/// In teste: tiparul ajunge pe stderr in loc sa fie redat.
func play(_ pattern: [Double]) {
    let json = (try? JSONSerialization.data(withJSONObject: pattern)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
    fail("dryrun \(json)")
}

var rejected = 0

#else

typealias Actuator = UnsafeMutableRawPointer
typealias CreateFn = @convention(c) (UInt64) -> Actuator?
typealias OpenCloseFn = @convention(c) (Actuator) -> Int32
typealias ActuationCreateFn = @convention(c) (CFDictionary, Int32) -> UnsafeMutableRawPointer?
typealias ActuationPlayFn = @convention(c) (UnsafeMutableRawPointer, Actuator, UInt32, Float, Float) -> Int32

guard let lib = dlopen("/System/Library/PrivateFrameworks/MultitouchSupport.framework/MultitouchSupport", RTLD_NOW) else {
    die("nu pot incarca MultitouchSupport")
}

func load<T>(_ name: String) -> T {
    guard let symbol = dlsym(lib, name) else { die("lipseste functia \(name)") }
    return unsafeBitCast(symbol, to: T.self)
}

let mtCreate: CreateFn = load("MTActuatorCreateFromDeviceID")
let mtOpen: OpenCloseFn = load("MTActuatorOpen")
let mtClose: OpenCloseFn = load("MTActuatorClose")
let actuationCreate: ActuationCreateFn = load("MTActuationCreateFromDictionary")
let actuationPlay: ActuationPlayFn = load("MTActuationActuate")

/// Primul trackpad cu motor haptic, din registrul I/O.
func actuatorDeviceID() -> UInt64? {
    var iterator: io_iterator_t = 0
    guard IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("AppleMultitouchDevice"), &iterator) == KERN_SUCCESS else {
        return nil
    }
    defer { IOObjectRelease(iterator) }
    while true {
        let service = IOIteratorNext(iterator)
        if service == 0 { return nil }
        defer { IOObjectRelease(service) }
        var unmanaged: Unmanaged<CFMutableDictionary>?
        guard IORegistryEntryCreateCFProperties(service, &unmanaged, kCFAllocatorDefault, 0) == KERN_SUCCESS,
              let props = unmanaged?.takeRetainedValue() as? [String: Any],
              (props["ActuationSupported"] as? Bool) == true,
              let id = (props["Multitouch ID"] as? NSNumber)?.uint64Value
        else { continue }
        return id
    }
}

func setting(_ name: String, _ fallback: Double) -> Double {
    ProcessInfo.processInfo.environment[name].flatMap(Double.init) ?? fallback
}

let hz = min(400, max(50, setting("HZ", 150)))
let level = Float(min(100, max(0, setting("LEVEL", 80))) / 100)

guard let deviceID = actuatorDeviceID() else { die("niciun trackpad cu motor haptic") }
guard let actuator = mtCreate(deviceID) else { die("nu pot crea actuatorul") }
let opened = mtOpen(actuator)
guard opened == 0 else { die(String(format: "nu pot deschide actuatorul: 0x%08x", opened)) }

// Asteptam pana la momente absolute, ca intarzierile sa nu se adune de la o bucata la alta.
var deadline = DispatchTime.now().uptimeNanoseconds

func waitMs(_ ms: Double) {
    deadline += UInt64(max(0, ms) * 1_000_000)
    let now = DispatchTime.now().uptimeNanoseconds
    if deadline > now { usleep(UInt32((deadline - now) / 1000)) }
}

// Motorul primeste cel mult ~10 ms odata: o vibratie lunga e un sir de bucati cap la cap,
// fiecare cu un numar intreg de perioade.
let cycleMs = 1000.0 / hz
let segmentMs = Double(max(1, Int(10.0 / cycleMs))) * cycleMs
let shape: [String: Any] = [
    "BaseWaveform": ["Type": "Gaussian", "Amplitude": 0.0, "DurationMS": segmentMs],
    "Tones": [["Type": "Sine", "Amplitude": 1.0, "DurationMS": segmentMs, "DelayMS": 0.0, "FrequencykHz": hz / 1000]],
]
var rejected = 0

func segment() {
    guard let actuation = actuationCreate(shape as CFDictionary, 0) else {
        rejected += 1
        return
    }
    if actuationPlay(actuation, actuator, 0, level, 0) != 0 { rejected += 1 }
    Unmanaged<AnyObject>.fromOpaque(actuation).release()
}

func vibrate(_ ms: Double) {
    var elapsed = 0.0
    while elapsed < ms {
        segment()
        waitMs(segmentMs)
        elapsed += segmentMs
    }
}

func play(_ pattern: [Double]) {
    deadline = DispatchTime.now().uptimeNanoseconds
    for (index, ms) in pattern.enumerated() {
        if index % 2 == 0 { vibrate(ms) } else { waitMs(ms) }
    }
}

#endif

/// Tipar valid: cel mult 64 de bucati, fiecare intre 0 si 10 s, cel mult 20 s in total.
func validPattern(_ value: Any?) -> [Double]? {
    guard let pattern = value as? [Double],
          !pattern.isEmpty, pattern.count <= 64,
          pattern.allSatisfy({ $0 >= 0 && $0 <= 10_000 }),
          pattern.reduce(0, +) <= 20_000
    else { return nil }
    return pattern
}

/// Mesajul unei probe, deja decriptat. Doar proba haptica are ceva de redat.
func handle(_ message: [String: Any]) {
    guard message["probe"] as? String == "haptic" else { return }
    let payload = message["payload"] as? [String: Any] ?? [:]
    switch message["type"] as? String {
    case "play":
        guard let pattern = validPattern(payload["pattern"]) else {
            fail("tipar ignorat")
            return
        }
        // helperul afla doar pasul, si il afla inainte de redare
        say(["event": "play", "step": payload["step"] as? Int ?? 0, "of": payload["of"] as? Int ?? 0])
        play(pattern)
    case "end":
        say(["event": "end"])
    default:
        break
    }
}

/// Starea de la server: helperul primeste doar daca e legat si codul de legare.
func tellState(_ message: [String: Any]) {
    var state: [String: Any] = ["paired": message["paired"] as? Bool ?? false]
    // codul e scurt, din litere mari si cifre: nimic altceva nu trece spre helper
    if let code = message["code"] as? String, (1 ... 8).contains(code.count),
       code.allSatisfy({ $0.isASCII && ($0.isUppercase || $0.isNumber) }) {
        state["code"] = code
    }
    say(["state": state])
}

// Helperul se conecteaza la server abia dupa linia asta.
say(["ready": true, "publicKey": base64url(deviceKey.publicKey), "store": deviceKey.store])

while let line = readLine() {
    // raportat la comanda urmatoare, nu imediat dupa redare: momentul ar spune cat a durat cifra
    if rejected > 0 {
        fail("motorul a respins o parte din vibratia dinainte")
        rejected = 0
    }
    guard let data = line.data(using: .utf8),
          let command = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    else {
        fail("linie ignorata")
        continue
    }
    switch command["op"] as? String {
    case "hello":
        guard let nonce = (command["nonce"] as? String).flatMap(fromBase64url),
              let serverKey = (command["key"] as? String).flatMap(fromBase64url),
              let proof = try? hello(nonce: nonce, serverKey: serverKey)
        else {
            say(["error": "bad_challenge"])
            continue
        }
        say(["proof": base64url(proof)])
    case "frame":
        guard let event = command["event"] as? String, event == probeEvent || event == stateEvent,
              let n = (command["n"] as? NSNumber)?.uint64Value,
              let data = (command["data"] as? String).flatMap(fromBase64url),
              let message = try? open(event: event, n: n, data: data)
        else {
            fail("cadru ignorat")
            continue
        }
        // cadrul s-a deschis ca `event`, deci serverul l-a facut pentru el
        if event == stateEvent { tellState(message) } else { handle(message) }
    default:
        fail("comanda necunoscuta")
    }
}

#if !DRYRUN
_ = mtClose(actuator)
#endif
