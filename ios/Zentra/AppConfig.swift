import UIKit
import WebKit

/// Where the app's content comes from. The app is a native shell (tabs, navigation, offline banner,
/// downloads, phone/email links) around the live Zentra website, so every change you deploy to the
/// website appears in the iOS app straight away — no App Store update needed.
enum AppConfig {
    /// Set by the ZENTRA_URL build setting (ios/project.yml or the GitHub workflow).
    static let baseURL: URL = {
        let raw = (Bundle.main.object(forInfoDictionaryKey: "ZentraBaseURL") as? String ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: raw), url.scheme == "https", url.host != nil else {
            fatalError("Set ZENTRA_URL to your live Zentra address (https://...) before building.")
        }
        return url
    }()

    static var host: String { baseURL.host ?? "" }

    static func url(_ path: String) -> URL {
        URL(string: path, relativeTo: baseURL)?.absoluteURL ?? baseURL
    }

    /// The website can recognise the app by this token in the user agent.
    static let userAgentToken = "ZentraiOS/1.0"

    static let brand = UIColor(red: 0x5B / 255, green: 0x47 / 255, blue: 0xE0 / 255, alpha: 1)
}

/// One screen of the website.
struct Destination {
    let title: String
    let path: String
    let symbol: String
}

enum WebSession {
    /// All web views share the default data store, so one sign-in covers every tab and the
    /// service worker's offline copies are shared too.
    static func makeConfiguration() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        // App-bound domain (Info.plist WKAppBoundDomains): enables the service worker, i.e. offline pages.
        config.limitsNavigationsToAppBoundDomains = true
        config.applicationNameForUserAgent = "Version/17.0 Mobile/15E148 Safari/604.1 \(AppConfig.userAgentToken)"
        config.allowsInlineMediaPlayback = true
        config.defaultWebpagePreferences.preferredContentMode = .mobile
        config.userContentController.addUserScript(
            WKUserScript(source: appearanceScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        )
        return config
    }

    /// Makes the website feel native inside the app: no zoom-on-focus in forms, no grey tap flashes,
    /// no long-press link previews. Adds the `zentra-ios` class to <html> for app-only CSS.
    private static let appearanceScript = """
    (function () {
      var root = document.documentElement;
      root.classList.add('zentra-ios');
      var m = document.querySelector('meta[name=viewport]');
      if (!m) { m = document.createElement('meta'); m.name = 'viewport'; document.head.appendChild(m); }
      m.content = 'width=device-width, initial-scale=1, maximum-scale=1';
      var s = document.createElement('style');
      s.textContent = 'html{-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%}a,img{-webkit-touch-callout:none}';
      document.head.appendChild(s);
    })();
    """
}
