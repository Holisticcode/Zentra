import UIKit
import WebKit
import Network

/// The native tab bar: Home, Leads, Follow-ups, Tasks and More.
final class MainTabBarController: UITabBarController, UITabBarControllerDelegate {
    var onSignedOut: (() -> Void)?

    static let tabs: [Destination] = [
        Destination(title: "Home", path: "/home", symbol: "house"),
        Destination(title: "Leads", path: "/contacts", symbol: "person.2"),
        Destination(title: "Follow-ups", path: "/follow-ups", symbol: "calendar.badge.clock"),
        Destination(title: "Tasks", path: "/tasks", symbol: "checklist"),
    ]

    private let monitor = NWPathMonitor()
    private let banner = OfflineBanner()
    private var isOnline = true
    private var badgeTimer: Timer?
    private weak var followUpsTab: UIViewController?

    override func viewDidLoad() {
        super.viewDidLoad()
        delegate = self

        var controllers: [UIViewController] = Self.tabs.map { destination in
            let web = WebViewController(url: AppConfig.url(destination.path), role: .tab)
            web.navigationItem.title = destination.title
            web.onSignedOut = { [weak self] in self?.signedOut() }
            let nav = UINavigationController(rootViewController: web)
            nav.tabBarItem = UITabBarItem(title: destination.title,
                                          image: UIImage(systemName: destination.symbol),
                                          selectedImage: UIImage(systemName: destination.symbol + ".fill"))
            return nav
        }
        followUpsTab = controllers[2]

        let more = MoreViewController()
        more.onSignedOut = { [weak self] in self?.signedOut() }
        let moreNav = UINavigationController(rootViewController: more)
        moreNav.navigationBar.prefersLargeTitles = true
        moreNav.tabBarItem = UITabBarItem(title: "More",
                                          image: UIImage(systemName: "ellipsis.circle"),
                                          selectedImage: UIImage(systemName: "ellipsis.circle.fill"))
        controllers.append(moreNav)
        viewControllers = controllers

        setUpBanner()
        startNetworkMonitor()
        refreshFollowUpBadge()
        badgeTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in
            self?.refreshFollowUpBadge()
        }
        NotificationCenter.default.addObserver(self, selector: #selector(cameToForeground),
                                               name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    deinit {
        monitor.cancel()
        badgeTimer?.invalidate()
        NotificationCenter.default.removeObserver(self)
    }

    private var didSignOut = false
    private func signedOut() {
        guard !didSignOut else { return }
        didSignOut = true
        onSignedOut?()
    }

    @objc private func cameToForeground() {
        refreshFollowUpBadge()
    }

    // MARK: Tapping the current tab again scrolls to the top / goes to the tab's first page

    func tabBarController(_ tabBarController: UITabBarController, shouldSelect viewController: UIViewController) -> Bool {
        if viewController === selectedViewController,
           let nav = viewController as? UINavigationController,
           nav.viewControllers.count == 1,
           let web = nav.topViewController as? WebViewController {
            web.scrollToTopOrHome()
        }
        return true
    }

    // MARK: Offline banner

    private func setUpBanner() {
        banner.isHidden = true
        banner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(banner)
        NSLayoutConstraint.activate([
            banner.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            banner.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            banner.bottomAnchor.constraint(equalTo: tabBar.topAnchor),
        ])
    }

    private func startNetworkMonitor() {
        monitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            DispatchQueue.main.async { self?.setOnline(online) }
        }
        monitor.start(queue: DispatchQueue(label: "zentra.network"))
    }

    private func setOnline(_ online: Bool) {
        guard online != isOnline else { return }
        isOnline = online
        UIView.transition(with: banner, duration: 0.2, options: .transitionCrossDissolve) {
            self.banner.isHidden = online
        }
        if online {
            NotificationCenter.default.post(name: .zentraBackOnline, object: nil)
            refreshFollowUpBadge()
        }
    }

    // MARK: Follow-ups due badge (same count as the web sidebar)

    private func refreshFollowUpBadge() {
        WKWebsiteDataStore.default().httpCookieStore.getAllCookies { [weak self] cookies in
            let host = AppConfig.host
            let mine = cookies.filter { cookie in
                let domain = cookie.domain.hasPrefix(".") ? String(cookie.domain.dropFirst()) : cookie.domain
                return host == domain || host.hasSuffix("." + domain)
            }
            guard !mine.isEmpty else { return }
            var request = URLRequest(url: AppConfig.url("/api/contacts?followup=due&per=1"))
            request.httpShouldHandleCookies = false
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            HTTPCookie.requestHeaderFields(with: mine).forEach { request.setValue($0.value, forHTTPHeaderField: $0.key) }
            URLSession.shared.dataTask(with: request) { data, response, _ in
                guard (response as? HTTPURLResponse)?.statusCode == 200, let data,
                      let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let total = json["total"] as? Int else { return }
                DispatchQueue.main.async {
                    self?.followUpsTab?.tabBarItem.badgeValue = total > 0 ? (total > 99 ? "99+" : String(total)) : nil
                }
            }.resume()
        }
    }
}
