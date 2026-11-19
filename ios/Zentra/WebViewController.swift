import UIKit
import WebKit
import SafariServices

extension Notification.Name {
    static let zentraBackOnline = Notification.Name("zentraBackOnline")
}

/// One native screen showing one part of the website.
final class WebViewController: UIViewController {
    enum Role { case login, tab }

    var onSignedIn: (() -> Void)?
    var onSignedOut: (() -> Void)?

    private let startURL: URL
    private let role: Role
    private var webView: WKWebView!
    private let progressBar = UIProgressView(progressViewStyle: .bar)
    private let offlineView = OfflineView()
    private var observations: [NSKeyValueObservation] = []
    private var reportedSessionChange = false
    private var downloads: [ObjectIdentifier: URL] = [:]

    init(url: URL, role: Role) {
        self.startURL = url
        self.role = role
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    deinit { NotificationCenter.default.removeObserver(self) }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        webView = WKWebView(frame: .zero, configuration: WebSession.makeConfiguration())
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif

        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pullToRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        progressBar.progressTintColor = AppConfig.brand
        progressBar.trackTintColor = .clear

        offlineView.isHidden = true
        offlineView.onRetry = { [weak self] in self?.retry() }

        let views: [UIView] = [webView, progressBar, offlineView]
        views.forEach {
            $0.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview($0)
        }
        let guide = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: guide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: guide.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),

            progressBar.topAnchor.constraint(equalTo: guide.topAnchor),
            progressBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progressBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),

            offlineView.topAnchor.constraint(equalTo: guide.topAnchor),
            offlineView.bottomAnchor.constraint(equalTo: guide.bottomAnchor),
            offlineView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            offlineView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        observations = [
            webView.observe(\.estimatedProgress, options: [.new]) { [weak self] web, _ in
                self?.updateProgress(web.estimatedProgress)
            },
            webView.observe(\.title, options: [.new]) { [weak self] web, _ in
                self?.updateTitle(web.title)
            },
            webView.observe(\.url, options: [.new]) { [weak self] web, _ in
                self?.urlChanged(web.url)
            },
            webView.observe(\.canGoBack, options: [.new]) { [weak self] _, _ in
                self?.updateBackButton()
            },
        ]
        NotificationCenter.default.addObserver(self, selector: #selector(backOnline), name: .zentraBackOnline, object: nil)

        webView.load(URLRequest(url: startURL))
    }

    // MARK: Actions

    /// Tapping the current tab again: scroll to the top, or go back to the tab's first page.
    func scrollToTopOrHome() {
        guard isViewLoaded else { return }
        let scroll = webView.scrollView
        if scroll.contentOffset.y > 1 {
            scroll.setContentOffset(.zero, animated: true)
        } else if webView.url?.path != startURL.path {
            webView.load(URLRequest(url: startURL))
        }
    }

    @objc private func pullToRefresh(_ control: UIRefreshControl) {
        webView.reload()
    }

    @objc private func goBack() {
        if webView.canGoBack { webView.goBack() }
    }

    @objc private func backOnline() {
        if isViewLoaded && !offlineView.isHidden { retry() }
    }

    private func retry() {
        offlineView.isHidden = true
        if webView.url == nil {
            webView.load(URLRequest(url: startURL))
        } else {
            webView.reload()
        }
    }

    // MARK: State

    private func updateProgress(_ value: Double) {
        progressBar.setProgress(Float(value), animated: value > 0.1)
        UIView.animate(withDuration: 0.2, delay: value >= 1 ? 0.2 : 0, options: [], animations: {
            self.progressBar.alpha = value >= 1 ? 0 : 1
        }, completion: nil)
    }

    private func updateTitle(_ title: String?) {
        guard role == .tab, let title, !title.isEmpty else { return }
        // Page titles are "Leads · Company"; the screen shows just "Leads".
        navigationItem.title = title.components(separatedBy: " · ").first ?? title
    }

    private func updateBackButton() {
        guard role == .tab, navigationController?.viewControllers.first === self else { return }
        navigationItem.leftBarButtonItem = webView.canGoBack
            ? UIBarButtonItem(image: UIImage(systemName: "chevron.backward"), style: .plain, target: self, action: #selector(goBack))
            : nil
    }

    /// Sign-in and sign-out show up as address changes (including client-side navigation).
    private func urlChanged(_ url: URL?) {
        guard let url, url.host == AppConfig.host, !reportedSessionChange else { return }
        let path = url.path
        switch role {
        case .tab:
            if path == "/login" {
                reportedSessionChange = true
                onSignedOut?()
            }
        case .login:
            if path != "/login" && !path.hasPrefix("/platform") && !path.hasPrefix("/share") && !path.isEmpty {
                reportedSessionChange = true
                onSignedIn?()
            }
        }
    }

    private func openExternally(_ url: URL) {
        if let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https" {
            let safari = SFSafariViewController(url: url)
            safari.preferredControlTintColor = AppConfig.brand
            present(safari, animated: true)
        } else {
            UIApplication.shared.open(url)
        }
    }

    private func handleLoadError(_ error: Error) {
        webView.scrollView.refreshControl?.endRefreshing()
        let ns = error as NSError
        if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { return }
        // 102: load replaced by a download; 204: handled by a plug-in.
        if ns.domain == "WebKitErrorDomain" && (ns.code == 102 || ns.code == 204) { return }
        offlineView.show(detail: ns.localizedDescription)
    }

    private func presentSafely(_ controller: UIViewController, otherwise: () -> Void) {
        if view.window != nil && presentedViewController == nil {
            present(controller, animated: true)
        } else {
            otherwise()
        }
    }
}

