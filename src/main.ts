import { createApp, watch } from 'vue'
import App from './App.vue'
import router from './router'
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Col,
  Collapse,
  ConfigProvider,
  DatePicker,
  Divider,
  Drawer,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  List,
  Menu,
  Modal,
  Pagination,
  Popconfirm,
  Popover,
  Progress,
  Row,
  Segmented,
  Select,
  Skeleton,
  Space,
  Spin,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
} from 'ant-design-vue'
import 'ant-design-vue/dist/reset.css'
import '@fontsource-variable/source-sans-3'
import '@fontsource-variable/noto-sans-sc'
import './styles/workspace.css'
import './styles/theme.css'
import { initializeTheme } from './composables/useTheme'
import i18n from './i18n'
import 'markstream-vue/index.css'

router.afterEach((to, from, failure) => {
  if (failure || to.meta.defaultTheme === from.meta.defaultTheme) return
  initializeTheme(to.meta.defaultTheme === 'dark' ? 'dark' : 'light')
})
initializeTheme()
watch(
  i18n.global.locale,
  (language) => {
    document.documentElement.lang = language
    document.title = i18n.global.t('layout.pageTitleDefault')
  },
  { immediate: true },
)

const app = createApp(App)
app.use(router)
const components = [
  Alert,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Col,
  Collapse,
  ConfigProvider,
  DatePicker,
  Divider,
  Drawer,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  List,
  Menu,
  Modal,
  Pagination,
  Popconfirm,
  Popover,
  Progress,
  Row,
  Segmented,
  Select,
  Skeleton,
  Space,
  Spin,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
]
for (const component of components) app.use(component)
app.use(i18n)
app.mount('#app')
