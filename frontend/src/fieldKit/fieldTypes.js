import { getFieldComponent, registerFieldType } from '@framework/ui/FormLayout'
import { defineComponent, h } from 'vue'
import DropdownField from './DropdownField.vue'
import HtmlField from './HtmlField.vue'
import TextEditorField from './TextEditorField.vue'
import UserField from './UserField.vue'
// CRM's phone pickers behind the kit's, by width
import './phone'

// CRM's own fieldtypes, drawn by every surface that draws through the kit's registry
registerFieldType('User', UserField)
registerFieldType('Dropdown', DropdownField)
registerFieldType('HTML', HtmlField)
// the kit's Text Editor, drawn at its final height from the first frame
const KitTextEditor = getFieldComponent('Text Editor')
registerFieldType(
  'Text Editor',
  defineComponent({
    name: 'CrmTextEditorField',
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () =>
        h(TextEditorField, { ...attrs, control: KitTextEditor }, slots)
    },
  }),
)
