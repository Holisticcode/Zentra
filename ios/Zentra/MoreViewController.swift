import UIKit
import WebKit

/// Everything that isn't a tab, grouped like the website's sidebar.
/// Pages a person's role can't open show the website's own "no access" page.
final class MoreViewController: UITableViewController {
    var onSignedOut: (() -> Void)?

    private let sections: [(title: String, items: [Destination])] = [
        ("Overview", [
            Destination(title: "Dashboard", path: "/dashboard", symbol: "square.grid.2x2"),
            Destination(title: "Insights", path: "/insights", symbol: "chart.line.uptrend.xyaxis"),
            Destination(title: "Forecasts", path: "/forecasts", symbol: "target"),
        ]),
        ("Sales", [
            Destination(title: "Pipeline", path: "/pipeline", symbol: "rectangle.split.3x1"),
            Destination(title: "Campaigns", path: "/campaigns", symbol: "megaphone"),
            Destination(title: "Calls", path: "/calls", symbol: "phone"),
            Destination(title: "Email", path: "/email", symbol: "envelope"),
            Destination(title: "Documents", path: "/documents", symbol: "doc.text"),
        ]),
        ("Work", [
            Destination(title: "Messages", path: "/messages", symbol: "bubble.left.and.bubble.right"),
            Destination(title: "To-do list", path: "/todo", symbol: "list.bullet.rectangle"),
            Destination(title: "Planner", path: "/planner", symbol: "calendar.day.timeline.left"),
            Destination(title: "Calendar", path: "/calendar", symbol: "calendar"),
        ]),
        ("Team & setup", [
            Destination(title: "Team dashboard", path: "/team", symbol: "person.3"),
            Destination(title: "Reports", path: "/reports", symbol: "chart.bar"),
            Destination(title: "Config", path: "/settings", symbol: "gearshape"),
        ]),
    ]

    init() {
        super.init(style: .insetGrouped)
        navigationItem.title = "More"
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        tableView.register(UITableViewCell.self, forCellReuseIdentifier: "cell")
    }

    override func numberOfSections(in tableView: UITableView) -> Int { sections.count + 1 }

    override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
        section < sections.count ? sections[section].title : "Account"
    }

    override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
        guard section == sections.count else { return nil }
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        return "Zentra \(version) · \(AppConfig.host)"
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        section < sections.count ? sections[section].items.count : 1
    }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "cell", for: indexPath)
        var content = cell.defaultContentConfiguration()
        if indexPath.section < sections.count {
            let item = sections[indexPath.section].items[indexPath.row]
            content.text = item.title
            content.image = UIImage(systemName: item.symbol)
            content.imageProperties.tintColor = AppConfig.brand
            cell.accessoryType = .disclosureIndicator
        } else {
            content.text = "Sign out"
            content.image = UIImage(systemName: "rectangle.portrait.and.arrow.right")
            content.textProperties.color = .systemRed
            content.imageProperties.tintColor = .systemRed
            cell.accessoryType = .none
        }
        cell.contentConfiguration = content
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard indexPath.section < sections.count else { return confirmSignOut(from: indexPath) }
        let item = sections[indexPath.section].items[indexPath.row]
        let web = WebViewController(url: AppConfig.url(item.path), role: .tab)
        web.navigationItem.title = item.title
        web.navigationItem.largeTitleDisplayMode = .never
        web.onSignedOut = { [weak self] in self?.onSignedOut?() }
        navigationController?.pushViewController(web, animated: true)
    }

    private func confirmSignOut(from indexPath: IndexPath) {
        let sheet = UIAlertController(title: "Sign out of Zentra?",
                                      message: "Pages saved on this phone for offline use are removed too.",
                                      preferredStyle: .actionSheet)
        sheet.addAction(UIAlertAction(title: "Sign out", style: .destructive) { [weak self] _ in self?.signOut() })
        sheet.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        if let pop = sheet.popoverPresentationController, let cell = tableView.cellForRow(at: indexPath) {
            pop.sourceView = cell
            pop.sourceRect = cell.bounds
        }
        present(sheet, animated: true)
    }

    /// Removes the sign-in cookie and every offline copy from this phone.
    private func signOut() {
        let store = WKWebsiteDataStore.default()
        store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) { [weak self] in
            self?.onSignedOut?()
        }
    }
}
