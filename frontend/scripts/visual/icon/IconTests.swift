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

  // ---- an experiment: what an icon that is already there does when its picture changes, and what goes with it when it is removed
  func all(_ label: String) -> XCUIElementQuery { board.icons.matching(NSPredicate(format: "label == %@", label)) }
  func home(_ picture: String) { XCUIDevice.shared.press(.home); sleep(2); XCUIDevice.shared.press(.home); sleep(4); shot(picture); say("BOARD \(picture): \(all("Swap").count) called Swap") }
  func openIcon(_ n: Int, _ picture: String) -> Bool {
    let it = all("Swap").element(boundBy: n)
    for look in 0..<4 { if it.exists && it.isHittable { break }; if look > 0 { board.swipeLeft() }; sleep(2) }
    guard it.exists && it.isHittable else { lost("open-\(picture)", board); return false }
    it.tap(); sleep(12); shot(picture); return true
  }
  func quitWeb() { XCUIApplication(bundleIdentifier: "com.apple.webapp").terminate(); sleep(2) }
  func remove(_ picture: String) -> Bool {
    let it = all("Swap").element(boundBy: 0)
    guard it.exists && it.isHittable else { lost("remove-\(picture)", board); return false }
    it.press(forDuration: 1.5); sleep(2); shot("\(picture)-menu")
    say("MENU \(board.buttons.allElementsBoundByIndex.map { $0.label }.filter { !$0.isEmpty }.joined(separator: " / "))")
    if !press(board, ["Delete Bookmark", "Remove Bookmark", "Delete Web App", "Delete App", "Remove App", "Delete", "Remove"], 4) { lost("delete-\(picture)", board); return false }
    sleep(2); shot("\(picture)-asked")
    say("ASKED \(board.alerts.staticTexts.allElementsBoundByIndex.map { $0.label }.joined(separator: " / ")) -> \(board.alerts.buttons.allElementsBoundByIndex.map { $0.label }.joined(separator: " / "))")
    for word in ["Delete", "Delete App", "Remove", "Delete Bookmark", "Delete Web App"] { let b = board.alerts.buttons[word]; if b.exists { b.tap(); break } }
    sleep(4); shot("\(picture)-gone"); say("LEFT \(all("Swap").count)"); return true
  }
  func testSwap() {
    guard let part = env["SWAP"], let address = env["ADDRESS"] else { return }
    if part == "one" {
      addAndOpen(address, icon: "Swap", before: [], ready: "", name: "s1", openIt: false)
      home("s1-board"); if !openIcon(0, "s1-opened") { return }
      home("s2-board-first-picture"); quitWeb()
      if !openIcon(0, "s2-opened-again") { return }
      sleep(20); home("s3-board-after-the-icon-opened-the-new-page"); quitWeb()
      XCUIDevice.shared.system.open(URL(string: address)!); sleep(12); home("s4-board-after-safari-opened-it")
    } else {
      home("t1-board-after-a-restart")
      if openIcon(0, "t1-opened") { sleep(8); home("t2-board-opened-once-more"); quitWeb() }
      addAndOpen(address, icon: "Swap", before: [], ready: "", name: "t3", openIt: false)
      home("t4-board-with-a-second"); if openIcon(1, "t4-second-opened") { home("t5-board"); quitWeb() }
      if remove("t6") { home("t6-board"); if openIcon(0, "t6-the-one-that-is-left") { home("t7-board"); quitWeb() } }
      if remove("t8") { home("t8-board") }
      addAndOpen(address, icon: "Swap", before: [], ready: "", name: "t9", openIt: false)
      home("t9-board"); if openIcon(0, "t9-opened") { home("t10-board") }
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
