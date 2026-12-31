import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model
import "Strings.js" as Strings

BarWidget {
  id: root
  moduleName: "user.duolingo"

  readonly property var service: bar && bar.shell ? bar.shell.serviceFor(moduleName) : null
  readonly property string pluginDir: decodeURIComponent(Qt.resolvedUrl(".").toString().replace(/^file:\/\//, "").replace(/\/$/, ""))
  readonly property bool showXp: setting("showXp", false) === true
  readonly property bool reducedMotion: setting("reducedMotion", false) === true

  readonly property color accentColor: Commons.Color.accent || "#58cc02"
  readonly property color urgent: bar ? bar.urgent : Commons.Color.urgent
  // Shells before barForeground only had foreground.
  readonly property color barTextColor: bar ? (bar.barForeground || bar.foreground) : Commons.Color.foreground

  readonly property var userData: service ? service.userData : null
  readonly property bool hasData: userData ? userData.valid === true : false
  readonly property bool fetching: service ? service.fetching === true : false
  readonly property bool practicing: service ? service.practicing === true : false
  // See Coach.decide: loading, setup, unknown, quiet, nudge, remind, lastCall, rest or done.
  readonly property string phase: service && service.phase ? service.phase : "loading"
  readonly property string language: service && service.language ? service.language : "en"

  Connections {
    target: root.service
    function onRequestPanelToggle() { root.togglePanel() }
    function onRequestPanelOpen() { root.open() }
    function onRequestPanelClose() { root.close() }
    function onLessonCompleted() { if (!root.reducedMotion) celebration.restart() }
  }

  function injectPanel() {
    var target = panelLoader.item
    if (!target) return
    if ("bar" in target) target.bar = root.bar
    if ("settings" in target) target.settings = root.settings
    if ("anchorItem" in target) target.anchorItem = button
    if ("hostWidget" in target) target.hostWidget = root
    if ("service" in target) target.service = root.service
  }

  // Only when they change: at any other time the service may hold newer
  // settings that the shell has not handed back yet.
  function pushSettings() {
    if (root.service && "widgetSettings" in root.service) root.service.widgetSettings = root.settings
  }

  function refresh() {
    if (root.service && typeof root.service.refresh === "function") root.service.refresh()
  }

  function togglePanel() {
    if (panelLoader.item && panelLoader.item.toggle) panelLoader.item.toggle()
  }

  readonly property bool opened: panelLoader.item ? panelLoader.item.opened === true : false

  function open() {
    if (panelLoader.item && panelLoader.item.open) panelLoader.item.open()
  }

  function close() {
    if (panelLoader.item && panelLoader.item.close) panelLoader.item.close()
  }

  readonly property real openPanelIndicatorWidth: content.implicitWidth
  readonly property real openPanelIndicatorHeight: content.implicitHeight

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  onBarChanged: injectPanel()
  onSettingsChanged: { injectPanel(); pushSettings() }
  onServiceChanged: { injectPanel(); pushSettings() }

  Loader {
    id: panelLoader
    active: true
    source: Qt.resolvedUrl("Panel.qml")
    visible: false
    onLoaded: {
      root.injectPanel()
      Qt.callLater(root.injectPanel)
    }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: ""
    labelVisible: false
    hasVisualContent: true
    fixedWidth: root.vertical ? -1 : Math.round(content.implicitWidth + Style.spaceReal(8.5) * 2)
    fixedHeight: root.vertical ? Math.round(content.implicitHeight + Style.spaceReal(6) * 2) : -1
    tooltipText: {
      var parts = [Strings.t(root.language, "phase." + (root.practicing ? "practicing" : root.phase))]
      if (root.hasData) parts.unshift(Strings.tn(root.language, "days", root.userData.streak))
      if (root.phase !== "done" && root.phase !== "setup") parts.push(Strings.t(root.language, "bar.hint"))
      return parts.join(" · ")
    }

    onPressed: function(mouseButton) {
      if (mouseButton === Qt.RightButton) {
        if (root.service && typeof root.service.launchDuolingo === "function") root.service.launchDuolingo()
        else if (root.bar) root.bar.run(root.pluginDir + "/bin/launch-duo.sh")
      } else if (mouseButton === Qt.MiddleButton) {
        root.refresh()
      } else {
        root.togglePanel()
      }
    }

    // Side by side, or Duo above the pill on a vertical bar.
    // Positions are rounded, which keeps the picture sharp.
    Item {
      id: content
      readonly property real gap: Style.space(root.vertical ? 4 : 6)
      anchors.centerIn: parent
      implicitWidth: root.vertical ? Math.max(duo.width, pill.width) : duo.width + gap + pill.width
      implicitHeight: root.vertical ? duo.height + gap + pill.height : Math.max(duo.height, pill.height)

      Item {
        id: duo
        width: Style.space(16)
        height: Style.space(16)
        x: root.vertical ? Math.round((content.width - width) / 2) : 0
        y: root.vertical ? 0 : Math.round((content.height - height) / 2)
        transform: Translate { id: duoHop }

        Image {
          source: Qt.resolvedUrl("assets/duo.png")
          anchors.fill: parent
          fillMode: Image.PreserveAspectFit
          smooth: true
          opacity: root.fetching ? 0.45 : root.phase === "rest" ? 0.6 : 1.0
          Behavior on opacity { enabled: !root.reducedMotion; NumberAnimation { duration: 220 } }
        }

        // Duolingo is being asked every minute: a practice session is on.
        Rectangle {
          visible: root.practicing
          width: Style.space(6)
          height: width
          radius: width / 2
          anchors.right: parent.right
          anchors.bottom: parent.bottom
          color: root.accentColor
          border.width: 1
          border.color: root.barTextColor
        }
      }

      // The pill's color tells the phase of the day at a glance.
      Rectangle {
        id: pill
        readonly property real maxWidth: root.vertical ? root.barSize - Style.space(2) : Infinity
        x: root.vertical ? Math.round((content.width - width) / 2) : duo.width + content.gap
        y: root.vertical ? duo.height + content.gap : Math.round((content.height - height) / 2)
        implicitWidth: Math.min(maxWidth, streakLabel.implicitWidth + Style.space(12))
        implicitHeight: streakLabel.implicitHeight + Style.space(5)
        radius: height / 2

        function tone(color, alpha) { return Qt.rgba(color.r, color.g, color.b, alpha) }

        readonly property bool solid: root.phase === "done" || root.phase === "lastCall"
        readonly property color fill: {
          switch (root.phase) {
          case "done": return tone(root.accentColor, 0.9)
          case "lastCall": return tone(root.urgent, 0.9)
          case "remind": return tone(root.urgent, 0.45)
          case "nudge": return tone(root.urgent, 0.2)
          case "quiet": return tone(root.accentColor, 0.3)
          default: return Qt.rgba(0.5, 0.5, 0.5, 0.22)
          }
        }

        color: fill
        border.width: 1
        border.color: {
          if (solid) return "transparent"
          if (root.phase === "nudge" || root.phase === "remind") return tone(root.urgent, 0.7)
          return root.phase === "quiet" ? tone(root.accentColor, 0.35) : Qt.rgba(0.5, 0.5, 0.5, 0.3)
        }

        Behavior on color {
          enabled: !root.reducedMotion
          ColorAnimation { duration: 320 }
        }

        Text {
          id: streakLabel
          anchors.centerIn: parent
          // A long number shrinks instead of leaving a vertical bar.
          width: Math.min(implicitWidth, pill.maxWidth - Style.space(4))
          horizontalAlignment: Text.AlignHCenter
          verticalAlignment: Text.AlignVCenter
          fontSizeMode: Text.HorizontalFit
          minimumPixelSize: 7
          textFormat: Text.PlainText
          text: {
            if (!root.hasData) return "Duo"
            if (!root.showXp) return String(root.userData.streak)
            return root.vertical ? Model.formatShort(root.userData.totalXp) : Model.formatNumber(root.userData.totalXp) + " XP"
          }
          color: pill.solid ? Model.readableOn(pill.fill) : root.barTextColor
          font.family: root.bar ? root.bar.fontFamily : Style.font.family
          font.pixelSize: Style.font.body
          font.bold: true
        }
      }
    }

    // Duo hops now and then, more often as the day runs out. Short and rare
    // instead of a loop, which would keep the screen redrawing all evening.
    Timer {
      interval: (root.phase === "lastCall" ? 1 : root.phase === "remind" ? 3 : 10) * 60 * 1000
      running: !root.reducedMotion && !root.practicing && ["nudge", "remind", "lastCall"].indexOf(root.phase) >= 0
      repeat: true
      triggeredOnStart: true
      onTriggered: hop.restart()
    }

    SequentialAnimation {
      id: hop
      loops: 2
      NumberAnimation { target: duoHop; property: "y"; to: -3; duration: 130; easing.type: Easing.OutQuad }
      NumberAnimation { target: duoHop; property: "y"; to: 0; duration: 170; easing.type: Easing.InQuad }
    }

    ParallelAnimation {
      id: celebration
      SequentialAnimation {
        loops: 4
        NumberAnimation { target: duoHop; property: "y"; to: -5; duration: 140; easing.type: Easing.OutQuad }
        NumberAnimation { target: duoHop; property: "y"; to: 0; duration: 180; easing.type: Easing.OutBounce }
      }
      RotationAnimation { target: duo; from: 0; to: 360; duration: 700; easing.type: Easing.InOutCubic }
      SequentialAnimation {
        NumberAnimation { target: pill; property: "scale"; to: 1.18; duration: 160; easing.type: Easing.OutQuad }
        NumberAnimation { target: pill; property: "scale"; to: 1; duration: 500; easing.type: Easing.OutBounce }
      }
    }
  }
}
