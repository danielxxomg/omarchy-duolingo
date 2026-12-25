import QtQuick
import qs.Commons
import qs.Ui
import "Strings.js" as Strings

// The settings face of the panel. Every change is saved by the service.
Column {
  id: root

  property var service: null
  property color foreground
  property color accent
  property string fontFamily: ""
  readonly property bool editing: usernameForm.editing
  readonly property var prefs: service ? service.prefs : ({})

  readonly property string language: service ? service.language : "en"

  function say(key) { return Strings.t(root.language, key) }

  spacing: Style.space(12)

  component Switch: Toggle {
    property string setting: ""
    width: root.width
    foreground: root.foreground
    accent: root.accent
    fontFamily: root.fontFamily
    titleSize: Style.font.body
    checked: root.prefs[setting] === true
    onClicked: root.service.setSetting(setting, !checked)
  }

  component Amount: Item {
    id: amount
    property string setting: ""
    property string label: ""
    property int from: 0
    property int to: 100
    property int stepSize: 1
    width: root.width
    height: number.height

    Text {
      anchors.left: parent.left
      anchors.right: number.left
      anchors.rightMargin: Style.space(8)
      anchors.verticalCenter: parent.verticalCenter
      text: amount.label
      textFormat: Text.PlainText
      color: root.foreground
      font.family: root.fontFamily
      font.pixelSize: Style.font.body
      wrapMode: Text.WordWrap
    }

    NumberField {
      id: number
      anchors.right: parent.right
      from: amount.from
      to: amount.to
      stepSize: amount.stepSize
      value: root.prefs[amount.setting] || 0
      foreground: root.foreground
      accent: root.accent
      fontFamily: root.fontFamily
      onModified: function(value) { root.service.setSetting(amount.setting, value) }
    }
  }

  UsernameForm {
    id: usernameForm
    width: root.width
    username: root.prefs.username || ""
    placeholder: root.say("panel.username")
    action: root.say("action.connect")
    foreground: root.foreground
    accent: root.accent
    fontFamily: root.fontFamily
    onSubmitted: function(username) { root.service.setUsername(username) }
  }

  Switch { setting: "remindersEnabled"; label: root.say("settings.reminders") }

  Switch {
    visible: root.prefs.remindersEnabled
    setting: "remindAuto"
    label: root.say("settings.auto")
    description: !root.service ? "" : Strings.t(root.language, "settings.autoHint",
      Strings.formatMinute(root.service.remindAt, root.service.twelveHour))
  }

  Amount {
    visible: root.prefs.remindersEnabled && !root.prefs.remindAuto
    setting: "remindHour"
    label: root.say("settings.hour")
    to: 23
  }

  Amount { setting: "goalXp"; label: root.say("settings.goal"); from: 10; to: 1000; stepSize: 10 }
  Amount { setting: "refreshMinutes"; label: root.say("settings.refresh"); from: 5; to: 120; stepSize: 5 }
  Switch { setting: "showXp"; label: root.say("settings.showXp") }
  Switch { setting: "reducedMotion"; label: root.say("settings.motion") }
  Switch { setting: "autoDetect"; label: root.say("settings.detect"); description: root.say("settings.detectHint") }
}
