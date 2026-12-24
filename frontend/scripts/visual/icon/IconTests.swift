// A finger on an iPhone's own buttons: Safari's Share, Add to Home Screen, and the icon it makes. home-screen.mjs beside it serves
// the page, runs this in a simulator and reads what the page says. A step whose button is not there prints what is.
import XCTest

final class IconTests: XCTestCase {
  let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  let env = ProcessInfo.processInfo.environment

  func say(_ text: String) { print("ICON \(text)") }
  func shot(_ name: String) {
    guard let out = env["OUT"] else { return }
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(out)/\(name).png"))
  }
  /// The first of the app's elements that carries one of these words, waited for. One question at a time, and few of them: a
  /// Safari that is busy with a page answers slowly, and one that does not answer for half a minute ends the test.
  func find(_ app: XCUIApplication, _ words: [String], _ seconds: Double = 6, buttons: Bool = false) -> XCUIElement? {
    let any = NSPredicate(format: "identifier IN %@ OR label IN %@", words, words), end = Date().addingTimeInterval(seconds)
    repeat {
      for query in buttons ? [app.cells, app.buttons] : [app.buttons, app.cells, app.staticTexts, app.otherElements] {
        let found = query.matching(any).firstMatch
        if found.exists && found.isHittable { return found }
      }
      usleep(500_000)
    } while Date() < end
    return nil
  }
  func press(_ app: XCUIApplication, _ words: [String], _ seconds: Double = 6, buttons: Bool = false) -> Bool {
    guard let it = find(app, words, seconds, buttons: buttons) else { return false }
    it.tap()
    return true
  }
  func lost(_ step: String, _ app: XCUIApplication) {
    say("LOST \(step)")
    shot("lost-\(step)")
    print(app.debugDescription)
    XCTFail(step)
  }

  /// Adds the page at `address` to the home screen as it stands and opens its icon. `before` are the page's own buttons to press first,
  /// `ready` is what the page says once it may be added.
  func addAndOpen(_ address: String, icon: String, before: [String], ready: String, name: String, openIt: Bool = true) {
    // Safari's first start loses an address handed to it meanwhile, so a page that does not come is asked for again.
    for time in 1...3 {
      XCUIDevice.shared.system.open(URL(string: address)!)
      _ = safari.wait(for: .runningForeground, timeout: 30)
      sleep(UInt32(env["SETTLE"] ?? "6")!)
      if before.isEmpty || find(safari, [before[0]], 40) != nil { break }
      say("AGAIN \(name) \(time)")
    }
    shot("\(name)-1-page")
    for button in before { if !press(safari, [button], 30) { return lost("page-\(button)", safari) }; sleep(2); shot("\(name)-2-\(button.prefix(12))") }
    if !ready.isEmpty && find(safari, [ready], 90) == nil { return lost("ready", safari) }
    if !press(safari, ["ShareButton", "Share"], 4) {
      if !press(safari, ["MoreMenuButton", "More", "PageMenuButton", "PageFormatMenuButton", "Page Menu"], 4) { return lost("menu", safari) }
      sleep(1); shot("\(name)-3-menu")
      if !press(safari, ["Share", "ShareButton"], 4) { return lost("share", safari) }
    }
    sleep(2); shot("\(name)-4-sheet")
    let add = ["Add to Home Screen"] // the game's own page says it too, as plain words
    // iOS 26 shows four of the actions; the rest, this one with them, are behind the last. "More" beside the apps is another list.
    if find(safari, add, 2, buttons: true) == nil { _ = press(safari, ["View More"], 3) || press(safari, ["Show More"], 1); sleep(2); shot("\(name)-4-sheet-more") }
    for _ in 0..<4 where find(safari, add, 1, buttons: true) == nil { safari.swipeUp() }
    if !press(safari, add, 3, buttons: true) { return lost("add-to-home", safari) }
    sleep(2); shot("\(name)-5-add")
    if !press(safari, ["Add"], 6) { return lost("add", safari) }
    sleep(3)
    if !openIt { return }
    // The icon is there before the home screen has come to rest, and cannot be pressed until it has; it may be on a page further on.
    let found = board.icons[icon].firstMatch
    for look in 0..<4 {
      XCUIDevice.shared.press(.home)
      let end = Date().addingTimeInterval(10)
      while !(found.exists && found.isHittable) && Date() < end { sleep(1) }
      if found.exists && found.isHittable { break }
      for _ in 0..<look { board.swipeLeft(); sleep(1) }
      if found.exists && found.isHittable { break }
    }
    shot("\(name)-6-board")
    if !(found.exists && found.isHittable) { return lost("icon", board) }
    found.tap()
    sleep(UInt32(env["OPENED"] ?? "8")!)
    shot("\(name)-7-opened")
    XCUIDevice.shared.orientation = .landscapeLeft
    sleep(20) // the title fetches its wide picture first
    shot("\(name)-8-sideways")
    XCUIDevice.shared.orientation = .portrait
    sleep(2)
    say("OPENED \(name)")
  }