// MARK: - Navigation

extension WebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        let scheme = url.scheme?.lowercased() ?? ""

        // Phone numbers, email, SMS and WhatsApp open the native apps — one tap to call a lead.
        if ["tel", "mailto", "sms", "facetime", "facetime-audio", "maps", "whatsapp", "itms-apps"].contains(scheme) {
            UIApplication.shared.open(url)
            return decisionHandler(.cancel)
        }
        // Other websites open in an in-app Safari sheet; the app itself only shows Zentra.
        if (scheme == "http" || scheme == "https") && url.host != AppConfig.host
            && (navigationAction.targetFrame?.isMainFrame ?? true) {
            openExternally(url)
            return decisionHandler(.cancel)
        }
        if navigationAction.shouldPerformDownload { return decisionHandler(.download) }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if let http = navigationResponse.response as? HTTPURLResponse,
           let disposition = http.value(forHTTPHeaderField: "Content-Disposition"),
           disposition.lowercased().hasPrefix("attachment") {
            return decisionHandler(.download)
        }
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.scrollView.refreshControl?.endRefreshing()
        offlineView.isHidden = true
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        handleLoadError(error)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        handleLoadError(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}

// MARK: - Pop-ups and browser dialogs

extension WebViewController: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            if url.host == AppConfig.host {
                webView.load(navigationAction.request)
            } else {
                openExternally(url)
            }
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        presentSafely(alert) { completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        presentSafely(alert) { completionHandler(false) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(alert.textFields?.first?.text) })
        presentSafely(alert) { completionHandler(nil) }
    }
}

// MARK: - Downloads (exports, backups, documents) open the share sheet

extension WebViewController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("Downloads", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let name = suggestedFilename.isEmpty ? "Zentra download" : suggestedFilename
        let destination = folder.appendingPathComponent(name)
        try? FileManager.default.removeItem(at: destination)
        downloads[ObjectIdentifier(download)] = destination
        completionHandler(destination)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        presentSafely(share) {}
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
        let alert = UIAlertController(title: "Download failed", message: error.localizedDescription, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        presentSafely(alert) {}
    }
}
