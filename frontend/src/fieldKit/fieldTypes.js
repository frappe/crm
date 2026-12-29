import { registerFieldType } from '@framework/ui/FormLayout'
import DropdownField from './DropdownField.vue'
import HtmlField from './HtmlField.vue'
import UserField from './UserField.vue'
// CRM's phone pickers behind the kit's, by width
import './phone'

// CRM's own fieldtypes, drawn by every surface that draws through the kit's registry
registerFieldType('User', UserField)
registerFieldType('Dropdown', DropdownField)
registerFieldType('HTML', HtmlField)
