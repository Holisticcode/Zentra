import UIKit

/// Switches between the sign-in screen and the tabbed app.
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var showingLogin = false

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.tintColor = AppConfig.brand
        self.window = window
        showApp()
        window.makeKeyAndVisible()
    }

    /// The tabs load the site; if the session has expired the site sends them to /login,
    /// and the tab reports that back here.
    private func showApp() {
        showingLogin = false
        let tabs = MainTabBarController()
        tabs.onSignedOut = { [weak self] in self?.showLogin() }
        setRoot(tabs)
    }

    private func showLogin() {
        guard !showingLogin else { return }
        showingLogin = true
        let login = WebViewController(url: AppConfig.url("/login"), role: .login)
        login.onSignedIn = { [weak self] in self?.showApp() }
        let nav = UINavigationController(rootViewController: login)
        nav.setNavigationBarHidden(true, animated: false)
        setRoot(nav)
    }

    private func setRoot(_ controller: UIViewController) {
        guard let window else { return }
        guard window.rootViewController != nil else {
            window.rootViewController = controller
            return
        }
        UIView.transition(with: window, duration: 0.25, options: .transitionCrossDissolve) {
            window.rootViewController = controller
        }
    }
}
