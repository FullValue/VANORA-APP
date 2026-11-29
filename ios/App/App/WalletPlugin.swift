import UIKit
import PassKit
import Capacitor

// Vue principale de l'app : celle de Capacitor, avec le module Wallet de VANORA en plus
class VanoraBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(WalletPlugin())
    }
}

// Ajoute la carte de fidélité à Apple Wallet avec l'écran officiel d'Apple
@objc(WalletPlugin)
public class WalletPlugin: CAPPlugin, CAPBridgedPlugin, PKAddPassesViewControllerDelegate {
    public let identifier = "WalletPlugin"
    public let jsName = "VanoraWallet"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "addPass", returnType: CAPPluginReturnPromise),
    ]

    private var pendingCall: CAPPluginCall?
    private var pendingPass: PKPass?

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": PKPassLibrary.isPassLibraryAvailable() && PKAddPassesViewController.canAddPasses()])
    }

    @objc func addPass(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw) else {
            call.reject("Lien de carte invalide.")
            return
        }
        var request = URLRequest(url: url)
        request.cachePolicy = .reloadIgnoringLocalCacheData
        URLSession.shared.dataTask(with: request) { data, response, error in
            DispatchQueue.main.async {
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                guard error == nil, status == 200, let data = data else {
                    call.reject("La carte n’a pas pu être téléchargée. Merci de réessayer.")
                    return
                }
                let pass: PKPass
                do {
                    pass = try PKPass(data: data)
                } catch {
                    call.reject("La carte reçue n’est pas valide.")
                    return
                }
                if PKPassLibrary().containsPass(pass) {
                    // Déjà dans Wallet : Apple la met à jour toute seule, on l'ouvre directement
                    if let passURL = pass.passURL {
                        UIApplication.shared.open(passURL)
                    }
                    call.resolve(["added": true, "already": true])
                    return
                }
                guard let controller = PKAddPassesViewController(pass: pass) else {
                    call.reject("Apple Wallet n’est pas disponible sur cet appareil.")
                    return
                }
                controller.delegate = self
                self.pendingCall = call
                self.pendingPass = pass
                self.bridge?.viewController?.present(controller, animated: true)
            }
        }.resume()
    }

    public func addPassesViewControllerDidFinish(_ controller: PKAddPassesViewController) {
        controller.dismiss(animated: true) {
            let added = self.pendingPass.map { PKPassLibrary().containsPass($0) } ?? false
            self.pendingCall?.resolve(["added": added, "already": false])
            self.pendingCall = nil
            self.pendingPass = nil
        }
    }
}