  func all(_ label: String) -> XCUIElementQuery { board.icons.matching(NSPredicate(format: "label == %@", label)) }
  func quitWeb() { XCUIApplication(bundleIdentifier: "com.apple.webapp").terminate(); sleep(2) }
  /// The home screen's page that shows the icon, at rest.
  func home(_ picture: String) -> XCUIElement? {
    XCUIDevice.shared.press(.home); sleep(2); XCUIDevice.shared.press(.home); sleep(4)
    var it: XCUIElement?
    for look in 0..<4 { let q = all("Swap"); for n in 0..<max(q.count, 1) { let e = q.element(boundBy: n); if e.exists && e.isHittable { it = e } }; if it != nil { break }; if look < 3 { board.swipeLeft(); sleep(3) } }
    shot(picture); say("BOARD \(picture): \(all("Swap").count) called Swap, in sight: \(it != nil)"); return it
  }
  func add(_ address: String, _ name: String) {
    let was = all("Swap").count
    for time in 1...3 { addAndOpen(address, icon: "Swap", before: [], ready: "", name: "\(name)\(time)", openIt: false); XCUIDevice.shared.press(.home); sleep(4); if all("Swap").count > was { return } }
  }
  func open(_ picture: String) { guard let it = home("\(picture)-board") else { return }; it.tap(); sleep(14); shot(picture) }
  func testSwap() {
    continueAfterFailure = true
    guard let part = env["SWAP"], let address = env["ADDRESS"] else { return }
    if part == "one" {
      add(address, "a"); open("b-old-opened"); _ = home("c-before"); quitWeb()
      open("d-new-page-opened"); sleep(10); _ = home("e-after"); quitWeb()
    } else {
      _ = home("f-after-a-restart"); open("g-opened-again"); _ = home("h-after-that"); quitWeb(); sleep(3)
      if let it = home("i-to-delete") {
        for hold in [2.5, 4.0] {
          it.press(forDuration: hold); sleep(3); shot("j-menu-\(Int(hold))")
          say("MENU \(board.buttons.allElementsBoundByIndex.prefix(40).map { $0.label }.filter { !$0.isEmpty }.joined(separator: " / "))")
          if board.buttons.allElementsBoundByIndex.contains(where: { $0.label.hasPrefix("Delete") || $0.label.hasPrefix("Remove") }) { break }
          if board.state != .runningForeground { XCUIDevice.shared.press(.home); sleep(3) }
        }
        if let b = board.buttons.allElementsBoundByIndex.first(where: { $0.label.hasPrefix("Delete") || $0.label.hasPrefix("Remove") }) { say("PRESSED \(b.label)"); b.tap() } else { print(board.debugDescription) }
        sleep(3); shot("k-asked")
        say("ASKED \(board.alerts.staticTexts.allElementsBoundByIndex.map { $0.label }.joined(separator: " / ")) -> \(board.alerts.buttons.allElementsBoundByIndex.map { $0.label }.joined(separator: " / "))")
        if let b = board.alerts.buttons.allElementsBoundByIndex.first(where: { $0.label.hasPrefix("Delete") || $0.label.hasPrefix("Remove") }) { b.tap() }
        sleep(4); _ = home("l-gone")
      }
      add(address, "m"); open("n-added-again"); _ = home("o-end")
    }
    say("SWAPPED \(part)")
  }

  func testIcons() {
    continueAfterFailure = true
    // name|icon|address|button;button|ready
    for line in (env["CASES"] ?? "").split(separator: "\n") {
      let part = line.split(separator: "|", omittingEmptySubsequences: false).map(String.init)
      addAndOpen(part[2], icon: part[1], before: part[3].isEmpty ? [] : part[3].split(separator: ";").map(String.init), ready: part[4], name: part[0])
      XCUIDevice.shared.press(.home)
      sleep(1)
    }
  }
}
