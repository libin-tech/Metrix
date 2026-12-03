import {createApp, watch} from 'vue'
import App from './App.vue'
import router from './router'
import Antd from 'ant-design-vue'
import 'ant-design-vue/dist/reset.css'
import '@fontsource-variable/source-sans-3'
import '@fontsource-variable/noto-sans-sc'
import './styles/workspace.css'
import './styles/theme.css'
import {initializeTheme} from './composables/useTheme'
import i18n from './i18n'
import {marked} from 'marked'
import 'markstream-vue/index.css'

marked.use({gfm: true, breaks: true})

initializeTheme()
watch(i18n.global.locale, language => { document.documentElement.lang = language }, {immediate: true})

const app = createApp(App)
app.use(router)
app.use(Antd)
app.use(i18n)
app.mount('#app')
