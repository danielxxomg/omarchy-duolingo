import QtQuick
import qs.Commons
import qs.Ui

// A username and the button that saves it.
Row {
  id: root

  property string username: ""
  property string placeholder: ""
  property string action: ""
  property color foreground
  property color accent
  property string fontFamily: ""
  readonly property bool editing: field.activeFocus

  signal submitted(string username)

  function submit() {
    if (field.text.trim() !== "") root.submitted(field.text.trim())
  }

  spacing: Style.space(8)

  TextField {
    id: field
    width: root.width - save.width - root.spacing
    height: save.height
    placeholderText: root.placeholder
    text: root.username
    maximumLength: 25
    foreground: root.foreground
    accent: root.accent
    font.family: root.fontFamily
    font.pixelSize: Style.font.bodySmall
    onAccepted: root.submit()
  }

  Button {
    id: save
    text: root.action
    bordered: true
    foreground: root.foreground
    accent: root.accent
    fontFamily: root.fontFamily
    fontSize: Style.font.bodySmall
    onClicked: root.submit()
  }
}
