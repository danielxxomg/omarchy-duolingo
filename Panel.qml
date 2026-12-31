import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model
import "Strings.js" as Strings

// Today's lesson first, then the week and the courses. Service.qml owns the
// data and every action; this only shows and asks.
Panel {
  id: root
  moduleName: "user.duolingo"
  ipcTarget: "user.duolingo"
  manageIpc: false

  property var anchorItem: null
  property var hostWidget: null
  readonly property var barIdentity: hostWidget || root
  property var service: null
  property var settings: ({})
  property bool settingsOpen: false

  readonly property var account: service ? service.userData : null
  readonly property bool hasData: account ? account.valid === true : false
  readonly property string language: service ? service.language : "en"
  readonly property bool reducedMotion: service ? service.reducedMotion : false
  readonly property bool notFound: account ? account.notFound === true : false

  // The coach's phase, plus what only the panel tells apart.
  readonly property string face: {
    if (!service) return "loading"
    if (service.practicing) return "practicing"
    return notFound ? "notFound" : service.phase
  }
  readonly property bool pending: ["quiet", "nudge", "remind", "lastCall"].indexOf(face) >= 0
  readonly property bool reminding: face === "remind" || face === "lastCall"
  readonly property bool needsAccount: face === "setup" || face === "notFound"

  readonly property color foreground: bar ? bar.foreground : Commons.Color.foreground
  readonly property color urgent: bar ? bar.urgent : Commons.Color.urgent
  readonly property color accent: Commons.Color.accent
  readonly property color dim: tint(foreground, 0.7) // softer on dark and light themes
  readonly property string fontFamily: bar ? bar.fontFamily : Style.font.family

  function tint(color, alpha) { return Qt.rgba(color.r, color.g, color.b, alpha) }
  function say(key) { return Strings.t(root.language, key) }
  function clockText(minute) { return Strings.formatMinute(minute, root.service.twelveHour) }

  function open() { root.controller.show() }
  function close() { root.controller.hide() }
  function toggle() { if (root.opened) root.close(); else root.open() }

  function practice() {
    if (root.service && !root.needsAccount) root.service.launchDuolingo()
  }

  component Label: Text {
    textFormat: Text.PlainText
    color: root.foreground
    font.family: root.fontFamily
    font.pixelSize: Style.font.body
  }

  component Action: Button {
    bordered: true
    foreground: root.foreground
    accent: root.accent
    fontFamily: root.fontFamily
    fontSize: Style.font.bodySmall
  }

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
    contentWidth: panel.fittedContentWidth(Style.space(350))
    contentHeight: panel.fittedContentHeight(content.implicitHeight)

    PanelKeyCatcher {
      anchors.fill: parent
      blocked: accountForm.editing || (settingsFace.item !== null && settingsFace.item.editing)
      onCloseRequested: if (root.settingsOpen) root.settingsOpen = false; else root.close()
      onReturnRequested: if (!root.settingsOpen) root.practice()
      onTextKey: function(key) {
        switch (key.toLowerCase()) {
        case "s": root.settingsOpen = !root.settingsOpen; break
        case "r": if (root.service) root.service.refresh(); break
        case "m": if (root.reminding && !root.settingsOpen) root.service.remindLater(); break
        case "n": if (root.pending && !root.settingsOpen) root.service.skipToday(); break
        case "q": root.close(); break
        }
      }

      Column {
        id: content
        width: parent.width
        spacing: Style.space(14)

        // Who
        Item {
          width: parent.width
          height: Math.max(avatar.height, names.height, streak.height)

          Item {
            id: avatar
            width: Style.space(38)
            height: width
            anchors.verticalCenter: parent.verticalCenter

            Image {
              id: picture
              anchors.fill: parent
              source: root.hasData && root.service.avatarFile ? root.service.avatarFile : ""
              sourceSize: Qt.size(width * 2, height * 2)
              fillMode: Image.PreserveAspectFit
              smooth: true
            }

            Image {
              anchors.fill: parent
              visible: picture.status !== Image.Ready
              source: Qt.resolvedUrl("assets/duo.png")
              sourceSize: Qt.size(width * 2, height * 2)
              fillMode: Image.PreserveAspectFit
              smooth: true
            }
          }

          Column {
            id: names
            anchors.left: avatar.right
            anchors.leftMargin: Style.space(12)
            anchors.right: streak.left
            anchors.rightMargin: Style.space(8)
            anchors.verticalCenter: parent.verticalCenter
            spacing: Style.space(2)

            Label {
              width: parent.width
              text: root.hasData ? root.account.fullname : "Duolingo"
              font.pixelSize: Style.font.title
              font.bold: true
              elide: Text.ElideRight
            }

            Label {
              width: parent.width
              visible: root.hasData
              text: {
                if (!root.hasData) return ""
                var parts = ["@" + root.account.username]
                var year = Model.memberYear(root.account.creationDate)
                if (year !== "") parts.push(Strings.t(root.language, "panel.memberSince", year))
                if (root.account.hasPlus) parts.push("Super")
                return parts.join(" · ")
              }
              color: root.dim
              font.pixelSize: Style.font.caption
              elide: Text.ElideRight
            }
          }

          Label {
            id: streak
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            visible: root.hasData
            text: root.hasData ? Strings.tn(root.language, "days", root.account.streak) : ""
            color: root.face === "done" ? root.accent : root.foreground
            font.pixelSize: Style.font.title
            font.bold: true
          }
        }

        // Today
        Rectangle {
          id: today
          visible: !root.settingsOpen
          width: parent.width
          height: todayColumn.height + Style.space(28)
          radius: Style.cornerRadius
          readonly property color tone: root.face === "done" || root.face === "practicing" ? root.accent
            : root.face === "remind" || root.face === "lastCall" ? root.urgent : root.foreground
          color: root.tint(tone, 0.1)
          border.width: 1
          border.color: root.tint(tone, 0.25)
          Behavior on color { enabled: !root.reducedMotion; ColorAnimation { duration: 240 } }

          Column {
            id: todayColumn
            x: Style.space(14)
            y: Style.space(14)
            width: parent.width - 2 * x
            spacing: Style.space(10)

            Label {
              width: parent.width
              text: root.say("phase." + (root.face === "notFound" ? "setup" : root.face))
              font.pixelSize: Style.font.title
              font.bold: true
              wrapMode: Text.WordWrap
            }

            Label {
              width: parent.width
              color: root.dim
              wrapMode: Text.WordWrap
              text: {
                var days = root.hasData ? root.account.streak : 0
                switch (root.face) {
                case "done": return Strings.tn(root.language, "done.body", days)
                case "remind": return Strings.tn(root.language, "remind.body", days)
                case "lastCall": return Strings.tn(root.language, "lastCall.body", days)
                case "nudge": return Strings.t(root.language, "today.nudge", root.clockText(root.service.remindAt))
                case "unknown": return root.say(root.hasData ? "today.unknown" : "offline.body")
                default: return root.say("today." + root.face)
                }
              }
            }

            UsernameForm {
              id: accountForm
              visible: root.needsAccount
              width: parent.width
              username: root.service ? root.service.configuredUsername : ""
              placeholder: root.say("panel.username")
              action: root.say("action.connect")
              foreground: root.foreground
              accent: root.accent
              fontFamily: root.fontFamily
              onSubmitted: function(username) { root.service.setUsername(username) }
            }

            Flow {
              width: parent.width
              spacing: Style.space(8)

              Action {
                visible: !root.needsAccount && root.face !== "loading"
                readonly property bool primary: root.pending
                text: root.say(root.face === "done" ? "action.more" : "action.practice")
                background: primary ? root.accent : "transparent"
                foreground: primary ? Model.readableOn(root.accent) : root.foreground
                onClicked: root.practice()
              }
              Action {
                visible: root.reminding
                text: root.say("action.later")
                onClicked: root.service.remindLater()
              }
              Action {
                visible: root.pending
                text: root.say("action.skip")
                onClicked: root.service.skipToday()
              }
              Action {
                visible: root.face === "rest"
                text: root.say("action.resume")
                onClicked: root.service.resumeToday()
              }
              Action {
                visible: root.face === "unknown"
                text: root.say("action.retry")
                onClicked: root.service.refresh()
              }
              Action {
                readonly property string lastUsername: root.account && root.account.needsUsername ? root.account.lastUsername : ""
                visible: root.face === "setup" && lastUsername !== "" && root.service.configuredUsername === ""
                text: Strings.t(root.language, "panel.reconnect", lastUsername)
                onClicked: root.service.setUsername(lastUsername)
              }
            }
          }
        }

        // This week
        Column {
          visible: root.hasData && !root.settingsOpen
          width: parent.width
          spacing: Style.space(8)

          Item {
            width: parent.width
            height: weekTitle.height
            Label { id: weekTitle; text: root.say("panel.week"); font.bold: true }
            Label {
              anchors.right: parent.right
              anchors.baseline: weekTitle.baseline
              text: root.service ? Strings.t(root.language, "panel.xpToday", root.service.xpToday, root.service.goalXp) : ""
              color: root.dim
              font.pixelSize: Style.font.caption
            }
          }

          Row {
            width: parent.width
            Repeater {
              model: root.service ? root.service.weekHistory : []
              delegate: Column {
                id: day
                required property var modelData
                readonly property bool done: modelData.today ? root.service.phase === "done" : modelData.done
                width: parent.width / 7
                spacing: Style.space(4)

                Rectangle {
                  anchors.horizontalCenter: parent.horizontalCenter
                  width: Style.space(28)
                  height: width
                  radius: width / 2
                  color: day.done ? root.accent : root.tint(root.foreground, 0.08)
                  border.width: day.modelData.today && !day.done ? 2 : 0
                  border.color: root.accent
                  Label {
                    anchors.centerIn: parent
                    visible: day.done
                    text: "✓"
                    color: Model.readableOn(root.accent)
                    font.bold: true
                  }
                }

                Label {
                  anchors.horizontalCenter: parent.horizontalCenter
                  text: Qt.locale(root.language).dayName(Model.keyToDate(day.modelData.dayKey).getDay(), Locale.NarrowFormat)
                  color: day.modelData.today ? root.foreground : root.dim
                  font.pixelSize: Style.font.caption
                  font.bold: day.modelData.today
                }
              }
            }
          }
        }

        // Courses
        Column {
          id: courses
          readonly property var all: root.hasData ? root.account.courses : []
          readonly property int shown: 5
          visible: all.length > 0 && !root.settingsOpen
          width: parent.width
          spacing: Style.space(6)

          Label { text: root.say("panel.courses"); font.bold: true }

          Repeater {
            model: courses.all.slice(0, courses.shown)
            delegate: Item {
              id: course
              required property var modelData
              width: courses.width
              height: title.height + Style.space(8)

              Label { id: flag; text: course.modelData.flag }
              Label {
                id: title
                anchors.left: flag.right
                anchors.leftMargin: Style.space(8)
                anchors.right: xp.left
                anchors.rightMargin: Style.space(8)
                text: course.modelData.title
                elide: Text.ElideRight
              }
              Label {
                id: xp
                anchors.right: parent.right
                text: Model.formatNumber(course.modelData.xp) + " XP"
                color: root.dim
              }
              Rectangle {
                anchors.bottom: parent.bottom
                width: parent.width
                height: 3
                radius: 1.5
                color: root.tint(root.foreground, 0.08)
                Rectangle {
                  width: Math.max(3, parent.width * course.modelData.fraction)
                  height: parent.height
                  radius: parent.radius
                  color: root.tint(root.accent, 0.8)
                }
              }
            }
          }

          Label {
            visible: courses.all.length > courses.shown
            text: Strings.tn(root.language, "panel.moreCourses", courses.all.length - courses.shown)
            color: root.dim
            font.pixelSize: Style.font.caption
          }
        }

        Loader {
          id: settingsFace
          active: root.settingsOpen && root.service !== null
          visible: active
          width: parent.width
          source: Qt.resolvedUrl("PanelSettings.qml")
          onLoaded: {
            item.width = Qt.binding(function() { return settingsFace.width })
            item.foreground = Qt.binding(function() { return root.foreground })
            item.accent = Qt.binding(function() { return root.accent })
            item.fontFamily = Qt.binding(function() { return root.fontFamily })
          }
          Binding { target: settingsFace.item; property: "service"; value: root.service }
        }

        PanelSeparator { foreground: root.foreground }

        Item {
          width: parent.width
          height: settingsButton.height

          Label {
            anchors.left: parent.left
            anchors.right: refreshButton.left
            anchors.rightMargin: Style.space(8)
            anchors.verticalCenter: parent.verticalCenter
            visible: root.hasData
            text: {
              if (!root.service) return ""
              if (!root.service.remindersEnabled) return root.say("panel.remindersOff")
              if (root.face === "done" || root.face === "rest")
                return Strings.t(root.language, "panel.reminderTomorrow", root.clockText(root.service.remindAt))
              var next = Math.max(root.service.remindAt, root.service.coachState.snoozedUntil)
              return next > root.service.currentMinute ? Strings.t(root.language, "panel.reminderAt", root.clockText(next)) : ""
            }
            color: root.dim
            font.pixelSize: Style.font.caption
            elide: Text.ElideRight
          }
          Action {
            id: refreshButton
            anchors.right: settingsButton.left
            anchors.rightMargin: Style.space(8)
            text: root.say("panel.refresh")
            onClicked: if (root.service) root.service.refresh()
          }
          Action {
            id: settingsButton
            anchors.right: parent.right
            text: root.say(root.settingsOpen ? "panel.back" : "panel.settings")
            onClicked: root.settingsOpen = !root.settingsOpen
          }
        }

        Label {
          visible: root.pending && !root.settingsOpen
          width: parent.width
          text: root.say(root.reminding ? "panel.keysReminded" : "panel.keys")
          color: root.dim
          font.pixelSize: Style.font.caption
          horizontalAlignment: Text.AlignHCenter
          wrapMode: Text.WordWrap
        }
      }
    }
  }
}
